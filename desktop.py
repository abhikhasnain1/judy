from __future__ import annotations

if __name__ == "__main__":
    import multiprocessing
    multiprocessing.freeze_support()

import base64
import csv
import io
import json
import os
import re
import sys
import traceback
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parent
HOME = Path(sys.executable).resolve().parent.parent if getattr(sys, "frozen", False) else ROOT
from studio.locations import default_exports, locate
DATA, DATA_PROBLEM = locate(HOME, getattr(sys, "frozen", False))
if not DATA_PROBLEM:
    DATA.mkdir(parents=True, exist_ok=True)
if sys.stdout is None:
    import tempfile
    sys.stdout = open((Path(tempfile.gettempdir()) if DATA_PROBLEM else DATA) / "desktop.log", "a", encoding="utf-8", buffering=1)
if sys.stderr is None:
    sys.stderr = sys.stdout
if "--download" in sys.argv:
    from download_models import download
    key = sys.argv[sys.argv.index("--download") + 1]
    root = sys.argv[sys.argv.index("--root") + 1]
    download(key, root)
    sys.exit(0)
# Judy works offline: libraries never look things up online or send usage statistics. Model downloads run in their
# own process (--download above), which is the only place these are lifted.
os.environ.update(HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1", HF_DATASETS_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1",
                  HF_HOME=str(DATA / "models" / "download-cache"), DO_NOT_TRACK="1", GRADIO_ANALYTICS_ENABLED="False",
                  TOKENIZERS_PARALLELISM="false")
# The window is a built-in Chromium. Its background networking (prefetching, pings, component updates) has no use here.
_quiet = "--disable-background-networking --disable-component-update --no-pings --dns-prefetch-disable --disable-features=NetworkPrediction"
os.environ["QTWEBENGINE_CHROMIUM_FLAGS"] = (os.environ.get("QTWEBENGINE_CHROMIUM_FLAGS", "") + " " + _quiet).strip()
if "--worker" in sys.argv:
    # Model worker process (see studio/worker.py). Models never load in the window's process.
    from studio.worker import serve
    serve(Path(sys.argv[sys.argv.index("--root") + 1]))
    sys.exit(0)
if "--decode-audio" in sys.argv:
    # Short-lived audio decoder (see studio/audio.py). It needs Qt's media libraries but no window.
    from studio.audio import decode_process
    at = sys.argv.index("--decode-audio")
    sys.exit(decode_process(sys.argv[at + 1], sys.argv[at + 2]))
if "--verify" in sys.argv:
    from studio.verify import verify
    output = Path(sys.argv[sys.argv.index("--verify") + 1])
    fixtures = Path(sys.argv[sys.argv.index("--fixtures") + 1]) if "--fixtures" in sys.argv else None
    sys.exit(verify(DATA, output, fixtures))

from PySide6.QtCore import QObject, QStandardPaths, QUrl, Signal, Slot, QRectF
from PySide6.QtGui import QColor, QIcon, QImage, QPainter, QDesktopServices
from PySide6.QtWidgets import QApplication, QFileDialog, QMainWindow, QMessageBox
from PySide6.QtWebChannel import QWebChannel
from PySide6.QtWebEngineCore import QWebEngineUrlRequestInterceptor, QWebEngineSettings
from PySide6.QtWebEngineWidgets import QWebEngineView
from PySide6.QtSvg import QSvgRenderer
from studio.core import Studio


class LocalOnly(QWebEngineUrlRequestInterceptor):
    def interceptRequest(self, info):
        if info.requestUrl().scheme() not in ("file", "qrc", "data", "blob", "about"):
            info.block(True)


class Bridge(QObject):
    response = Signal(str, str)
    def __init__(self, service, parent):
        super().__init__(parent)
        self.service, self.window = service, parent
        self.pool = ThreadPoolExecutor(max_workers=3, thread_name_prefix="desktop")

    @Slot(str, str, str)
    def request(self, id, method, raw):
        try:
            payload = json.loads(raw)
            if method == 'copy_text':
                QApplication.clipboard().setText(str(payload['text']))
                self.response.emit(id, json.dumps({'ok': True, 'value': True}))
                return
            if method == 'db_export':
                raw_data, extension = self.service.database_export(payload)
                path = self.export_path(payload.get('name') or 'Judy results', extension)
                path.write_bytes(raw_data)
                self.response.emit(id, json.dumps({'ok': True, 'value': str(path)}))
                return
            if method in ('search_export', 'claims_export', 'objects_export', 'mentions_export', 'score_export'):
                raw_data, extension = {'search_export': self.service.search, 'claims_export': self.service.claims, 'objects_export': self.service.objects, 'mentions_export': self.service.mentions, 'score_export': self.service.scorecard}[method].export(payload)
                path = self.export_path(payload.get('name') or 'Judy results', extension)
                path.write_bytes(raw_data)
                self.response.emit(id, json.dumps({'ok': True, 'value': str(path)}))
                return
            if method in ('export_package', 'export_preview', 'media_data'):
                from studio.exports import make_export, media_uri
                if method == 'media_data':
                    value = media_uri(self.service.root, payload['image'])
                else:
                    raw_data, extension = make_export(self.service, payload)
                    if method == 'export_preview':
                        if extension not in ('json', 'csv', 'html'):
                            raise ValueError('Copy supports HTML, JSON or CSV.')
                        value = raw_data.decode('utf-8-sig')
                    else:
                        path = self.export_path(payload.get('name', 'Judy cards'), extension)
                        path.write_bytes(raw_data)
                        value = str(path)
                self.response.emit(id, json.dumps({'ok': True, 'value': value}))
                return
            if method in ('pick_images', 'pick_audio', 'pick_video', 'pick_folder', 'export_folder', 'open_exports', 'open_url'):
                if method == 'pick_audio':
                    value, _ = QFileDialog.getOpenFileNames(self.window, 'Audio', '', 'Audio (*.wav *.mp3 *.m4a *.aac *.flac *.ogg *.oga *.opus *.wma *.aif *.aiff);;Video with sound (*.mp4 *.mov *.mkv *.webm *.m4v *.avi)')
                elif method == 'pick_images':
                    value, _ = QFileDialog.getOpenFileNames(self.window, 'Images', '', 'Images (*.png *.jpg *.jpeg *.webp *.bmp *.tif *.tiff)')
                elif method == 'pick_video':
                    value, _ = QFileDialog.getOpenFileName(self.window, 'Video', '', 'Video (*.mp4 *.mov *.mkv *.avi *.webm *.m4v)')
                elif method == 'pick_folder':
                    value = QFileDialog.getExistingDirectory(self.window, 'Model folder')
                elif method == 'export_folder':
                    value = QFileDialog.getExistingDirectory(self.window, 'Export folder', str(self.export_folder()))
                    if value:
                        settings = self.service.call('settings')
                        settings['export_folder'] = value
                        self.service.call('settings', {'value': settings})
                elif method == 'open_exports':
                    folder = self.export_folder()
                    QDesktopServices.openUrl(QUrl.fromLocalFile(str(folder)))
                    value = str(folder)
                else:
                    url = QUrl(str(payload['url']))
                    if url.scheme() != 'https' or url.host() not in ('huggingface.co', 'github.com'):
                        raise ValueError('Only model source links are supported.')
                    value = QDesktopServices.openUrl(url)
                self.response.emit(id, json.dumps({'ok': True, 'value': value}))
                return
            if method == 'export_grid':
                width, height = int(payload['width']), int(payload['height'])
                if width < 1 or height < 1 or width*height > 100_000_000:
                    raise ValueError('Reduce export resolution or grid size.')
                canvas = QImage(width, height, QImage.Format.Format_ARGB32)
                canvas.fill(QColor(payload.get('background', '#101319')))
                painter = QPainter(canvas)
                try:
                    for card in payload['cards']:
                        img = QImage.fromData(base64.b64decode(card['data'].split(',', 1)[1]), 'PNG')
                        if img.isNull():
                            raise ValueError('A card could not be rendered.')
                        painter.drawImage(QRectF(card['x'], card['y'], card['width'], card['height']), img)
                finally:
                    painter.end()
                path = self.export_path(payload.get('name', 'visualization-grid'), 'png')
                if not canvas.save(str(path)):
                    raise ValueError('Export could not be saved.')
                self.response.emit(id, json.dumps({'ok': True, 'value': str(path)}))
                return
            if method in ("pick_file", "pick_structured"):
                filters = 'Structured data (*.csv *.tsv *.xlsx *.xlsm *.json *.jsonl *.ndjson)' if method == 'pick_structured' else 'Documents (*.pdf *.txt *.epub *.docx)'
                path, _ = QFileDialog.getOpenFileName(self.window, "Import into Judy", "", filters)
                self.response.emit(id, json.dumps({"ok": True, "value": path or None}))
                return
            if method == "export":
                fmt = payload["format"]
                extension = {"svg": "svg", "png": "png", "csv": "csv", "json": "json"}[fmt]
                if payload.get('quick'):
                    path = str(self.export_path(payload.get('name', 'analysis'), extension))
                else:
                    path, _ = QFileDialog.getSaveFileName(self.window, "Export analysis", str(self.export_folder() / ('analysis.' + extension)),
                                                        f"{fmt.upper()} (*.{extension})")
                if not path:
                    self.response.emit(id, json.dumps({"ok": True, "value": False}))
                    return
                if not path.lower().endswith("." + extension):
                    path += "." + extension
                if fmt in ("svg", "png"):
                    data = payload["data"]
                    raw = base64.b64decode(data.split(",", 1)[1]) if ";base64," in data else unquote(data.split(",", 1)[1]).encode()
                    if fmt == "svg":
                        Path(path).write_bytes(raw)
                    else:
                        img = QImage.fromData(raw, "PNG")
                        if img.isNull():
                            raise ValueError("Chart image could not be exported.")
                        if not img.save(path):
                            raise ValueError("Could not save the chart image.")
                else:
                    job = self.service.call("job", {"id": payload["id"]})
                    if fmt == "json":
                        Path(path).write_text(json.dumps(job, ensure_ascii=False, indent=2), encoding="utf-8")
                    else:
                        with open(path, "w", newline="", encoding="utf-8-sig") as stream:
                            writer = csv.writer(stream)
                            writer.writerow(["item", "pages", "timestamp_seconds", "image", "score_0_100", "label", "top_label_probability", "text", "source_records_json"])
                            safe = lambda s: "'" + s if isinstance(s, str) and s.lstrip().startswith(("=", "+", "-", "@")) else s
                            for row in job["results"]:
                                chunk = job["chunks"][row["index"]]
                                writer.writerow([row["index"] + 1, ",".join(map(str, chunk["pages"])), chunk.get('timestamp', ''), chunk.get('image', ''), row["score"],
                                                 safe(job["config"]["options"][row["label_index"]]["label"]), row["certainty"], safe(chunk["text"]),
                                                 json.dumps(chunk.get('records', []), ensure_ascii=False)])
                self.response.emit(id, json.dumps({"ok": True, "value": path}))
                return
            self.pool.submit(self._call, id, method, payload)
        except Exception as exc:
            self.response.emit(id, json.dumps({"ok": False, "error": str(exc)}))

    def export_folder(self):
        settings = self.service.call('settings')
        documents = QStandardPaths.writableLocation(QStandardPaths.StandardLocation.DocumentsLocation)
        folder = Path(settings.get('export_folder') or default_exports(DATA, HOME, documents))
        folder.mkdir(parents=True, exist_ok=True)
        return folder

    def export_path(self, name, extension):
        name = re.sub(r'[^\w .-]', '_', str(name)).strip(' .')[:100] or 'visualization'
        folder = self.export_folder()
        path = folder / (name + '.' + extension)
        number = 2
        while path.exists():
            path = folder / f'{name}-{number}.{extension}'
            number += 1
        return path

    def _call(self, id, method, payload):
        try:
            self.response.emit(id, json.dumps({"ok": True, "value": self.service.call(method, payload)}, ensure_ascii=False))
        except Exception as exc:
            with open(DATA / "errors.log", "a", encoding="utf-8") as stream:
                traceback.print_exc(file=stream)
            self.response.emit(id, json.dumps({"ok": False, "error": str(exc)}))


def keep_qt_out_of_app_data(environ=os.environ):
    """Qt Quick creates a pipeline-cache folder under %LOCALAPPDATA%\\Judy\\Judy at start-up, even when a cache file is
    given. Judy's window never fills it, so turning the disk cache off loses nothing and keeps a Judy installed to one
    folder from writing anywhere else."""
    environ.setdefault("QSG_RHI_DISABLE_DISK_CACHE", "1")


def main():
    keep_qt_out_of_app_data()
    app = QApplication(sys.argv)
    app.setApplicationName("Judy")
    app.setOrganizationName("Judy")
    app.setStyle("Fusion")
    app.setWindowIcon(QIcon(str(ROOT / "ui" / "icon.svg")))
    if DATA_PROBLEM:
        QMessageBox.critical(None, "Judy", DATA_PROBLEM)
        sys.exit(1)
    service = Studio(DATA, ROOT)
    window = QMainWindow()
    window.setWindowTitle("Judy")
    window.resize(1480, 960)
    window.setMinimumSize(1000, 700)
    view = QWebEngineView(window)
    view.page().setBackgroundColor(QColor("#10171e"))
    interceptor = LocalOnly(view)
    view.page().profile().setUrlRequestInterceptor(interceptor)
    view.settings().setAttribute(QWebEngineSettings.WebAttribute.LocalContentCanAccessRemoteUrls, False)
    channel = QWebChannel(view.page())
    bridge = Bridge(service, window)
    channel.registerObject("studio", bridge)
    view.page().setWebChannel(channel)
    view.setUrl(QUrl.fromLocalFile(str(ROOT / "ui" / "index.html")))
    window.setCentralWidget(view)
    window.show()
    code = app.exec()
    service.close()
    # Completed chunks are persisted atomically. Avoid waiting on an in-flight native model call at exit.
    os._exit(code)


if __name__ == "__main__":
    main()

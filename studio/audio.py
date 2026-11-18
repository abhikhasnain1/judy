"""Imported audio: decoded once to mono WAV, split into clips, with waveform peaks for display.

Decoding uses the FFmpeg bundled with Qt and runs in a short-lived child process (`--decode-audio`), so a damaged file
cannot take the window down. Everything stays on this computer.
"""
from __future__ import annotations

import io
import math
import re
import subprocess
import sys
import uuid
import wave
from pathlib import Path

import numpy as np

AUDIO_EXTENSIONS = {'.wav', '.mp3', '.m4a', '.aac', '.flac', '.ogg', '.oga', '.opus', '.wma', '.aif', '.aiff'}
VIDEO_EXTENSIONS = {'.mp4', '.mov', '.mkv', '.webm', '.m4v', '.avi'}
SAMPLE_RATE = 48000      # what CLAP expects, so clips reach it without a second conversion
MAX_FILES, MAX_CLIPS, MAX_SECONDS = 500, 5000, 6 * 3600
FILE_PEAKS, CLIP_PEAKS = 240, 48
SHORTEST_CLIP = 0.5
MP3_RATES_1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
MP3_RATES_2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]


def clock(seconds):
    seconds = int(round(seconds))
    hours, rest = divmod(seconds, 3600)
    return (f"{hours}:" if hours else "") + f"{rest // 60:02}:{rest % 60:02}"


def natural_key(path):
    return [int(x) if x.isdigit() else x.casefold() for x in re.split(r'(\d+)', Path(path).name)]


# --- the decoder process ---------------------------------------------------------------------------
def decode_process(source, target):
    """Entry point of `--decode-audio`: writes `target` as 48 kHz mono 16-bit WAV. Returns an exit code."""
    from PySide6.QtCore import QCoreApplication, QTimer, QUrl
    from PySide6.QtMultimedia import QAudioDecoder, QAudioFormat
    app = QCoreApplication.instance() or QCoreApplication(['judy-audio'])
    wanted = QAudioFormat()
    wanted.setSampleRate(SAMPLE_RATE)
    wanted.setChannelCount(1)
    wanted.setSampleFormat(QAudioFormat.SampleFormat.Int16)
    decoder = QAudioDecoder()
    decoder.setAudioFormat(wanted)
    decoder.setSource(QUrl.fromLocalFile(str(source)))
    outcome = {'code': 2, 'frames': 0}
    out = wave.open(str(target), 'wb')
    out.setnchannels(1)
    out.setsampwidth(2)
    out.setframerate(SAMPLE_RATE)

    def ready():
        while decoder.bufferAvailable():
            data = decoder.read()
            raw = bytes(data.constData())[:data.byteCount()]
            out.writeframesraw(raw)
            outcome['frames'] += len(raw) // 2
            if outcome['frames'] > MAX_SECONDS * SAMPLE_RATE:
                outcome['code'] = 3
                app.quit()

    def finished():
        ready()
        outcome['code'] = 0 if outcome['frames'] else 2
        app.quit()

    decoder.bufferReady.connect(ready)
    decoder.finished.connect(finished)
    decoder.error.connect(lambda *_: app.quit())
    QTimer.singleShot(0, decoder.start)
    app.exec()
    decoder.stop()
    out.close()
    return outcome['code']


def decoder_command(app_root):
    if getattr(sys, 'frozen', False):
        return [sys.executable, '--decode-audio']
    return [sys.executable, str(Path(app_root) / 'desktop.py'), '--decode-audio']


def mp3_frames(data):
    """(offset of the first audio frame, its size, seconds of audio) counted from the MP3's own frame headers."""
    at = 0
    if data[:3] == b'ID3' and len(data) > 10:
        at = 10 + ((data[6] & 127) << 21 | (data[7] & 127) << 14 | (data[8] & 127) << 7 | (data[9] & 127))
    first, size, samples, rate = None, 0, 0, 0
    while at + 4 <= len(data):
        head = int.from_bytes(data[at:at + 4], 'big')
        version, layer, bitrate, speed = head >> 19 & 3, head >> 17 & 3, head >> 12 & 15, head >> 10 & 3
        if head >> 21 != 0x7FF or version == 1 or layer != 1 or not 0 < bitrate < 15 or speed == 3:
            at += 1
            continue
        mpeg1 = version == 3
        table = MP3_RATES_1 if mpeg1 else MP3_RATES_2
        rate = {3: 44100, 2: 22050, 0: 11025}[version] * (1, 48 / 44.1, 32 / 44.1)[speed] if speed else {3: 44100, 2: 22050, 0: 11025}[version]
        rate = round(rate)
        length = (144 if mpeg1 else 72) * table[bitrate] * 1000 // rate + (head >> 9 & 1)
        if first is None:
            first, size = at, length
        samples += 1152 if mpeg1 else 576
        at += max(1, length)
    return first, size, samples / rate if rate else 0.0


def run_decoder(source, target, app_root):
    done = subprocess.run(decoder_command(app_root) + [str(source), str(target)], capture_output=True, timeout=3600,
                          creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    if done.returncode == 3:
        raise ValueError(f'{Path(source).name} is longer than the 6-hour limit.')
    if done.returncode != 0 or not Path(target).exists():
        raise ValueError(f'{Path(source).name} could not be read. Try WAV, MP3, M4A, FLAC or OGG.')


def decode(source, target, app_root):
    run_decoder(source, target, app_root)
    if Path(source).suffix.lower() != '.mp3':
        return
    # Some MP3s carry a length tag that is too short, which would silently cut the recording off.
    data = Path(source).read_bytes()
    first, size, seconds = mp3_frames(data)
    with wave.open(str(target), 'rb') as out:
        decoded = out.getnframes() / out.getframerate()
    if first is None or decoded >= seconds * .98 or not (b'Info' in data[first:first + 200] or b'Xing' in data[first:first + 200]):
        return
    repaired = Path(target).with_suffix('.repair.mp3')
    try:
        repaired.write_bytes(data[:first] + data[first + size:])
        run_decoder(repaired, target, app_root)
    finally:
        repaired.unlink(missing_ok=True)


# --- reading -----------------------------------------------------------------------------------------
def read_samples(path, start=0.0, end=None):
    """16-bit mono samples between two times, as floats from -1 to 1."""
    with wave.open(str(path), 'rb') as source:
        rate, total = source.getframerate(), source.getnframes()
        first = max(0, min(total, int(round(start * rate))))
        last = total if end is None else max(first, min(total, int(round(end * rate))))
        source.setpos(first)
        raw = source.readframes(last - first)
    return np.frombuffer(raw, dtype='<i2').astype(np.float32) / 32768.0, rate


def clip_samples(path, start, end, rate=None):
    samples, source_rate = read_samples(path, start, end)
    if rate and rate != source_rate:
        from scipy.signal import resample_poly
        divisor = math.gcd(int(rate), int(source_rate))
        samples = resample_poly(samples, int(rate) // divisor, int(source_rate) // divisor).astype(np.float32)
    return samples


def clip_wav_bytes(path, start, end):
    samples, rate = read_samples(path, start, end)
    buffer = io.BytesIO()
    with wave.open(buffer, 'wb') as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(rate)
        out.writeframes((np.clip(samples, -1, 1) * 32767).astype('<i2').tobytes())
    return buffer.getvalue()


def peaks(samples, count, scale=None):
    """Loudest level in each of `count` equal slices, from 0 to 100."""
    if not len(samples):
        return [0] * count
    level = np.abs(samples)
    edges = np.linspace(0, len(level), count + 1).astype(int)
    values = np.array([level[a:max(a + 1, b)].max() if a < len(level) else 0 for a, b in zip(edges[:-1], edges[1:])])
    top = scale or float(values.max()) or 1.0
    return [int(round(min(1.0, float(v) / top) * 100)) for v in values]


def clip_ranges(duration, interval):
    """(start, end) of each clip. A very short remainder joins the clip before it."""
    if not interval:
        return [(0.0, duration)]
    count = max(1, math.ceil(duration / interval - 1e-9))
    ranges = [(i * interval, min(duration, (i + 1) * interval)) for i in range(count)]
    if len(ranges) > 1 and ranges[-1][1] - ranges[-1][0] < SHORTEST_CLIP:
        ranges[-2:] = [(ranges[-2][0], duration)]
    return ranges


def import_audio(paths, root, app_root, interval=10, decoder=decode):
    """Decode audio files into one source. `interval` is the clip length in seconds; 0 keeps each file whole."""
    if not paths or len(paths) > MAX_FILES:
        raise ValueError(f'Select between 1 and {MAX_FILES} audio files.')
    interval = float(interval or 0)
    if not math.isfinite(interval) or (interval and interval < 1) or interval > 3600:
        raise ValueError('Use a clip length from 1 second to 1 hour, or 0 to keep each file whole.')
    ordered = sorted(paths, key=natural_key)
    for path in ordered:
        if Path(path).suffix.lower() not in AUDIO_EXTENSIONS | VIDEO_EXTENSIONS:
            raise ValueError('Use WAV, MP3, M4A, AAC, FLAC, OGG, Opus, WMA or AIFF audio, or a video file with sound.')
    folder = Path(root) / uuid.uuid4().hex
    folder.mkdir(parents=True)
    items, files, offset = [], [], 0.0
    for number, path in enumerate(ordered):
        source = Path(path)
        target = folder / f'{number:04}.wav'
        decoder(source, target, app_root)
        samples, rate = read_samples(target)
        duration = len(samples) / rate
        if duration <= 0:
            raise ValueError(f'{source.name} has no sound to import.')
        relative = target.relative_to(root).as_posix()
        scale = float(np.abs(samples).max()) or 1.0
        files.append({'name': source.name, 'audio': relative, 'duration': duration, 'peaks': peaks(samples, FILE_PEAKS)})
        for start, end in clip_ranges(duration, interval):
            part = samples[int(start * rate):int(end * rate)]
            label = source.name if not interval else f'{source.stem} · {clock(start)}–{clock(end)}'
            items.append({'audio': relative, 'name': label, 'file': number, 'clip_start': start, 'clip_end': end,
                          'timestamp': offset + start, 'clip_seconds': end - start, 'peaks': peaks(part, CLIP_PEAKS, scale)})
            if len(items) > MAX_CLIPS:
                raise ValueError(f'This creates more than {MAX_CLIPS:,} clips. Use a longer clip length.')
        offset += duration
    return {'name': files[0]['name'] if len(files) == 1 else f'{len(files)} audio files', 'modality': 'audio', 'items': items, 'files': files,
            'duration': offset, 'sampling': {'interval': interval}, 'words': 0, 'text': '', 'blocks': [], 'paginated': False}

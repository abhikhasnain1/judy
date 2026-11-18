"""Managed local images and sampled video frames. Audio lives in audio.py."""
import math
import re
import uuid
from pathlib import Path

from PIL import Image, ImageOps

IMAGE_EXTENSIONS = {'.jpg', '.jpeg', '.png', '.webp', '.bmp', '.tif', '.tiff'}
VIDEO_EXTENSIONS = {'.mp4', '.mov', '.mkv', '.avi', '.webm', '.m4v'}


def natural_key(path):
    return [int(x) if x.isdigit() else x.casefold() for x in re.split(r'(\d+)', Path(path).name)]


def save_image(image, path):
    image = ImageOps.exif_transpose(image).convert('RGB')
    image.thumbnail((2048, 2048))
    image.save(path, 'JPEG', quality=93)
    return image.width, image.height


def import_images(paths, root):
    if not paths or len(paths) > 2000:
        raise ValueError('Select between 1 and 2,000 images.')
    folder = Path(root) / uuid.uuid4().hex
    folder.mkdir(parents=True)
    items = []
    for i, source in enumerate(sorted(paths, key=natural_key)):
        source = Path(source)
        if source.suffix.lower() not in IMAGE_EXTENSIONS:
            raise ValueError('Use PNG, JPG, WebP, BMP or TIFF images.')
        dest = folder / f'{i:06}.jpg'
        with Image.open(source) as img:
            width, height = save_image(img, dest)
        items.append({'image': dest.relative_to(root).as_posix(), 'name': source.name, 'width': width, 'height': height})
    return {'name': Path(paths[0]).stem if len(items) == 1 else f'{len(items)} images', 'modality': 'images',
            'items': items, 'words': 0, 'text': '', 'blocks': [], 'paginated': False}


def import_video(path, root, interval=2, start=0, end=None):
    import cv2
    interval, start = float(interval), float(start)
    end = float(end) if end not in (None, '') else None
    if not all(math.isfinite(x) for x in (interval, start)) or interval < .1 or start < 0:
        raise ValueError('Use an interval of at least 0.1 seconds and a nonnegative start.')
    if end is not None and (not math.isfinite(end) or end <= start):
        raise ValueError('End time must be after start time.')
    source = Path(path)
    if source.suffix.lower() not in VIDEO_EXTENSIONS:
        raise ValueError('Use MP4, MOV, MKV, AVI, WebM or M4V video.')
    cap = cv2.VideoCapture(str(source))
    try:
        fps, count = cap.get(cv2.CAP_PROP_FPS), cap.get(cv2.CAP_PROP_FRAME_COUNT)
        if not cap.isOpened() or fps <= 0 or count <= 0:
            raise ValueError('This video codec could not be read. Try MP4 (H.264).')
        duration = count / fps
        stop = min(end if end is not None else duration, duration)
        if start >= stop:
            raise ValueError('Start time is outside the video.')
        total = math.ceil((stop-start)/interval)
        if total > 2000:
            raise ValueError(f'This would create {total:,} frames. Increase the interval or shorten the range (2,000-frame limit).')
        folder = Path(root) / uuid.uuid4().hex
        folder.mkdir(parents=True)
        items, previous = [], -1
        for i in range(total):
            frame = min(int(round((start + i*interval)*fps)), int(count)-1)
            if frame == previous:
                continue
            previous = frame
            if not cap.set(cv2.CAP_PROP_POS_FRAMES, frame):
                raise ValueError(f'This codec cannot seek to frame {frame}.')
            ok, pixels = cap.read()
            if not ok:
                raise ValueError(f'Could not decode frame {frame}; no partial collection was imported.')
            dest = folder / f'{len(items):06}.jpg'
            img = Image.fromarray(cv2.cvtColor(pixels, cv2.COLOR_BGR2RGB))
            width, height = save_image(img, dest)
            timestamp = frame/fps
            items.append({'image': dest.relative_to(root).as_posix(), 'name': f'{source.stem} · {timestamp:.2f}s',
                          'timestamp': timestamp, 'frame': frame, 'width': width, 'height': height})
        return {'name': source.name, 'modality': 'video', 'items': items, 'duration': duration,
                'sampling': {'interval': interval, 'start': start, 'end': stop}, 'words': 0, 'text': '', 'blocks': [], 'paginated': False}
    finally:
        cap.release()


def media_chunks(doc):
    n = len(doc['items'])
    return [{'index': i, **item, 'text': item['name'], 'words': 0, 'pages': [], 'start': i, 'end': i+1,
             'position': (item.get('timestamp', i) / (doc.get('duration') or max(1, n-1))) * 100}
            for i, item in enumerate(doc['items'])]

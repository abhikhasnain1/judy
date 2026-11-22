"""Which model to suggest for this computer, worked out on this computer.

Judy reads the graphics card (through the NVIDIA driver's own nvidia-smi), the memory and the free disk space, then
suggests the most capable judging model that fits. Nothing is sent anywhere.
"""
from __future__ import annotations

import shutil
import subprocess
from pathlib import Path

GB = 1024 ** 3

# Most capable first. Each needs: graphics memory (GB, None = runs well without a graphics card), system memory (GB)
# and disk space for the download (GB).
CHOICES = [
    {'key': 'knowline', 'vram': 12, 'ram': 16, 'disk': 12, 'handles': 'text, images and video frames',
     'why': "it's the most capable model Judy offers, and it fits in your graphics card's memory, so it runs quickly"},
    {'key': 'gliclass-vl', 'vram': 8, 'ram': 12, 'disk': 7, 'handles': 'text and images',
     'why': "it fits in your graphics card's memory and judges both text and pictures"},
    {'key': 'gliclass', 'vram': None, 'ram': 4, 'disk': 2, 'handles': 'text',
     'why': "it's small and runs well without a graphics card"},
]
PICTURES = {'key': 'siglip', 'ram': 4, 'disk': 1.5, 'handles': 'images and video frames'}


def _gpu():
    """The NVIDIA card with the most memory, or None."""
    exe = shutil.which('nvidia-smi')
    if not exe:
        return None
    try:
        out = subprocess.run([exe, '--query-gpu=name,memory.total', '--format=csv,noheader,nounits'], capture_output=True,
                             text=True, timeout=8, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0)).stdout
    except (OSError, subprocess.SubprocessError):
        return None
    cards = []
    for line in out.strip().splitlines():
        name, _, mib = line.rpartition(',')
        try:
            cards.append({'name': name.strip(), 'memory_gb': round(int(mib.strip()) / 1024, 1)})
        except ValueError:
            continue
    return max(cards, key=lambda c: c['memory_gb']) if cards else None


def _memory_gb():
    try:
        import psutil
        return round(psutil.virtual_memory().total / GB, 1)
    except Exception:                       # psutil missing or failing: ask Windows directly
        try:
            import ctypes

            class Status(ctypes.Structure):
                _fields_ = [('length', ctypes.c_ulong), ('load', ctypes.c_ulong), ('total', ctypes.c_ulonglong),
                            ('available', ctypes.c_ulonglong), ('page_total', ctypes.c_ulonglong), ('page_free', ctypes.c_ulonglong),
                            ('virtual_total', ctypes.c_ulonglong), ('virtual_free', ctypes.c_ulonglong), ('extended', ctypes.c_ulonglong)]
            s = Status(); s.length = ctypes.sizeof(Status)
            ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(s))
            return round(s.total / GB, 1)
        except Exception:
            return None


def system_profile(data_root, gpu=_gpu, memory=_memory_gb):
    folder = Path(data_root)
    while not folder.exists() and folder != folder.parent:
        folder = folder.parent
    usage = shutil.disk_usage(folder)
    return {'gpu': gpu(), 'memory_gb': memory(), 'free_disk_gb': round(usage.free / GB, 1), 'drive': folder.anchor}


def recommend(profile, catalog):
    """The model to suggest, and an optional second one for pictures, with plain reasons."""
    gpu, memory, disk = profile.get('gpu'), profile.get('memory_gb'), profile.get('free_disk_gb') or 0
    pick = None
    for c in CHOICES:
        fits_card = c['vram'] is None or (gpu is not None and gpu['memory_gb'] >= c['vram'])
        fits_memory = memory is None or memory >= c['ram']
        if fits_card and fits_memory and disk >= c['disk']:
            pick = c
            break
    if pick is None:
        return {'profile': profile, 'choice': None,
                'problem': f"There isn't enough free space on {profile.get('drive') or 'the data drive'} for any model. "
                           f"The smallest needs about {CHOICES[-1]['disk']} GB."}
    info = catalog[pick['key']]
    choice = {'key': pick['key'], 'name': info['name'], 'download': info.get('download', ''), 'handles': pick['handles'],
              'reason': f"Suggested because {pick['why']}."}
    extra = None
    if 'images' not in pick['handles'] and disk >= pick['disk'] + PICTURES['disk']:
        p = catalog[PICTURES['key']]
        extra = {'key': PICTURES['key'], 'name': p['name'], 'download': p.get('download', ''), 'handles': PICTURES['handles'],
                 'reason': f"If you'll work with pictures or video, add {p['name']}: it matches images quickly without a graphics card."}
    return {'profile': profile, 'choice': choice, 'also': extra, 'problem': None}

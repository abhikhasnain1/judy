"""Saving files safely on Windows, where a file cannot be replaced while anything else has it open."""
from __future__ import annotations

import os
import time

ATTEMPTS = 40
WAIT = 0.05


def replace_file(source, target):
    """Move a finished temporary file into place, waiting briefly if another program is reading the target."""
    for attempt in range(ATTEMPTS):
        try:
            return os.replace(source, target)
        except PermissionError:
            if attempt == ATTEMPTS - 1:
                raise
            time.sleep(WAIT)

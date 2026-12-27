"""Writes a file so that a reader or a power loss never leaves half of it."""

import os
from collections.abc import Callable
from functools import partial
from pathlib import Path

# Windows cannot open a directory, so it cannot sync one
OPEN_DIRECTORY: Callable[[Path], int] | None = None if os.name == "nt" else partial(os.open, flags=os.O_RDONLY)


def write_atomic(
    directory: Path,
    name: str,
    data: bytes,
    *,
    fsync: Callable[[int], None] = os.fsync,
    open_directory: Callable[[Path], int] | None = OPEN_DIRECTORY,
) -> None:
    """Writes a file next to its target, syncs it to disk and renames it, so readers never see half a file.

    Then it syncs the directory where the platform can open one, so a power loss cannot undo the rename.
    """
    temporary = directory / f".{name}.tmp"
    try:
        with temporary.open("wb") as file:
            file.write(data)
            file.flush()
            fsync(file.fileno())
        temporary.replace(directory / name)
    finally:
        temporary.unlink(missing_ok=True)
    if open_directory is not None:
        descriptor = open_directory(directory)
        try:
            fsync(descriptor)
        finally:
            os.close(descriptor)

from __future__ import annotations

from pathlib import Path

from fastapi import HTTPException

from config import data_dir


def safe_file(path: str) -> Path:
    resolved = Path(path).resolve()
    root = data_dir().resolve()
    if resolved != root and root not in resolved.parents:
        raise HTTPException(403, "Path not allowed")
    if not resolved.exists() or not resolved.is_file():
        raise HTTPException(404, "File not found")
    return resolved

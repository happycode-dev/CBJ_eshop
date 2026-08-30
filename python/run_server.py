from __future__ import annotations

import os
import sys
from pathlib import Path


def _prepare_path() -> None:
    if getattr(sys, "frozen", False):
        base = Path(getattr(sys, "_MEIPASS", Path(sys.executable).parent))
    else:
        base = Path(__file__).resolve().parent
    sys.path.insert(0, str(base))


_prepare_path()

import uvicorn
from app import app


def main() -> None:
    port = int(os.environ.get("PHOTO_EDITOR_PORT", "8765"))
    uvicorn.run(app, host="127.0.0.1", port=port, log_level="info")


if __name__ == "__main__":
    main()

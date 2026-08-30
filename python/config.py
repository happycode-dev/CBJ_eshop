from __future__ import annotations

import json
import os
import shutil
import sys
from pathlib import Path
from typing import Any

DEFAULTS: dict[str, Any] = {
    "text_threshold": 0.58,
    "box_padding": 2,
    "blur_type": "inpaint",
    "blur_radius": 18,
    "mosaic_size": 16,
    "bg_model": "auto",
    "jpeg_quality": 92,
    "theme": "dark",
}


def data_dir() -> Path:
    raw = os.environ.get("PHOTO_EDITOR_DATA_DIR")
    if raw:
        path = Path(raw)
    else:
        path = Path(__file__).resolve().parent.parent / "user-data"
    path.mkdir(parents=True, exist_ok=True)
    return path


def _frozen_base() -> Path | None:
    if not getattr(sys, "frozen", False):
        return None
    meipass = getattr(sys, "_MEIPASS", None)
    if meipass:
        return Path(meipass)
    return Path(sys.executable).resolve().parent


def bundled_models_dir() -> Path:
    frozen = _frozen_base()
    if frozen:
        return frozen / "models"
    return Path(__file__).resolve().parent / "models"


_OCR_FILES = (
    "PP-OCRv6_det_small.onnx",
    "PP-OCRv6_rec_small.onnx",
    "ch_ppocr_mobile_v2.0_cls_mobile.onnx",
)


def models_dir() -> Path:
    frozen = _frozen_base()
    path = (data_dir() / "models") if frozen else bundled_models_dir()
    path.mkdir(parents=True, exist_ok=True)
    (path / "rembg").mkdir(parents=True, exist_ok=True)
    (path / "rapidocr").mkdir(parents=True, exist_ok=True)
    os.environ["U2NET_HOME"] = str(path / "rembg")
    return path


def _copy_if_missing(src: Path, dest: Path) -> None:
    if not src.exists() or dest.exists():
        return
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(src, dest)


def seed_local_models() -> Path:
    dest = models_dir()
    sources: list[Path] = []
    bundled = bundled_models_dir()
    if bundled.resolve() != dest.resolve():
        sources.append(bundled)
    sources.append(data_dir() / "models")
    roaming = os.environ.get("APPDATA")
    if roaming:
        sources.append(
            Path(roaming) / "product-photo-editor" / "photo-editor" / "models"
        )
    for appdata in sources:
        for sub in ("rembg", "rapidocr"):
            src_dir = appdata / sub
            if not src_dir.exists():
                continue
            for file in src_dir.glob("*.onnx"):
                _copy_if_missing(file, dest / sub / file.name)
    try:
        import rapidocr

        pkg = Path(rapidocr.__file__).resolve().parent / "models"
    except Exception:
        pkg = None
    if pkg and pkg.exists():
        for name in _OCR_FILES:
            _copy_if_missing(pkg / name, dest / "rapidocr" / name)
    return dest


def settings_path() -> Path:
    return data_dir() / "settings.json"


def load_settings() -> dict[str, Any]:
    path = settings_path()
    if not path.exists():
        path.write_text(json.dumps(DEFAULTS, indent=2), encoding="utf-8")
        return DEFAULTS.copy()
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        data = {}
    return {**DEFAULTS, **data}


def save_settings(values: dict[str, Any]) -> dict[str, Any]:
    merged = {**load_settings(), **values}
    settings_path().write_text(json.dumps(merged, indent=2), encoding="utf-8")
    return merged

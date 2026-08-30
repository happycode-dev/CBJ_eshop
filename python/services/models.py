from __future__ import annotations

from config import seed_local_models
from services import background, blur


def status() -> dict:
    seed_local_models()
    ocr = blur.ocr_status()
    bg = background.background_status()
    return {
        "ocr": ocr,
        "background": bg,
    }


def download(which: str = "all") -> dict:
    seed_local_models()
    if which in ("all", "ocr"):
        blur.init_ocr(force=True)
    if which in ("all", "bg"):
        background.warmup("u2netp")
        if background.should_download_sharp():
            background.warmup("isnet-general-use")
    return status()

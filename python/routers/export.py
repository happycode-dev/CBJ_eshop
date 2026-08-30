from __future__ import annotations

from pathlib import Path

from fastapi import APIRouter

from config import load_settings
from schemas import ExportBody
from services.session import store

router = APIRouter()


@router.post("/export")
def export_images(body: ExportBody):
    settings = load_settings()
    quality = body.jpeg_quality or settings["jpeg_quality"]
    dest = Path(body.dest)
    if body.image_id:
        path = store.export_image(body.image_id, dest, quality)
        return {"files": [str(path)]}
    if body.image_ids:
        files = store.export_selected(body.image_ids, dest, quality)
        return {"files": files}
    files = store.export_all(dest, quality)
    return {"files": files}

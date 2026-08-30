from __future__ import annotations

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from config import load_settings, save_settings
from http_util import safe_file
from schemas import DownloadBody, ImportBody, SettingsBody
from services import models as model_service
from services.session import store

router = APIRouter()


@router.get("/health")
def health():
    return {"ok": True}


@router.get("/settings")
def get_settings():
    return load_settings()


@router.put("/settings")
def put_settings(body: SettingsBody):
    values = {k: v for k, v in body.model_dump().items() if v is not None}
    if values.get("theme") not in (None, "dark", "white"):
        values["theme"] = "dark"
    return save_settings(values)


@router.get("/models/status")
def models_status():
    return model_service.status()


@router.post("/models/download")
def models_download(body: DownloadBody):
    try:
        return model_service.download(body.which)
    except Exception as exc:
        raise HTTPException(500, str(exc)) from exc


@router.post("/session/import")
def session_import(body: ImportBody):
    return {"images": store.import_paths(body.paths)}


@router.post("/session/fresh")
def session_fresh():
    store.fresh_start()
    return {"ok": True, "images": []}


@router.get("/session/images")
def session_images():
    return {"images": store.list_images()}


@router.post("/session/reset/{image_id}")
def session_reset(image_id: str):
    try:
        return store.reset_image(image_id)
    except KeyError as exc:
        raise HTTPException(404, "Image not found") from exc


@router.delete("/session/images/{image_id}")
def session_delete(image_id: str):
    store.remove_image(image_id)
    return {"ok": True}


@router.post("/library/{kind}")
def library_import(kind: str, body: ImportBody):
    if kind not in {"backgrounds", "stamps"}:
        raise HTTPException(400, "Unknown library")
    return {"items": store.import_library(kind, body.paths)}


@router.get("/library/{kind}")
def library_list(kind: str):
    if kind not in {"backgrounds", "stamps"}:
        raise HTTPException(400, "Unknown library")
    return {"items": store.list_library(kind)}


@router.get("/file")
def get_file(path: str):
    file_path = safe_file(path)
    return FileResponse(
        file_path,
        headers={
            "Access-Control-Allow-Origin": "*",
            "Cache-Control": "no-store, no-cache, must-revalidate",
        },
    )

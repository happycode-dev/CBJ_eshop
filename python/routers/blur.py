from __future__ import annotations

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from PIL import Image

from http_util import safe_file
from schemas import CommitBody, DetectBody
from services import blur
from services.session import store

router = APIRouter(prefix="/blur", tags=["blur"])


@router.post("/detect")
def blur_detect(body: DetectBody):
    try:
        item = store.get_image(body.image_id)
    except KeyError as exc:
        raise HTTPException(404, "Image not found") from exc
    if body.base_path:
        image = Image.open(safe_file(body.base_path))
    else:
        source = item["original"] if body.source == "original" else item["working"]
        image = Image.open(source)
    try:
        result = blur.detect_text(image, body.threshold, body.padding)
    except Exception as exc:
        raise HTTPException(500, f"Text detection failed: {exc}") from exc
    mask_path = store.masks / f"{body.image_id}_ai.png"
    result["mask_png"].save(mask_path, "PNG")
    preview = blur.apply_from_mask_file(
        image, mask_path, body.blur_type, body.radius, body.mosaic_size
    )
    preview_path = store.save_preview(body.image_id, preview)
    return {
        "width": result["width"],
        "height": result["height"],
        "detections": result["detections"],
        "mask_path": str(mask_path),
        "preview_path": str(preview_path),
    }


@router.post("/preview")
async def blur_preview(
    image_id: str = Form(...),
    blur_type: str = Form("inpaint"),
    radius: int = Form(18),
    mosaic_size: int = Form(16),
    mask: UploadFile | None = File(None),
    mask_path: str | None = Form(None),
    base_path: str | None = Form(None),
    exact: bool = Form(False),
):
    try:
        working = store.working_image(image_id)
    except KeyError as exc:
        raise HTTPException(404, "Image not found") from exc
    image = Image.open(safe_file(base_path)) if base_path else working
    if mask is not None:
        data = await mask.read()
        path = store.save_mask(image_id, data)
    elif mask_path:
        path = safe_file(mask_path)
    else:
        raise HTTPException(400, "mask or mask_path required")
    preview = blur.apply_from_mask_file(
        image,
        path,
        blur_type,
        radius,
        mosaic_size,
        restore_src=working if blur_type == "restore" else None,
        exact=exact,
    )
    preview_path = store.save_preview(image_id, preview)
    return {"preview_path": str(preview_path)}


@router.post("/commit")
def blur_commit(body: CommitBody):
    try:
        store.get_image(body.image_id)
    except KeyError as exc:
        raise HTTPException(404, "Image not found") from exc
    preview = Image.open(safe_file(body.preview_path))
    return store.mark_edited(body.image_id, preview)

from __future__ import annotations

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from PIL import Image

from schemas import CompositeBody, MattingBody
from services import background
from services.session import store

router = APIRouter(prefix="/background", tags=["background"])


@router.post("/matting")
def background_matting(body: MattingBody):
    try:
        image = store.working_image(body.image_id)
    except KeyError as exc:
        raise HTTPException(404, "Image not found") from exc
    try:
        cutout = background.matting(image, body.model)
    except Exception as exc:
        raise HTTPException(500, f"Background removal failed: {exc}") from exc
    dest = store.cutouts / f"{body.image_id}.png"
    cutout.save(dest, "PNG")
    return {"image_id": body.image_id, "cutout": str(dest)}


@router.post("/refine")
async def background_refine(
    image_id: str = Form(...),
    kind: str = Form("erase"),
    mask: UploadFile = File(...),
):
    if kind not in {"erase", "restore"}:
        raise HTTPException(400, "Use erase or restore.")
    try:
        item = store.get_image(image_id)
    except KeyError as exc:
        raise HTTPException(404, "Image not found") from exc
    cut_path = store.cutouts / f"{image_id}.png"
    if not cut_path.exists():
        raise HTTPException(400, "Remove the background on this photo first.")
    data = await mask.read()
    mask_path = store.save_mask(image_id, data)
    try:
        refined = background.refine_cutout(
            Image.open(cut_path).copy(),
            Image.open(item["original"]).copy(),
            Image.open(mask_path).copy(),
            kind,
        )
    except Exception as exc:
        raise HTTPException(500, f"Could not edit the cut-out: {exc}") from exc
    refined.save(cut_path, "PNG")
    return {"image_id": image_id, "cutout": str(cut_path)}


@router.post("/composite")
def background_composite(body: CompositeBody):
    try:
        store.get_image(body.image_id)
    except KeyError as exc:
        raise HTTPException(404, "Image not found") from exc
    library = {entry["id"]: entry for entry in store.list_library("backgrounds")}
    if body.background_id not in library:
        raise HTTPException(404, "Background not found")
    bg = Image.open(library[body.background_id]["path"])
    ids = [i["id"] for i in store.list_images()] if body.apply_to_all else [body.image_id]
    updated = []
    for image_id in ids:
        cutout_path = store.cutouts / f"{image_id}.png"
        if not cutout_path.exists():
            try:
                src = store.working_image(image_id)
                cutout = background.matting(src)
                cutout.save(cutout_path, "PNG")
            except Exception as exc:
                raise HTTPException(500, f"Background removal failed: {exc}") from exc
        else:
            cutout = Image.open(cutout_path)
        composed = background.composite(
            cutout,
            bg,
            body.fit,
            body.offset_x,
            body.offset_y,
            body.scale,
            body.rotation,
            body.flip_h,
            body.flip_v,
        )
        updated.append(store.mark_edited(image_id, composed))
    return {"images": updated}

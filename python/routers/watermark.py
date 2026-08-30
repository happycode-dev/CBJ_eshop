from __future__ import annotations

from fastapi import APIRouter, HTTPException

from schemas import WatermarkBody
from services import watermark
from services.session import store

router = APIRouter(prefix="/watermark", tags=["watermark"])


@router.post("/apply")
def watermark_apply(body: WatermarkBody):
    ids = [i["id"] for i in store.list_images()] if body.apply_to_all else [body.image_id]
    stamps = [s.model_dump() for s in body.stamps]
    if not body.text.strip() and not stamps:
        raise HTTPException(400, "Add text, a logo, or both.")
    updated = []
    for image_id in ids:
        try:
            image = store.working_image(image_id)
        except KeyError as exc:
            raise HTTPException(404, "Image not found") from exc
        result = image
        if body.text.strip():
            result = watermark.apply_text_watermark(
                result,
                body.text,
                body.pattern,
                body.font_size,
                body.color,
                body.opacity,
                body.rotation,
                body.spacing,
            )
        if stamps:
            src_item = store.get_image(body.image_id)
            target = store.get_image(image_id)
            sx = target["width"] / max(1, src_item["width"])
            sy = target["height"] / max(1, src_item["height"])
            mapped = []
            for stamp in stamps:
                mapped.append(
                    {
                        **stamp,
                        "x": stamp["x"] * sx,
                        "y": stamp["y"] * sy,
                        "scale": stamp["scale"] * min(sx, sy),
                    }
                )
            result = watermark.apply_png_stamps(result, mapped)
        updated.append(store.mark_edited(image_id, result))
    return {"images": updated}

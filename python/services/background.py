from __future__ import annotations

import os
from pathlib import Path
from typing import Any

from PIL import Image

from config import load_settings, models_dir
from services import hardware

_sessions: dict[str, Any] = {}
_last_error: str | None = None

FAST_MODEL = "u2netp"
SHARP_MODEL = "isnet-general-use"
SHARP_MD5 = "fc16ebd8b0c10d971d3513d564d01e29"
_INFER_MAX_SIDE = {
    "u2netp": 640,
    "silueta": 640,
    "isnet-general-use": 768,
}
_MIN_ONNX_BYTES = {
    "u2netp.onnx": 4_000_000,
    "isnet-general-use.onnx": 176_000_000,
}


def _onnx_path(filename: str) -> Path:
    return models_dir() / "rembg" / filename


def _file_md5(path: Path) -> str:
    import hashlib

    digest = hashlib.md5()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _onnx_ready(filename: str) -> bool:
    path = _onnx_path(filename)
    if not path.exists():
        return False
    min_size = _MIN_ONNX_BYTES.get(filename, 1)
    if path.stat().st_size < min_size:
        try:
            path.unlink()
        except OSError:
            pass
        return False
    if filename == f"{SHARP_MODEL}.onnx":
        mark = path.with_suffix(".onnx.ok")
        if mark.exists() and mark.stat().st_mtime >= path.stat().st_mtime:
            return True
        if _file_md5(path) != SHARP_MD5:
            try:
                path.unlink()
                mark.unlink(missing_ok=True)
            except OSError:
                pass
            return False
        mark.write_text("ok", encoding="utf-8")
    return True


def _mark_ready(filename: str) -> None:
    path = _onnx_path(filename)
    if path.exists():
        path.with_suffix(path.suffix + ".ok").write_text("ok", encoding="utf-8")


def recommend_model() -> str:
    return hardware.profile()["recommend"]


def resolve_model(requested: str | None = None) -> str:
    """Pick a model that is already on disk. Never start a download during cut-out."""
    setting = (requested or load_settings().get("bg_model") or "auto").strip()
    sharp_ready = _onnx_ready(f"{SHARP_MODEL}.onnx")
    if setting == FAST_MODEL:
        return FAST_MODEL
    if setting == SHARP_MODEL:
        return SHARP_MODEL if sharp_ready else FAST_MODEL
    # auto
    if recommend_model() == SHARP_MODEL and sharp_ready:
        return SHARP_MODEL
    return FAST_MODEL


def should_download_sharp() -> bool:
    setting = load_settings().get("bg_model") or "auto"
    return setting == SHARP_MODEL or recommend_model() == SHARP_MODEL


def background_status() -> dict[str, Any]:
    machine = hardware.profile()
    using = resolve_model()
    u2 = _onnx_ready("u2netp.onnx")
    isnet = _onnx_ready(f"{SHARP_MODEL}.onnx")
    return {
        "ready": u2 or isnet,
        "u2netp": u2,
        "isnet-general-use": isnet,
        "using": using,
        "machine": machine,
        "error": _last_error,
    }


def _configure_threads() -> None:
    cores = os.cpu_count() or 2
    cap = 6 if hardware.profile()["strong"] else 4
    os.environ.setdefault("OMP_NUM_THREADS", str(max(1, min(cap, cores))))
    os.environ.setdefault("ORT_NUM_THREADS", os.environ["OMP_NUM_THREADS"])


def _session(model: str):
    global _last_error
    models_dir()
    _configure_threads()
    if model == SHARP_MODEL and not _onnx_ready(f"{SHARP_MODEL}.onnx"):
        model = FAST_MODEL
    if model not in _sessions:
        from rembg import new_session

        try:
            _sessions[model] = new_session(model)
            _last_error = None
            _mark_ready(f"{model}.onnx")
        except Exception as exc:
            _last_error = str(exc)
            raise RuntimeError(
                "Could not start the background tool. Check your internet the first time you use it, then try again."
            ) from exc
    return _sessions[model]


def warmup(model: str | None = None) -> None:
    from config import seed_local_models

    seed_local_models()
    name = model or FAST_MODEL
    if name == SHARP_MODEL:
        _sessions.pop(SHARP_MODEL, None)
    _session(name)


def _fit(image: Image.Image, max_side: int) -> Image.Image:
    w, h = image.size
    longest = max(w, h)
    if longest <= max_side:
        return image
    scale = max_side / longest
    return image.resize(
        (max(1, int(w * scale)), max(1, int(h * scale))),
        Image.Resampling.BILINEAR,
    )


def matting(image: Image.Image, model: str | None = None) -> Image.Image:
    from rembg import remove

    name = resolve_model(model)

    src = image.convert("RGBA")
    work = _fit(src, _INFER_MAX_SIDE.get(name, _INFER_MAX_SIDE[FAST_MODEL]))
    session = _session(name)
    cut = remove(work, session=session, alpha_matting=False, post_process_mask=False)
    if not isinstance(cut, Image.Image):
        from io import BytesIO

        cut = Image.open(BytesIO(cut))
    cut = cut.convert("RGBA")
    alpha = cut.getchannel("A")
    if alpha.size != src.size:
        alpha = alpha.resize(src.size, Image.Resampling.BILINEAR)
    out = src.copy()
    out.putalpha(alpha)
    return out


def refine_cutout(
    cutout: Image.Image,
    original: Image.Image,
    mask: Image.Image,
    kind: str,
) -> Image.Image:
    """Erase leftover bits or restore product pixels that were cut too much."""
    import numpy as np

    cut = cutout.convert("RGBA")
    orig = original.convert("RGBA")
    if orig.size != cut.size:
        orig = orig.resize(cut.size, Image.Resampling.BILINEAR)
    mask_rgba = mask.convert("RGBA")
    if mask_rgba.size != cut.size:
        mask_rgba = mask_rgba.resize(cut.size, Image.Resampling.BILINEAR)
    cut_a = np.array(cut)
    orig_a = np.array(orig)
    m = np.array(mask_rgba)
    lum = m[:, :, 0].astype(np.float32)
    alpha = m[:, :, 3].astype(np.float32)
    weight = np.clip(lum * alpha / 65025.0, 0.0, 1.0)
    if kind == "restore":
        w = weight[:, :, None]
        mixed = cut_a.astype(np.float32) * (1.0 - w) + orig_a.astype(np.float32) * w
        mixed[:, :, 3] = np.maximum(cut_a[:, :, 3].astype(np.float32), weight * 255.0)
        return Image.fromarray(np.clip(mixed, 0, 255).astype(np.uint8), "RGBA")
    cut_a[:, :, 3] = (cut_a[:, :, 3].astype(np.float32) * (1.0 - weight)).astype(np.uint8)
    return Image.fromarray(cut_a, "RGBA")


def _paste_rgba(canvas: Image.Image, overlay: Image.Image, x: int, y: int) -> None:
    cw, ch = canvas.size
    ow, oh = overlay.size
    src_x = max(0, -x)
    src_y = max(0, -y)
    dst_x = max(0, x)
    dst_y = max(0, y)
    copy_w = min(ow - src_x, cw - dst_x)
    copy_h = min(oh - src_y, ch - dst_y)
    if copy_w <= 0 or copy_h <= 0:
        return
    piece = overlay.crop((src_x, src_y, src_x + copy_w, src_y + copy_h))
    canvas.alpha_composite(piece, (dst_x, dst_y))


def composite(
    subject: Image.Image,
    background: Image.Image,
    fit: str = "contain",
    offset_x: float = 0.0,
    offset_y: float = 0.0,
    scale: float = 1.0,
    rotation: float = 0.0,
    flip_h: bool = False,
    flip_v: bool = False,
) -> Image.Image:
    bg = background.convert("RGB")
    sub = subject.convert("RGBA")
    canvas = Image.new("RGBA", bg.size, (0, 0, 0, 0))
    canvas.paste(bg.convert("RGBA"), (0, 0))

    bw, bh = bg.size
    sw, sh = sub.size
    if fit == "cover":
        base = max(bw / sw, bh / sh)
    else:
        base = min(bw / sw, bh / sh)
    zoom = max(0.1, float(scale or 1.0))
    new_w = max(1, int(sw * base * zoom))
    new_h = max(1, int(sh * base * zoom))
    placed = sub.resize((new_w, new_h), Image.Resampling.LANCZOS)
    if flip_h:
        placed = placed.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    if flip_v:
        placed = placed.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
    angle = float(rotation or 0.0)
    if angle:
        # Canvas rotates clockwise; Pillow rotates counter-clockwise.
        placed = placed.rotate(-angle, expand=True, resample=Image.Resampling.BICUBIC)

    cx = bw / 2 + offset_x * bw
    cy = bh / 2 + offset_y * bh
    pw, ph = placed.size
    _paste_rgba(canvas, placed, int(cx - pw / 2), int(cy - ph / 2))
    return canvas

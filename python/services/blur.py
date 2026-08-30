from __future__ import annotations

from pathlib import Path
from typing import Any

import cv2
import numpy as np
from PIL import Image

from config import load_settings
from services import hardware

_ocr_engine = None
_ocr_error: str | None = None
_cv_threads_set = False


def _apply_cv_threads() -> None:
    global _cv_threads_set
    if _cv_threads_set:
        return
    try:
        cv2.setNumThreads(int(hardware.profile().get("cv_threads") or 2))
    except Exception:
        pass
    _cv_threads_set = True


def _hide_cfg() -> dict[str, Any]:
    return hardware.profile().get("hide") or {}


def _ocr_det_path() -> Path | None:
    from config import models_dir

    names = ("PP-OCRv6_det_small.onnx", "ch_PP-OCRv4_det_mobile.onnx")
    roots = [models_dir() / "rapidocr"]
    try:
        import rapidocr

        roots.append(Path(rapidocr.__file__).resolve().parent / "models")
    except Exception:
        pass
    for root in roots:
        for name in names:
            path = root / name
            if path.exists():
                return path
    return None


def ocr_status() -> dict[str, Any]:
    det = _ocr_det_path()
    return {
        "ready": _ocr_engine is not None or det is not None,
        "error": _ocr_error,
    }


def init_ocr(force: bool = False) -> None:
    global _ocr_engine, _ocr_error
    _apply_cv_threads()
    if _ocr_engine is not None and not force:
        return
    try:
        from rapidocr import RapidOCR

        from config import models_dir, seed_local_models

        seed_local_models()
        ocr_dir = models_dir() / "rapidocr"
        det = _ocr_det_path()
        params: dict[str, Any] = {
            "Global.use_cls": False,
            "Global.use_rec": False,
            "Global.log_level": "error",
            "Global.model_root_dir": str(ocr_dir),
            "Det.unclip_ratio": 1.15,
            "Det.use_dilation": False,
        }
        if det is not None:
            params["Det.model_path"] = str(det)
        _ocr_engine = RapidOCR(params=params)
        _ocr_error = None
        return
    except Exception as first:
        try:
            from rapidocr_onnxruntime import RapidOCR as RapidOCRLegacy

            _ocr_engine = RapidOCRLegacy()
            _ocr_error = None
            return
        except Exception as second:
            _ocr_engine = None
            _ocr_error = f"{first}; {second}"
            raise RuntimeError(_ocr_error) from second


def _odd(value: int) -> int:
    value = max(1, int(value))
    return value if value % 2 == 1 else value + 1


def pixelate(bgr: np.ndarray, block: int) -> np.ndarray:
    block = max(2, int(block))
    h, w = bgr.shape[:2]
    small_w = max(1, w // block)
    small_h = max(1, h // block)
    small = cv2.resize(bgr, (small_w, small_h), interpolation=cv2.INTER_LINEAR)
    return cv2.resize(small, (w, h), interpolation=cv2.INTER_NEAREST)


def _hide_roi(
    bgr: np.ndarray,
    hide: np.ndarray,
    font_h: int,
    blur_type: str,
    radius: int,
    mosaic_size: int,
    exact: bool = False,
) -> np.ndarray:
    if not np.any(hide):
        return bgr
    font_h = max(4, int(font_h))
    grow = max(2, int(round(font_h * (0.14 if font_h < 36 else 0.22))))
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (_odd(grow), _odd(grow)))
    hide = cv2.dilate(hide, k, iterations=1)

    if blur_type == "auto":
        cfg = _hide_cfg()
        texture_from = int(cfg.get("texture_from") or 52)
        if font_h < 28:
            return cv2.inpaint(bgr, hide, 2, cv2.INPAINT_TELEA)
        if font_h < texture_from:
            return cv2.inpaint(bgr, hide, 3, cv2.INPAINT_TELEA)
        return _texture_inpaint(bgr, hide, font_h)

    if blur_type == "inpaint":
        r = 3 if exact else (2 if font_h < 28 else 3)
        return cv2.inpaint(bgr, hide, r, cv2.INPAINT_TELEA)

    if blur_type == "texture":
        return _texture_inpaint(bgr, hide, font_h)

    if blur_type == "mosaic":
        if exact:
            block = max(2, mosaic_size)
        else:
            block = max(3, int(round(font_h * 0.42)), mosaic_size if font_h >= 40 else min(mosaic_size, 8))
        processed = pixelate(bgr, block)
    elif blur_type == "box":
        if exact:
            ksz = _odd(max(3, radius))
        else:
            ksz = _odd(max(3, int(round(font_h * 0.85)), radius if font_h >= 36 else min(radius, 11)))
        processed = cv2.blur(bgr, (ksz, ksz))
    else:
        if exact:
            ksz = _odd(max(3, radius))
        else:
            ksz = _odd(max(5, int(round(font_h * 0.9)), radius if font_h >= 36 else min(radius, 13)))
        processed = cv2.GaussianBlur(bgr, (ksz, ksz), 0)
    weight = (hide.astype(np.float32) / 255.0)[:, :, None]
    blended = bgr.astype(np.float32) * (1.0 - weight) + processed.astype(np.float32) * weight
    return np.clip(blended, 0, 255).astype(np.uint8)


def _texture_inpaint(bgr: np.ndarray, hide: np.ndarray, font_h: int) -> np.ndarray:
    """Large type: fill from nearby fabric instead of a grey TELEA blob."""
    cfg = _hide_cfg()
    h, w = bgr.shape[:2]
    scale = float(cfg.get("texture_scale") or 0.55)
    if font_h > 90:
        scale = min(scale, 0.42)
    sw, sh = max(12, int(w * scale)), max(12, int(h * scale))
    small = cv2.resize(bgr, (sw, sh), interpolation=cv2.INTER_AREA)
    hide_s = cv2.resize(hide, (sw, sh), interpolation=cv2.INTER_NEAREST)
    algo = cv2.INPAINT_NS if cfg.get("inpaint") == "ns" else cv2.INPAINT_TELEA
    filled_s = cv2.inpaint(small, hide_s, 3, algo) if np.any(hide_s) else small
    filled = cv2.resize(filled_s, (w, h), interpolation=cv2.INTER_LINEAR)
    shift = max(8, font_h // 3)
    shifted = np.roll(bgr, shift, axis=1)
    low_src = cv2.GaussianBlur(shifted, (7, 7), 0)
    grain = cv2.subtract(shifted, low_src)
    low_fill = cv2.GaussianBlur(filled, (7, 7), 0)
    textured = cv2.add(low_fill, grain)
    out = bgr.copy()
    sel = hide > 0
    out[sel] = textured[sel]
    feather = cv2.GaussianBlur(hide, (5, 5), 0).astype(np.float32) / 255.0
    f = feather[:, :, None]
    mixed = bgr.astype(np.float32) * (1.0 - f) + out.astype(np.float32) * f
    return np.clip(mixed, 0, 255).astype(np.uint8)


def apply_restore(current: Image.Image, original: Image.Image, mask: np.ndarray) -> Image.Image:
    cur = current.convert("RGBA")
    orig = original.convert("RGBA")
    if orig.size != cur.size:
        orig = orig.resize(cur.size, Image.Resampling.BILINEAR)
    cur_a = np.array(cur)
    orig_a = np.array(orig)
    if mask.shape[:2] != cur_a.shape[:2]:
        mask = cv2.resize(mask, (cur_a.shape[1], cur_a.shape[0]), interpolation=cv2.INTER_LINEAR)
    weight = (np.clip(mask.astype(np.float32) / 255.0, 0, 1))[:, :, None]
    mixed = cur_a.astype(np.float32) * (1.0 - weight) + orig_a.astype(np.float32) * weight
    return Image.fromarray(np.clip(mixed, 0, 255).astype(np.uint8), mode="RGBA")


def apply_mask_blur(
    image: Image.Image,
    mask: np.ndarray,
    blur_type: str,
    radius: int,
    mosaic_size: int,
    restore_src: Image.Image | None = None,
    exact: bool = False,
) -> Image.Image:
    _apply_cv_threads()
    if blur_type == "restore" and restore_src is not None:
        return apply_restore(image, restore_src, mask)
    src = image.convert("RGBA")
    bgr = cv2.cvtColor(np.array(src), cv2.COLOR_RGBA2BGR)
    if mask.shape[:2] != bgr.shape[:2]:
        mask = cv2.resize(mask, (bgr.shape[1], bgr.shape[0]), interpolation=cv2.INTER_LINEAR)
    binary = (mask > 24).astype(np.uint8) * 255
    if not np.any(binary):
        return src
    nlab, labels, stats, _ = cv2.connectedComponentsWithStats(binary, connectivity=8)
    out = bgr
    img_h, img_w = out.shape[:2]
    for i in range(1, nlab):
        area = int(stats[i, cv2.CC_STAT_AREA])
        if area < 8:
            continue
        x, y, bw, bh = (int(stats[i, c]) for c in (
            cv2.CC_STAT_LEFT,
            cv2.CC_STAT_TOP,
            cv2.CC_STAT_WIDTH,
            cv2.CC_STAT_HEIGHT,
        ))
        pad = max(10, bh)
        x0, y0 = max(0, x - pad), max(0, y - pad)
        x1, y1 = min(img_w, x + bw + pad), min(img_h, y + bh + pad)
        roi = out[y0:y1, x0:x1]
        hide = ((labels[y0:y1, x0:x1] == i).astype(np.uint8) * 255)
        out[y0:y1, x0:x1] = _hide_roi(roi, hide, bh, blur_type, radius, mosaic_size, exact)
    rgba = cv2.cvtColor(out, cv2.COLOR_BGR2BGRA)
    rgba[:, :, 3] = np.array(src.split()[-1])
    return Image.fromarray(cv2.cvtColor(rgba, cv2.COLOR_BGRA2RGBA))


def _mask_from_png(mask_img: Image.Image, size: tuple[int, int]) -> np.ndarray:
    rgba = mask_img.convert("RGBA").resize(size, Image.Resampling.BILINEAR)
    arr = np.array(rgba)
    lum = arr[:, :, 0].astype(np.float32)
    alpha = arr[:, :, 3].astype(np.float32)
    return np.clip(lum * alpha / 255.0, 0, 255).astype(np.uint8)


def _pad_quad(quad: np.ndarray, padding: int, width: int, height: int) -> np.ndarray:
    pts = quad.reshape(-1, 2).astype(np.float32)
    if pts.shape[0] < 3:
        return pts.astype(np.int32)
    center = pts.mean(axis=0)
    vecs = pts - center
    norms = np.linalg.norm(vecs, axis=1, keepdims=True)
    norms = np.maximum(norms, 1.0)
    out = pts + vecs / norms * float(padding)
    out[:, 0] = np.clip(out[:, 0], 0, width - 1)
    out[:, 1] = np.clip(out[:, 1], 0, height - 1)
    return np.round(out).astype(np.int32)


def _box_size(quad: np.ndarray) -> tuple[float, float, float]:
    xs, ys = quad[:, 0], quad[:, 1]
    bw = float(xs.max() - xs.min() + 1)
    bh = float(ys.max() - ys.min() + 1)
    return bw, bh, bw * bh


def _keep_text_box(quad: np.ndarray, width: int, height: int) -> bool:
    area = abs(float(cv2.contourArea(quad)))
    img_area = float(max(1, width * height))
    if area < 8 or area > img_area * 0.08:
        return False
    bw, bh, _ = _box_size(quad)
    if bw < 3 or bh < 3:
        return False
    # Only drop obvious non-text: full keyboard / huge panels.
    if bw > width * 0.48:
        return False
    if bh > height * 0.22:
        return False
    if bw > width * 0.40 and bh > height * 0.12:
        return False
    return True


def _repeating_vertical_bars(gray: np.ndarray, local: np.ndarray) -> bool:
    """Piano keys, grills, and similar stripes are often mistaken for text."""
    h, w = gray.shape[:2]
    if w < 28 or h < 10:
        return False
    edges = cv2.Sobel(gray, cv2.CV_32F, 1, 0, ksize=3)
    mag = np.abs(edges)
    mag[local == 0] = 0
    col = mag.mean(axis=0)
    if float(col.max()) < 8:
        return False
    col = cv2.GaussianBlur(col.reshape(1, -1), (9, 1), 0).ravel()
    thr = float(col.mean() + 0.55 * col.std())
    peaks: list[int] = []
    for i in range(2, len(col) - 2):
        if col[i] >= thr and col[i] >= col[i - 1] and col[i] >= col[i + 1]:
            if not peaks or i - peaks[-1] >= 3:
                peaks.append(i)
    if len(peaks) < 7:
        return False
    gaps = np.diff(peaks)
    if gaps.size == 0:
        return False
    med = float(np.median(gaps))
    if med < 3:
        return False
    regular = float(np.mean(np.abs(gaps - med) <= max(2.0, 0.35 * med)))
    return regular >= 0.6


def _false_structure(
    gray: np.ndarray,
    ink: np.ndarray,
    local: np.ndarray,
    img_w: int,
    img_h: int,
    box_w: float,
    box_h: float,
) -> bool:
    # Keyboard-length repeating bars only. Do not drop real logos or gold type.
    if box_w < img_w * 0.22:
        return False
    return _repeating_vertical_bars(gray, local)


def _quad_mask(quad: np.ndarray, height: int, width: int) -> np.ndarray:
    poly = np.zeros((height, width), dtype=np.uint8)
    cv2.fillPoly(poly, [quad], 255)
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    eroded = cv2.erode(poly, k, iterations=1)
    return eroded if np.count_nonzero(eroded) >= 8 else poly


def _ink_mask_in_quad(rgb: np.ndarray, quad: np.ndarray) -> np.ndarray:
    """Prefer letter pixels; if that fails, still hide the detection box."""
    height, width = rgb.shape[:2]
    fallback = _quad_mask(quad, height, width)
    poly = np.zeros((height, width), dtype=np.uint8)
    cv2.fillPoly(poly, [quad], 255)
    x, y, bw, bh = cv2.boundingRect(quad)
    x0, y0 = max(0, x - 2), max(0, y - 2)
    x1, y1 = min(width, x + bw + 2), min(height, y + bh + 2)
    roi = rgb[y0:y1, x0:x1]
    local = poly[y0:y1, x0:x1]
    inside = local > 0
    if roi.size == 0 or int(inside.sum()) < 8:
        return fallback

    gray = cv2.cvtColor(roi, cv2.COLOR_RGB2GRAY)
    gray = cv2.GaussianBlur(gray, (3, 3), 0)
    ring = cv2.subtract(local, cv2.erode(local, np.ones((3, 3), np.uint8), iterations=2))
    if int((ring > 0).sum()) > 8:
        bg = float(np.mean(gray[ring > 0]))
    else:
        bg = float(np.median(gray[inside]))

    _, otsu = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    otsu = cv2.bitwise_and(otsu, local)
    white = otsu > 0
    black = (local > 0) & (otsu == 0)
    mean_white = float(np.mean(gray[white])) if np.any(white) else 255.0
    mean_black = float(np.mean(gray[black])) if np.any(black) else 0.0
    if abs(mean_white - bg) >= abs(mean_black - bg):
        ink = otsu
    else:
        ink = cv2.bitwise_and(cv2.bitwise_not(otsu), local)

    coverage = float(np.count_nonzero(ink)) / float(max(1, np.count_nonzero(local)))
    if coverage > 0.62 or coverage < 0.012:
        bg_img = np.full(gray.shape, int(np.clip(round(bg), 0, 255)), dtype=np.uint8)
        diff = cv2.absdiff(gray, bg_img)
        samples = diff[inside]
        thr = max(14, int(np.percentile(samples, 70)))
        ink = np.where((diff > thr) & inside, 255, 0).astype(np.uint8)
        coverage = float(np.count_nonzero(ink)) / float(max(1, np.count_nonzero(local)))

    if _false_structure(gray, ink, local, width, height, float(bw), float(bh)):
        return np.zeros((height, width), dtype=np.uint8)

    if coverage < 0.012 or coverage > 0.72:
        return fallback

    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    ink = cv2.morphologyEx(ink, cv2.MORPH_CLOSE, kernel, iterations=1)
    ink = cv2.bitwise_and(ink, local)
    if np.count_nonzero(ink) < 8:
        return fallback

    full = np.zeros((height, width), dtype=np.uint8)
    full[y0:y1, x0:x1] = ink
    return full


def _parse_ocr_result(result: Any) -> list[tuple[np.ndarray, float]]:
    boxes: list[tuple[np.ndarray, float]] = []
    if result is None:
        return boxes

    if hasattr(result, "boxes"):
        raw_boxes = getattr(result, "boxes", None)
        scores = getattr(result, "scores", None)
        if raw_boxes is None:
            return boxes
        for i, box in enumerate(raw_boxes):
            score = 1.0
            if scores is not None and i < len(scores) and scores[i] is not None:
                score = float(scores[i])
            boxes.append((np.array(box, dtype=np.float32), score))
        return boxes

    payload = result
    if isinstance(result, tuple):
        payload = result[0]

    if not payload:
        return boxes

    for item in payload:
        if item is None:
            continue
        if isinstance(item, dict):
            box = np.array(item.get("box") or item.get("boxes"), dtype=np.float32)
            score = float(item.get("score", 1.0))
            boxes.append((box, score))
            continue
        if isinstance(item, (list, tuple)):
            box = np.array(item[0], dtype=np.float32)
            score = 1.0
            if len(item) >= 3:
                try:
                    score = float(item[2])
                except (TypeError, ValueError):
                    score = 1.0
            elif len(item) == 2 and not isinstance(item[1], str):
                try:
                    score = float(item[1])
                except (TypeError, ValueError):
                    score = 1.0
            boxes.append((box, score))
    return boxes


def _clahe_rgb(rgb: np.ndarray) -> np.ndarray:
    lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB)
    light, a, b = cv2.split(lab)
    light = cv2.createCLAHE(clipLimit=3.0, tileGridSize=(8, 8)).apply(light)
    return cv2.cvtColor(cv2.merge([light, a, b]), cv2.COLOR_LAB2RGB)


def _box_iou(a: np.ndarray, b: np.ndarray) -> float:
    ax = [a[:, 0].min(), a[:, 1].min(), a[:, 0].max(), a[:, 1].max()]
    bx = [b[:, 0].min(), b[:, 1].min(), b[:, 0].max(), b[:, 1].max()]
    ix0, iy0 = max(ax[0], bx[0]), max(ax[1], bx[1])
    ix1, iy1 = min(ax[2], bx[2]), min(ax[3], bx[3])
    inter = max(0, ix1 - ix0) * max(0, iy1 - iy0)
    area_a = max(1, (ax[2] - ax[0]) * (ax[3] - ax[1]))
    area_b = max(1, (bx[2] - bx[0]) * (bx[3] - bx[1]))
    return inter / float(area_a + area_b - inter)


def _add_boxes(
    found: list[tuple[np.ndarray, float]],
    boxes: list[tuple[np.ndarray, float]],
    score_gate: float,
) -> None:
    for box, score in boxes:
        quad = np.array(box, dtype=np.float32).reshape(-1, 2)
        if quad.shape[0] < 3 or score < score_gate:
            continue
        if any(_box_iou(quad, existing) > 0.55 for existing, _s in found):
            continue
        found.append((quad, score))


def _collect_boxes(rgb: np.ndarray, box_thresh: float) -> list[tuple[np.ndarray, float]]:
    box_thresh = float(np.clip(box_thresh, 0.18, 0.55))
    try:
        result = _ocr_engine(
            rgb,
            use_det=True,
            use_cls=False,
            use_rec=False,
            box_thresh=box_thresh,
            unclip_ratio=1.25,
        )
    except TypeError:
        result = _ocr_engine(rgb)
    return _parse_ocr_result(result)


def _collect_small_text(
    rgb: np.ndarray, box_thresh: float, extra_scale: float
) -> list[tuple[np.ndarray, float]]:
    h, w = rgb.shape[:2]
    scale = extra_scale if max(h, w) < 2200 else min(extra_scale, 1.4)
    big = cv2.resize(rgb, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_CUBIC)
    raw = _collect_boxes(big, min(box_thresh, 0.24))
    scaled: list[tuple[np.ndarray, float]] = []
    for box, score in raw:
        quad = np.array(box, dtype=np.float32).reshape(-1, 2) / scale
        scaled.append((quad, score))
    return scaled


def _fit_ocr_rgb(rgb: np.ndarray, max_side: int) -> tuple[np.ndarray, float]:
    if not max_side:
        return rgb, 1.0
    h, w = rgb.shape[:2]
    longest = max(h, w)
    if longest <= max_side:
        return rgb, 1.0
    scale = max_side / float(longest)
    small = cv2.resize(
        rgb,
        (max(1, int(w * scale)), max(1, int(h * scale))),
        interpolation=cv2.INTER_AREA,
    )
    return small, scale


def _scale_boxes(
    boxes: list[tuple[np.ndarray, float]], inv: float
) -> list[tuple[np.ndarray, float]]:
    if inv == 1.0:
        return boxes
    out: list[tuple[np.ndarray, float]] = []
    for box, score in boxes:
        quad = np.array(box, dtype=np.float32).reshape(-1, 2) * inv
        out.append((quad, score))
    return out


def detect_text(image: Image.Image, threshold: float | None = None, padding: int | None = None) -> dict:
    init_ocr()
    settings = load_settings()
    cfg = _hide_cfg()
    threshold = settings["text_threshold"] if threshold is None else threshold
    padding = settings["box_padding"] if padding is None else padding
    # Recall first: a high saved threshold must not hide real labels.
    det_thresh = min(0.30, float(threshold)) if float(threshold) < 0.45 else 0.28
    score_gate = 0.18

    rgb = np.array(image.convert("RGB"))
    height, width = rgb.shape[:2]
    work, ocr_scale = _fit_ocr_rgb(rgb, int(cfg.get("ocr_max_side") or 0))
    inv = 1.0 / ocr_scale if ocr_scale else 1.0
    extra = float(cfg.get("small_text_scale") or 1.8)

    found: list[tuple[np.ndarray, float]] = []
    _add_boxes(found, _scale_boxes(_collect_boxes(work, det_thresh), inv), score_gate)
    _add_boxes(found, _scale_boxes(_collect_small_text(work, det_thresh, extra), inv), score_gate)
    if cfg.get("use_clahe", True):
        _add_boxes(found, _scale_boxes(_collect_boxes(_clahe_rgb(work), det_thresh), inv), score_gate)
    if cfg.get("use_invert"):
        _add_boxes(found, _scale_boxes(_collect_boxes(255 - work, det_thresh), inv), score_gate)

    detections = []
    mask = np.zeros((height, width), dtype=np.uint8)
    pad = max(0, int(padding))
    stroke_k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))

    for box, score in found:
        quad = _pad_quad(box, pad, width, height)
        if quad.shape[0] < 3 or not _keep_text_box(quad, width, height):
            continue
        try:
            region = _ink_mask_in_quad(rgb, quad)
        except Exception:
            region = _quad_mask(quad, height, width)
        if np.count_nonzero(region) < 6:
            region = _quad_mask(quad, height, width)
        region = cv2.dilate(region, stroke_k, iterations=1)
        mask = cv2.bitwise_or(mask, region)
        detections.append({"box": quad.tolist(), "score": round(float(score), 4)})

    rgba = np.zeros((height, width, 4), dtype=np.uint8)
    rgba[:, :, 0:3] = 255
    rgba[:, :, 3] = mask
    return {
        "width": width,
        "height": height,
        "detections": detections,
        "mask_png": Image.fromarray(rgba, mode="RGBA"),
    }


def apply_from_mask_file(
    image: Image.Image,
    mask_path: Path,
    blur_type: str,
    radius: int,
    mosaic_size: int,
    restore_src: Image.Image | None = None,
    exact: bool = False,
) -> Image.Image:
    mask_img = Image.open(mask_path)
    mask = _mask_from_png(mask_img, image.size)
    return apply_mask_blur(image, mask, blur_type, radius, mosaic_size, restore_src, exact)

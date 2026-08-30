from __future__ import annotations

from typing import Any

from PIL import Image, ImageDraw, ImageEnhance, ImageFont


def _font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    size = max(8, int(size))
    candidates = [
        "arial.ttf",
        "Arial.ttf",
        "C:/Windows/Fonts/arial.ttf",
        "C:/Windows/Fonts/segoeui.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ]
    for path in candidates:
        try:
            return ImageFont.truetype(path, size)
        except OSError:
            continue
    return ImageFont.load_default()


def _hex_color(value: str, opacity: float) -> tuple[int, int, int, int]:
    raw = value.lstrip("#")
    if len(raw) == 3:
        raw = "".join(ch * 2 for ch in raw)
    r = int(raw[0:2], 16)
    g = int(raw[2:4], 16)
    b = int(raw[4:6], 16)
    a = max(0, min(255, int(opacity * 255)))
    return r, g, b, a


def _text_image(text: str, font, fill: tuple[int, int, int, int], rotation: float) -> Image.Image:
    dummy = Image.new("RGBA", (8, 8), (0, 0, 0, 0))
    draw = ImageDraw.Draw(dummy)
    bbox = draw.textbbox((0, 0), text, font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    layer = Image.new("RGBA", (max(1, tw + 8), max(1, th + 8)), (0, 0, 0, 0))
    ImageDraw.Draw(layer).text((4 - bbox[0], 4 - bbox[1]), text, font=font, fill=fill)
    if rotation:
        layer = layer.rotate(rotation, expand=True, resample=Image.Resampling.BICUBIC)
    return layer


def apply_text_watermark(
    image: Image.Image,
    text: str,
    pattern: str,
    font_size: int,
    color: str,
    opacity: float,
    rotation: float,
    spacing: int,
) -> Image.Image:
    base = image.convert("RGBA")
    overlay = Image.new("RGBA", base.size, (0, 0, 0, 0))
    font = _font(font_size)
    fill = _hex_color(color, opacity)
    stamp = _text_image(text or "WATERMARK", font, fill, rotation if pattern != "diagonal" else 0)
    w, h = base.size
    sw, sh = stamp.size
    gap = max(8, int(spacing))

    def paste_at(x: int, y: int) -> None:
        overlay.alpha_composite(stamp, (int(x), int(y)))

    if pattern == "center":
        paste_at((w - sw) / 2, (h - sh) / 2)
    elif pattern == "corners":
        pad = gap
        paste_at(pad, pad)
        paste_at(w - sw - pad, pad)
        paste_at(pad, h - sh - pad)
        paste_at(w - sw - pad, h - sh - pad)
    elif pattern == "header":
        y = gap
        x = gap
        while x < w:
            paste_at(x, y)
            x += sw + gap
    elif pattern == "footer":
        y = h - sh - gap
        x = gap
        while x < w:
            paste_at(x, y)
            x += sw + gap
    elif pattern == "diagonal":
        rotated = _text_image(text or "WATERMARK", font, fill, rotation if rotation else -32)
        rw, rh = rotated.size
        step_x = rw + gap
        step_y = rh + gap
        row = 0
        y = -rh
        while y < h + rh:
            x = -rw + (row % 2) * (step_x // 2)
            while x < w + rw:
                overlay.alpha_composite(rotated, (int(x), int(y)))
                x += step_x
            y += step_y
            row += 1
    else:  # tiled
        y = gap
        while y < h:
            x = gap
            while x < w:
                paste_at(x, y)
                x += sw + gap
            y += sh + gap

    return Image.alpha_composite(base, overlay)


def apply_png_stamps(image: Image.Image, stamps: list[dict[str, Any]]) -> Image.Image:
    base = image.convert("RGBA")
    for stamp in stamps:
        path = stamp.get("path")
        if not path:
            continue
        mark = Image.open(path).convert("RGBA")
        scale = float(stamp.get("scale", 1.0))
        rotation = float(stamp.get("rotation", 0.0))
        opacity = float(stamp.get("opacity", 1.0))
        new_w = max(1, int(mark.width * scale))
        new_h = max(1, int(mark.height * scale))
        mark = mark.resize((new_w, new_h), Image.Resampling.LANCZOS)
        if rotation:
            mark = mark.rotate(-rotation, expand=True, resample=Image.Resampling.BICUBIC)
        if opacity < 1:
            alpha = mark.getchannel("A")
            alpha = ImageEnhance.Brightness(alpha).enhance(max(0.0, min(1.0, opacity)))
            mark.putalpha(alpha)
        x = int(stamp.get("x", 0) - mark.width / 2)
        y = int(stamp.get("y", 0) - mark.height / 2)
        base.alpha_composite(mark, (x, y))
    return base

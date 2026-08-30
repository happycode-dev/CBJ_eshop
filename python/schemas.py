from __future__ import annotations

from pydantic import BaseModel, Field


class ImportBody(BaseModel):
    paths: list[str]


class SettingsBody(BaseModel):
    text_threshold: float | None = None
    box_padding: int | None = None
    blur_type: str | None = None
    blur_radius: int | None = None
    mosaic_size: int | None = None
    bg_model: str | None = None
    jpeg_quality: int | None = None
    theme: str | None = None


class DetectBody(BaseModel):
    image_id: str
    threshold: float | None = None
    padding: int | None = None
    source: str = "working"
    blur_type: str = "inpaint"
    radius: int = 18
    mosaic_size: int = 16
    base_path: str | None = None


class CommitBody(BaseModel):
    image_id: str
    preview_path: str


class MattingBody(BaseModel):
    image_id: str
    model: str | None = None


class CompositeBody(BaseModel):
    image_id: str
    background_id: str
    fit: str = "contain"
    offset_x: float = 0.0
    offset_y: float = 0.0
    scale: float = 1.0
    rotation: float = 0.0
    flip_h: bool = False
    flip_v: bool = False
    apply_to_all: bool = False


class Stamp(BaseModel):
    path: str
    x: float
    y: float
    scale: float = 1.0
    rotation: float = 0.0
    opacity: float = 1.0


class WatermarkBody(BaseModel):
    image_id: str
    apply_to_all: bool = False
    text: str = ""
    pattern: str = "diagonal"
    font_size: int = 36
    color: str = "#ffffff"
    opacity: float = 0.35
    rotation: float = -32
    spacing: int = 80
    stamps: list[Stamp] = Field(default_factory=list)


class ExportBody(BaseModel):
    image_id: str | None = None
    image_ids: list[str] | None = None
    dest: str
    jpeg_quality: int | None = None


class DownloadBody(BaseModel):
    which: str = "all"

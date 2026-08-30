from __future__ import annotations

import json
import shutil
import uuid
from pathlib import Path

from PIL import Image, ImageOps

from config import data_dir

IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}


class SessionStore:
    def __init__(self) -> None:
        self.root = data_dir() / "session"
        self.images_meta = self.root / "images.json"
        self.originals = self.root / "originals"
        self.working = self.root / "working"
        self.thumbs = self.root / "thumbs"
        self.cutouts = self.root / "cutouts"
        self.masks = self.root / "masks"
        self.previews = self.root / "previews"
        self.backgrounds_dir = data_dir() / "backgrounds"
        self.stamps_dir = data_dir() / "stamps"
        for folder in (
            self.originals,
            self.working,
            self.thumbs,
            self.cutouts,
            self.masks,
            self.previews,
            self.backgrounds_dir,
            self.stamps_dir,
        ):
            folder.mkdir(parents=True, exist_ok=True)
        if not self.images_meta.exists():
            self.images_meta.write_text("[]", encoding="utf-8")
        if not (self.backgrounds_dir / "library.json").exists():
            (self.backgrounds_dir / "library.json").write_text("[]", encoding="utf-8")
        if not (self.stamps_dir / "library.json").exists():
            (self.stamps_dir / "library.json").write_text("[]", encoding="utf-8")

    def _read_json(self, path: Path) -> list:
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            return []

    def _write_json(self, path: Path, data: list) -> None:
        path.write_text(json.dumps(data, indent=2), encoding="utf-8")

    def _empty_dir(self, folder: Path) -> None:
        if folder.exists():
            shutil.rmtree(folder, ignore_errors=True)
        folder.mkdir(parents=True, exist_ok=True)

    def fresh_start(self) -> None:
        """Wipe the current photos and edits. Keep background and logo libraries."""
        for folder in (
            self.originals,
            self.working,
            self.thumbs,
            self.cutouts,
            self.masks,
            self.previews,
        ):
            self._empty_dir(folder)
        self.save_images([])
        if not (self.backgrounds_dir / "library.json").exists():
            self.backgrounds_dir.mkdir(parents=True, exist_ok=True)
            (self.backgrounds_dir / "library.json").write_text("[]", encoding="utf-8")
        if not (self.stamps_dir / "library.json").exists():
            self.stamps_dir.mkdir(parents=True, exist_ok=True)
            (self.stamps_dir / "library.json").write_text("[]", encoding="utf-8")

    def list_images(self) -> list[dict]:
        return self._read_json(self.images_meta)

    def get_image(self, image_id: str) -> dict:
        for item in self.list_images():
            if item["id"] == image_id:
                return item
        raise KeyError(image_id)

    def save_images(self, items: list[dict]) -> None:
        self._write_json(self.images_meta, items)

    def update_image(self, image_id: str, **fields) -> dict:
        items = self.list_images()
        for item in items:
            if item["id"] == image_id:
                item.update(fields)
                self.save_images(items)
                return item
        raise KeyError(image_id)

    def _open_rgb(self, path: Path) -> Image.Image:
        img = Image.open(path)
        img = ImageOps.exif_transpose(img)
        if img.mode in ("RGBA", "LA"):
            return img.convert("RGBA")
        return img.convert("RGB")

    def _thumb(self, img: Image.Image, dest: Path) -> None:
        clone = img.convert("RGB")
        clone.thumbnail((240, 240))
        clone.save(dest, "JPEG", quality=80)

    def import_paths(self, paths: list[str]) -> list[dict]:
        items = self.list_images()
        added: list[dict] = []
        for raw in paths:
            src = Path(raw)
            if not src.exists() or src.suffix.lower() not in IMAGE_EXTS:
                continue
            image_id = uuid.uuid4().hex[:12]
            ext = src.suffix.lower()
            if ext == ".jpeg":
                ext = ".jpg"
            original = self.originals / f"{image_id}{ext}"
            working = self.working / f"{image_id}.png"
            thumb = self.thumbs / f"{image_id}.jpg"
            shutil.copy2(src, original)
            img = self._open_rgb(original)
            img.save(working, "PNG")
            self._thumb(img, thumb)
            record = {
                "id": image_id,
                "name": src.name,
                "original": str(original),
                "working": str(working),
                "thumb": str(thumb),
                "width": img.width,
                "height": img.height,
                "edited": False,
            }
            items.append(record)
            added.append(record)
        self.save_images(items)
        return added

    def reset_image(self, image_id: str) -> dict:
        item = self.get_image(image_id)
        img = self._open_rgb(Path(item["original"]))
        img.save(item["working"], "PNG")
        self._thumb(img, Path(item["thumb"]))
        cutout = self.cutouts / f"{image_id}.png"
        if cutout.exists():
            cutout.unlink()
        return self.update_image(
            image_id, edited=False, width=img.width, height=img.height
        )

    def mark_edited(self, image_id: str, working: Image.Image | None = None) -> dict:
        item = self.get_image(image_id)
        if working is not None:
            dest = Path(item["working"])
            working.save(dest, "PNG")
            self._thumb(working, Path(item["thumb"]))
            return self.update_image(
                image_id,
                edited=True,
                width=working.width,
                height=working.height,
            )
        img = Image.open(item["working"])
        self._thumb(img, Path(item["thumb"]))
        return self.update_image(image_id, edited=True)

    def working_image(self, image_id: str) -> Image.Image:
        item = self.get_image(image_id)
        return Image.open(item["working"])

    def save_mask(self, image_id: str, data: bytes) -> Path:
        path = self.masks / f"{image_id}.png"
        path.write_bytes(data)
        return path

    def save_preview(self, image_id: str, image: Image.Image) -> Path:
        path = self.previews / f"{image_id}_{uuid.uuid4().hex[:8]}.png"
        image.save(path, "PNG")
        return path

    def import_library(self, kind: str, paths: list[str]) -> list[dict]:
        folder = self.backgrounds_dir if kind == "backgrounds" else self.stamps_dir
        meta_path = folder / "library.json"
        items = self._read_json(meta_path)
        added: list[dict] = []
        allowed = IMAGE_EXTS if kind == "backgrounds" else {".png"}
        for raw in paths:
            src = Path(raw)
            if not src.exists() or src.suffix.lower() not in allowed:
                continue
            file_id = uuid.uuid4().hex[:12]
            dest = folder / f"{file_id}{src.suffix.lower()}"
            shutil.copy2(src, dest)
            record = {
                "id": file_id,
                "name": src.name,
                "path": str(dest),
            }
            items.append(record)
            added.append(record)
        self._write_json(meta_path, items)
        return added

    def list_library(self, kind: str) -> list[dict]:
        folder = self.backgrounds_dir if kind == "backgrounds" else self.stamps_dir
        return self._read_json(folder / "library.json")

    def remove_image(self, image_id: str) -> None:
        items = [i for i in self.list_images() if i["id"] != image_id]
        try:
            item = self.get_image(image_id)
        except KeyError:
            self.save_images(items)
            return
        for key in ("original", "working", "thumb"):
            path = Path(item[key])
            if path.exists():
                path.unlink()
        cutout = self.cutouts / f"{image_id}.png"
        if cutout.exists():
            cutout.unlink()
        self.save_images(items)

    def export_image(self, image_id: str, dest: Path, jpeg_quality: int) -> Path:
        item = self.get_image(image_id)
        img = Image.open(item["working"])
        dest.parent.mkdir(parents=True, exist_ok=True)
        suffix = dest.suffix.lower()
        if suffix in {".jpg", ".jpeg"}:
            img.convert("RGB").save(dest, "JPEG", quality=jpeg_quality)
        else:
            if suffix != ".png":
                dest = dest.with_suffix(".png")
            img.save(dest, "PNG")
        return dest

    def export_selected(self, image_ids: list[str], folder: Path, jpeg_quality: int) -> list[str]:
        folder.mkdir(parents=True, exist_ok=True)
        written: list[str] = []
        for image_id in image_ids:
            item = self.get_image(image_id)
            dest = folder / (Path(item["name"]).stem + ".jpg")
            n = 1
            while dest.exists():
                dest = folder / f"{Path(item['name']).stem}_{n}.jpg"
                n += 1
            self.export_image(item["id"], dest, jpeg_quality)
            written.append(str(dest))
        return written

    def export_all(self, folder: Path, jpeg_quality: int) -> list[str]:
        folder.mkdir(parents=True, exist_ok=True)
        written: list[str] = []
        for item in self.list_images():
            name = Path(item["name"]).stem + ".jpg"
            dest = folder / name
            n = 1
            while dest.exists():
                dest = folder / f"{Path(item['name']).stem}_{n}.jpg"
                n += 1
            self.export_image(item["id"], dest, jpeg_quality)
            written.append(str(dest))
        return written


store = SessionStore()

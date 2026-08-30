import { useState } from "react";
import { api, fileUrl } from "../lib/api";
import { loadImage } from "../lib/canvas";
import type { LibraryItem, StampOverlay, WatermarkPattern } from "../types";
import type { BusyApi } from "./useBusy";
import type { EditorApi } from "./useEditor";

export function useWatermark(editor: EditorApi, busy: BusyApi) {
  const [wmText, setWmText] = useState("SAMPLE");
  const [pattern, setPattern] = useState<WatermarkPattern>("diagonal");
  const [fontSize, setFontSize] = useState(36);
  const [color, setColor] = useState("#ffffff");
  const [opacity, setOpacity] = useState(0.28);
  const [rotation, setRotation] = useState(-32);
  const [spacing, setSpacing] = useState(90);
  const [selectedStampId, setSelectedStampId] = useState<string | null>(null);
  const [overlays, setOverlays] = useState<Record<string, StampOverlay[]>>({});
  const [activeOverlayId, setActiveOverlayId] = useState<string | null>(null);

  const selected = editor.selected;
  const selectedOverlays = selected ? overlays[selected.id] || [] : [];
  const selectedOverlay =
    selectedOverlays.find((s) => s.id === activeOverlayId) ||
    selectedOverlays[selectedOverlays.length - 1] ||
    null;

  const reset = () => {
    setOverlays({});
    setActiveOverlayId(null);
  };

  const placePng = async (item?: LibraryItem, at?: { x: number; y: number }) => {
    if (!selected) return;
    const lib = item || editor.stampsLib.find((s) => s.id === selectedStampId);
    if (!lib) {
      busy.setError("Pick a logo first.");
      return;
    }
    const img = await loadImage(fileUrl(lib.path, lib.id));
    const overlay: StampOverlay = {
      id: `${lib.id}-${Date.now().toString(36)}`,
      path: lib.path,
      name: lib.name,
      x: at?.x ?? selected.width / 2,
      y: at?.y ?? selected.height / 2,
      scale: Math.min(0.45, (selected.width * 0.28) / img.width),
      rotation: 0,
      opacity: 0.85,
      naturalWidth: img.width,
      naturalHeight: img.height,
    };
    setOverlays((prev) => ({
      ...prev,
      [selected.id]: [...(prev[selected.id] || []), overlay],
    }));
    setActiveOverlayId(overlay.id);
  };

  const apply = (all: boolean) => {
    if (!selected) return;
    const stamps = overlays[selected.id] || [];
    if (!wmText.trim() && stamps.length === 0) {
      busy.setError("Add text, a logo, or both.");
      return;
    }
    void busy.run("Applying watermark…", async () => {
      const res = await api.applyWatermark({
        image_id: selected.id,
        apply_to_all: all,
        text: wmText.trim(),
        pattern,
        font_size: fontSize,
        color,
        opacity,
        rotation,
        spacing,
        stamps: stamps.map((s) => ({
          path: s.path,
          x: s.x,
          y: s.y,
          scale: s.scale,
          rotation: s.rotation,
          opacity: s.opacity,
        })),
      });
      editor.replaceImages(res.images);
      if (!all) {
        setOverlays((prev) => ({ ...prev, [selected.id]: [] }));
      }
      busy.setMessage(all ? "Watermark applied to all photos." : "Watermark applied.");
      editor.finishApply(all ? res.images.map((img) => img.id) : [selected.id]);
    });
  };

  return {
    wmText,
    setWmText,
    pattern,
    setPattern,
    fontSize,
    setFontSize,
    color,
    setColor,
    opacity,
    setOpacity,
    rotation,
    setRotation,
    spacing,
    setSpacing,
    selectedStampId,
    setSelectedStampId,
    overlays,
    setOverlays,
    selectedOverlays,
    selectedOverlay,
    setActiveOverlayId,
    reset,
    resetForContinue: reset,
    placePng,
    apply,
  };
}

export type WatermarkApi = ReturnType<typeof useWatermark>;

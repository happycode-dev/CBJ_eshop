import { useState } from "react";
import { api } from "../lib/api";
import { DEFAULT_BG_PLACE } from "../lib/defaults";
import type { AppSettings, BgPlace, BgView, BrushType, CutTool, FitMode } from "../types";
import type { BusyApi } from "./useBusy";
import type { EditorApi } from "./useEditor";

export function useBackground(editor: EditorApi, settings: AppSettings, busy: BusyApi) {
  const [bgId, setBgId] = useState<string | null>(null);
  const [fit, setFit] = useState<FitMode>("contain");
  const [placeByImage, setPlaceByImage] = useState<Record<string, BgPlace>>({});
  const [cutouts, setCutouts] = useState<Record<string, string>>({});
  const [bgView, setBgView] = useState<BgView>("original");
  const [cutTool, setCutTool] = useState<CutTool>("move");
  const [brushType, setBrushType] = useState<BrushType>("round-soft");
  const [cutBrushSize, setCutBrushSize] = useState(96);
  const [hardness, setHardness] = useState(70);

  const selected = editor.selected;
  const bgPlace = selected ? placeByImage[selected.id] || DEFAULT_BG_PLACE : DEFAULT_BG_PLACE;
  const hasCutout = Boolean(selected && cutouts[selected.id]);

  const patchBgPlace = (patch: Partial<BgPlace>) => {
    if (!selected) return;
    setPlaceByImage((prev) => ({
      ...prev,
      [selected.id]: { ...(prev[selected.id] || DEFAULT_BG_PLACE), ...patch },
    }));
  };

  const reset = () => {
    setBgId(null);
    setFit("contain");
    setPlaceByImage({});
    setCutouts({});
    setBgView("original");
    setCutTool("move");
  };

  const commitCutoutStroke = async (mask: Blob, kind: "erase" | "restore") => {
    if (!selected) return;
    try {
      const res = await api.refineCutout({ imageId: selected.id, kind, mask });
      setCutouts((prev) => ({ ...prev, [selected.id]: res.cutout }));
      editor.bump(selected.id);
    } catch (err) {
      busy.setError(err instanceof Error ? err.message : String(err));
      throw err;
    }
  };

  const removeBackground = () => {
    if (!selected) return;
    void busy.run("Removing background…", async () => {
      const res = await api.matting(selected.id, settings.bg_model);
      setCutouts((prev) => ({ ...prev, [selected.id]: res.cutout }));
      setBgView("cutout");
      busy.setMessage("Old background hidden. Paint over leftover bits, then pick a scene.");
    });
  };

  const commitBackground = async (imageId: string) => {
    if (!bgId) throw new Error("Pick a background first.");
    if (!cutouts[imageId]) throw new Error("Remove the background on this photo first.");
    const place = placeByImage[imageId] || DEFAULT_BG_PLACE;
    const res = await api.composite({
      image_id: imageId,
      background_id: bgId,
      fit,
      offset_x: place.offsetX,
      offset_y: place.offsetY,
      scale: place.scale,
      rotation: place.rotation,
      flip_h: place.flipH,
      flip_v: place.flipV,
      apply_to_all: false,
    });
    return res.images[0] || null;
  };

  const apply = () => {
    if (!selected) return;
    if (!bgId) {
      busy.setError("Pick a background first.");
      return;
    }
    if (!cutouts[selected.id]) {
      busy.setError("Remove the background on this photo first.");
      return;
    }
    const imageId = selected.id;
    void busy.run("Saving…", async () => {
      const item = await commitBackground(imageId);
      if (item) editor.replaceImages([item]);
      editor.finishApply([imageId]);
    });
  };

  const commitPending = async () => {
    if (!selected || !bgId) return null;
    const item = await commitBackground(selected.id);
    if (item) editor.replaceImages([item]);
    return editor.markApplied(selected.id);
  };

  const onResetPhoto = (imageId: string) => {
    setPlaceByImage((prev) => {
      const next = { ...prev };
      delete next[imageId];
      return next;
    });
    setCutouts((prev) => {
      const next = { ...prev };
      delete next[imageId];
      return next;
    });
    setBgView("original");
  };

  const setCutToolAndView = (next: CutTool) => {
    setCutTool(next);
    if (next === "erase" || next === "restore") setBgView("cutout");
    if (next === "move" && selected && cutouts[selected.id] && bgId) setBgView("scene");
  };

  return {
    bgId,
    setBgId,
    fit,
    setFit,
    bgPlace,
    patchBgPlace,
    cutouts,
    bgView,
    setBgView,
    cutTool,
    setCutTool: setCutToolAndView,
    brushType,
    setBrushType,
    cutBrushSize,
    setCutBrushSize,
    hardness,
    setHardness,
    hasCutout,
    reset,
    resetForContinue: reset,
    commitCutoutStroke,
    removeBackground,
    apply,
    commitPending,
    onResetPhoto,
  };
}

export type BackgroundApi = ReturnType<typeof useBackground>;

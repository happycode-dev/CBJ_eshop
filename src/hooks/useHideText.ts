import { useRef, useState } from "react";
import { api } from "../lib/api";
import type { AppSettings, BlurEffect, BlurMode, BrushType, HideLayer, ImageItem } from "../types";
import type { BusyApi } from "./useBusy";
import type { EditorApi } from "./useEditor";
import type { BlurCanvasHandle } from "../features/hide-text/BlurCanvas";

export function useHideText(editor: EditorApi, settings: AppSettings, busy: BusyApi) {
  const [blurMode, setBlurMode] = useState<BlurMode | null>(null);
  const [tool, setTool] = useState<"brush" | "eraser">("brush");
  const [brushType, setBrushType] = useState<BrushType>("round-soft");
  const [brushSize, setBrushSize] = useState(48);
  const [hardness, setHardness] = useState(70);
  const [effect, setEffect] = useState<BlurEffect>("inpaint");
  const [hideByImage, setHideByImage] = useState<Record<string, { layers: HideLayer[] }>>({});
  const [radius, setRadius] = useState(18);
  const [mosaicSize, setMosaicSize] = useState(16);
  const [previewKey, setPreviewKey] = useState(0);
  const hideByImageRef = useRef(hideByImage);
  hideByImageRef.current = hideByImage;
  const aiDoneRef = useRef(new Set<string>());
  const blurRef = useRef<BlurCanvasHandle>(null);

  const selected = editor.selected;
  const hideLayers = selected ? hideByImage[selected.id]?.layers || [] : [];
  const previewPath = hideLayers[hideLayers.length - 1]?.previewPath || null;

  const writeHide = (imageId: string, layers: HideLayer[]) => {
    setHideByImage((prev) => {
      const next = { ...prev, [imageId]: { layers } };
      hideByImageRef.current = next;
      return next;
    });
    setPreviewKey(Date.now());
  };

  const lastPreview = (imageId: string) => {
    const layers = hideByImageRef.current[imageId]?.layers || [];
    return layers[layers.length - 1]?.previewPath || null;
  };

  const hideWithAi = async (imageId: string, fromOriginal = false) => {
    const res = await api.detectText({
      image_id: imageId,
      threshold: settings.text_threshold,
      padding: settings.box_padding,
      source: fromOriginal ? "original" : "working",
      blur_type: "auto",
      radius,
      mosaic_size: mosaicSize,
    });
    aiDoneRef.current.add(imageId);
    if (!res.detections.length) {
      return { detections: 0, item: null as ImageItem | null };
    }
    const item = await api.commitBlur(imageId, res.preview_path);
    writeHide(imageId, []);
    return { detections: res.detections.length, item };
  };

  const processAiQueue = async (items: ImageItem[]) => {
    const pending = items.filter((img) => !aiDoneRef.current.has(img.id));
    if (!pending.length) return 0;
    let found = 0;
    for (let i = 0; i < pending.length; i++) {
      busy.setBusy(`Hiding text… ${i + 1} of ${pending.length}`);
      const out = await hideWithAi(pending[i].id);
      found += out.detections;
      if (out.item) editor.replaceImages([out.item]);
    }
    return found;
  };

  const reset = () => {
    setBlurMode(null);
    setHideByImage({});
    hideByImageRef.current = {};
    aiDoneRef.current = new Set();
    blurRef.current?.clear();
  };

  const resetForContinue = () => {
    setHideByImage({});
    hideByImageRef.current = {};
    blurRef.current?.clear();
  };

  const chooseBlurMode = (mode: BlurMode) => {
    if (editor.images.length) return;
    setBlurMode(mode);
  };

  const commitStroke = async (mask: Blob, kind: "brush" | "eraser") => {
    if (!selected) return;
    try {
      const blurType = kind === "eraser" ? "restore" : effect;
      const res = await api.previewBlur({
        imageId: selected.id,
        mask,
        blurType,
        radius,
        mosaicSize,
        basePath: lastPreview(selected.id),
        exact: true,
      });
      const prev = hideByImageRef.current[selected.id]?.layers || [];
      writeHide(selected.id, [...prev, { previewPath: res.preview_path }]);
    } catch (err) {
      busy.setError(err instanceof Error ? err.message : String(err));
    }
  };

  const undoHide = () => {
    if (!selected) return;
    const layers = hideByImageRef.current[selected.id]?.layers || [];
    writeHide(selected.id, layers.slice(0, -1));
    blurRef.current?.clear();
  };

  const clearHide = () => {
    if (!selected) return;
    writeHide(selected.id, []);
    blurRef.current?.clear();
  };

  const apply = () => {
    if (!selected) return;
    const layers = hideByImageRef.current[selected.id]?.layers || [];
    if (!layers.length && blurMode === "manual") {
      busy.setError("Paint over the text first.");
      return;
    }
    const imageId = selected.id;
    if (!layers.length) {
      editor.finishApply([imageId]);
      return;
    }
    void busy.run("Saving…", async () => {
      const item = await api.commitBlur(imageId, layers[layers.length - 1].previewPath);
      editor.replaceImages([item]);
      writeHide(imageId, []);
      editor.finishApply([imageId]);
    });
  };

  const commitPending = async () => {
    if (!selected) return null;
    const pending = hideByImageRef.current[selected.id]?.layers || [];
    if (!pending.length) return editor.appliedIds;
    const item = await api.commitBlur(selected.id, pending[pending.length - 1].previewPath);
    editor.replaceImages([item]);
    writeHide(selected.id, []);
    return editor.markApplied(selected.id);
  };

  const onResetPhoto = (imageId: string) => {
    aiDoneRef.current.delete(imageId);
    writeHide(imageId, []);
    blurRef.current?.clear();
  };

  return {
    blurMode,
    tool,
    setTool,
    brushType,
    setBrushType,
    brushSize,
    setBrushSize,
    hardness,
    setHardness,
    effect,
    setEffect,
    radius,
    setRadius,
    mosaicSize,
    setMosaicSize,
    previewKey,
    hideLayers,
    previewPath,
    blurRef,
    hideByImageRef,
    reset,
    resetForContinue,
    chooseBlurMode,
    commitStroke,
    undoHide,
    clearHide,
    apply,
    commitPending,
    processAiQueue,
    onResetPhoto,
    onPhotoChange: () => {
      setPreviewKey(Date.now());
      blurRef.current?.clear();
    },
  };
}

export type HideTextApi = ReturnType<typeof useHideText>;

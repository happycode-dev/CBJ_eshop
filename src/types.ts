export type Tab = "blur" | "background" | "watermark";

export type BlurMode = "manual" | "ai";
export type BrushType = "round-hard" | "round-soft" | "square";
export type BlurEffect = "auto" | "inpaint" | "texture" | "mosaic" | "gaussian" | "box";
export type FitMode = "contain" | "cover";
export type Theme = "dark" | "white";
export type BgView = "original" | "cutout" | "scene";
export type CutTool = "move" | "erase" | "restore";
export type WatermarkPattern =
  | "diagonal"
  | "tiled"
  | "center"
  | "corners"
  | "header"
  | "footer";

export type ImageItem = {
  id: string;
  name: string;
  original: string;
  working: string;
  thumb: string;
  width: number;
  height: number;
  edited: boolean;
};

export type LibraryItem = {
  id: string;
  name: string;
  path: string;
};

export type AppSettings = {
  text_threshold: number;
  box_padding: number;
  bg_model: "auto" | "isnet-general-use" | "u2netp";
  jpeg_quality: number;
  theme: Theme;
};

export type ModelsStatus = {
  ocr: { ready: boolean; error?: string | null };
  background: {
    ready: boolean;
    u2netp: boolean;
    "isnet-general-use": boolean;
    using?: string;
    machine?: {
      cores: number;
      ram_gb: number;
      gpu: boolean;
      strong: boolean;
      recommend: string;
      reason: string;
    };
    error?: string | null;
  };
};

export type StampOverlay = {
  id: string;
  path: string;
  name: string;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  opacity: number;
  naturalWidth: number;
  naturalHeight: number;
};

export type HideLayer = { previewPath: string };

export type BgPlace = {
  offsetX: number;
  offsetY: number;
  scale: number;
  rotation: number;
  flipH: boolean;
  flipV: boolean;
};

export type PythonStatus = {
  status: "starting" | "ready" | "error";
  port?: number;
  error?: string;
};

import type { AppSettings, BgPlace, Theme } from "../types";

export const THEME_KEY = "ppe-theme";

export const DEFAULT_SETTINGS: AppSettings = {
  text_threshold: 0.58,
  box_padding: 2,
  bg_model: "auto",
  jpeg_quality: 92,
  theme: localStorage.getItem(THEME_KEY) === "white" ? "white" : "dark",
};

export const DEFAULT_BG_PLACE: BgPlace = {
  offsetX: 0,
  offsetY: 0,
  scale: 1,
  rotation: 0,
  flipH: false,
  flipV: false,
};

export function resolveTheme(value: string | undefined | null): Theme {
  return value === "white" ? "white" : "dark";
}

export function pickSettings(raw: Partial<AppSettings> & Record<string, unknown>): AppSettings {
  const stored = localStorage.getItem(THEME_KEY);
  return {
    text_threshold: Number(raw.text_threshold ?? DEFAULT_SETTINGS.text_threshold),
    box_padding: Number(raw.box_padding ?? DEFAULT_SETTINGS.box_padding),
    bg_model:
      raw.bg_model === "isnet-general-use" || raw.bg_model === "u2netp" || raw.bg_model === "auto"
        ? raw.bg_model
        : DEFAULT_SETTINGS.bg_model,
    jpeg_quality: Number(raw.jpeg_quality ?? DEFAULT_SETTINGS.jpeg_quality),
    theme: resolveTheme(raw.theme === "white" || stored === "white" ? "white" : "dark"),
  };
}

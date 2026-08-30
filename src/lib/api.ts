import type { AppSettings, ImageItem, LibraryItem, ModelsStatus } from "../types";

let port = 0;
const bust = new Map<string, number>();

export function setPort(value: number) {
  port = value;
}

export function apiBase() {
  return `http://127.0.0.1:${port}`;
}

export function fileUrl(path: string, key?: string) {
  const t = key ? String(bust.get(key) ?? key) : String(Date.now());
  return `${apiBase()}/file?path=${encodeURIComponent(path)}&t=${encodeURIComponent(t)}`;
}

export function touch(key: string) {
  bust.set(key, Date.now());
}

async function request<T>(path: string, init?: RequestInit, timeoutMs = 30000): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${apiBase()}${path}`, {
      ...init,
      signal: ctrl.signal,
      headers: {
        ...(init?.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
        ...(init?.headers || {}),
      },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const detail = (data as { detail?: string }).detail || res.statusText;
      throw new Error(typeof detail === "string" ? detail : JSON.stringify(detail));
    }
    return data as T;
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  health: () => request<{ ok: boolean }>("/health"),
  settings: () => request<AppSettings>("/settings"),
  saveSettings: (body: Partial<AppSettings>) =>
    request<AppSettings>("/settings", { method: "PUT", body: JSON.stringify(body) }),
  modelsStatus: () => request<ModelsStatus>("/models/status"),
  freshSession: () =>
    request<{ ok: boolean }>("/session/fresh", { method: "POST", body: JSON.stringify({}) }),
  importImages: (paths: string[]) =>
    request<{ images: ImageItem[] }>("/session/import", {
      method: "POST",
      body: JSON.stringify({ paths }),
    }),
  resetImage: (imageId: string) =>
    request<ImageItem>(`/session/reset/${imageId}`, { method: "POST" }),
  deleteImage: (imageId: string) => request(`/session/images/${imageId}`, { method: "DELETE" }),
  library: (kind: "backgrounds" | "stamps") =>
    request<{ items: LibraryItem[] }>(`/library/${kind}`),
  importLibrary: (kind: "backgrounds" | "stamps", paths: string[]) =>
    request<{ items: LibraryItem[] }>(`/library/${kind}`, {
      method: "POST",
      body: JSON.stringify({ paths }),
    }),
  detectText: (body: {
    image_id: string;
    threshold?: number;
    padding?: number;
    source?: string;
    blur_type?: string;
    radius?: number;
    mosaic_size?: number;
    base_path?: string | null;
  }) =>
    request<{
      width: number;
      height: number;
      detections: { box: number[][]; score: number }[];
      mask_path: string;
      preview_path: string;
    }>("/blur/detect", { method: "POST", body: JSON.stringify(body) }, 180000),
  commitBlur: (imageId: string, previewPath: string) =>
    request<ImageItem>(
      "/blur/commit",
      { method: "POST", body: JSON.stringify({ image_id: imageId, preview_path: previewPath }) },
      60000
    ),
  previewBlur: async (body: {
    imageId: string;
    mask: Blob;
    blurType: string;
    radius: number;
    mosaicSize: number;
    basePath?: string | null;
    exact?: boolean;
  }) => {
    const form = new FormData();
    form.append("image_id", body.imageId);
    form.append("blur_type", body.blurType);
    form.append("radius", String(body.radius));
    form.append("mosaic_size", String(body.mosaicSize));
    form.append("mask", body.mask, "mask.png");
    if (body.basePath) form.append("base_path", body.basePath);
    form.append("exact", body.exact === false ? "false" : "true");
    return request<{ preview_path: string }>("/blur/preview", { method: "POST", body: form }, 120000);
  },
  matting: (imageId: string, model?: string) =>
    request<{ image_id: string; cutout: string }>(
      "/background/matting",
      { method: "POST", body: JSON.stringify({ image_id: imageId, model }) },
      180000
    ),
  refineCutout: async (body: { imageId: string; kind: "erase" | "restore"; mask: Blob }) => {
    const form = new FormData();
    form.append("image_id", body.imageId);
    form.append("kind", body.kind);
    form.append("mask", body.mask, "mask.png");
    return request<{ image_id: string; cutout: string }>(
      "/background/refine",
      { method: "POST", body: form },
      60000
    );
  },
  composite: (body: {
    image_id: string;
    background_id: string;
    fit: string;
    offset_x: number;
    offset_y: number;
    scale: number;
    rotation: number;
    flip_h: boolean;
    flip_v: boolean;
    apply_to_all: boolean;
  }) =>
    request<{ images: ImageItem[] }>(
      "/background/composite",
      { method: "POST", body: JSON.stringify(body) },
      300000
    ),
  applyWatermark: (body: Record<string, unknown>) =>
    request<{ images: ImageItem[] }>(
      "/watermark/apply",
      { method: "POST", body: JSON.stringify(body) },
      120000
    ),
  exportImages: (body: {
    image_id?: string;
    image_ids?: string[];
    dest: string;
    jpeg_quality?: number;
  }) => request<{ files: string[] }>("/export", { method: "POST", body: JSON.stringify(body) }),
};

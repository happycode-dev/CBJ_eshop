export function contain(
  srcW: number,
  srcH: number,
  maxW: number,
  maxH: number
): { width: number; height: number; scale: number } {
  if (!srcW || !srcH || !maxW || !maxH) {
    return { width: 1, height: 1, scale: 1 };
  }
  const scale = Math.min(maxW / srcW, maxH / srcH);
  return { width: Math.max(1, srcW * scale), height: Math.max(1, srcH * scale), scale };
}

export async function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Failed to load image"));
    img.src = url;
  });
}

export function mosaicCanvas(
  source: HTMLImageElement | HTMLCanvasElement,
  block: number
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = source.width;
  canvas.height = source.height;
  const ctx = canvas.getContext("2d")!;
  const b = Math.max(2, block);
  const sw = Math.max(1, Math.floor(source.width / b));
  const sh = Math.max(1, Math.floor(source.height / b));
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(source, 0, 0, sw, sh);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(canvas, 0, 0, sw, sh, 0, 0, source.width, source.height);
  return canvas;
}

export function blurCanvas(
  source: HTMLImageElement | HTMLCanvasElement,
  radius: number,
  type: "gaussian" | "box"
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = source.width;
  canvas.height = source.height;
  const ctx = canvas.getContext("2d")!;
  ctx.filter = `blur(${Math.max(1, type === "box" ? radius * 0.6 : radius)}px)`;
  ctx.drawImage(source, 0, 0);
  ctx.filter = "none";
  return canvas;
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Could not encode mask"));
    }, "image/png");
  });
}

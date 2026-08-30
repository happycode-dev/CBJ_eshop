import type { BrushType } from "../types";

export function paintBrush(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  brushType: BrushType,
  hardness: number,
  erase = false,
) {
  ctx.save();
  ctx.globalCompositeOperation = erase ? "destination-out" : "source-over";
  if (brushType === "square") {
    ctx.fillStyle = "#fff";
    ctx.fillRect(x - size / 2, y - size / 2, size, size);
  } else {
    const r = size / 2;
    const inner = brushType === "round-hard" ? r * (hardness / 100) : 0;
    const g = ctx.createRadialGradient(x, y, Math.max(0, inner), x, y, r);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = brushType === "round-hard" && hardness >= 95 ? "#fff" : g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function maskToAlpha(
  mask: HTMLCanvasElement,
  width: number,
  height: number,
) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(mask, 0, 0, width, height);
  const img = ctx.getImageData(0, 0, width, height);
  const data = img.data;
  for (let i = 0; i < data.length; i += 4) {
    const lum = (data[i] + data[i + 1] + data[i + 2]) / 3;
    data[i] = 255;
    data[i + 1] = 255;
    data[i + 2] = 255;
    data[i + 3] = Math.round((lum / 255) * data[i + 3]);
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

export function clamp(n: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, n));
}

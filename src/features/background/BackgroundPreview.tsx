import { useEffect, useRef, useState } from "react";
import type { BrushType, FitMode, ImageItem, LibraryItem, BgView, CutTool } from "../../types";
import { fileUrl } from "../../lib/api";
import { clamp, maskToAlpha } from "../../lib/brush";
import { canvasToPngBlob, contain, loadImage } from "../../lib/canvas";

type Props = {
  image: ImageItem;
  cacheKey: number;
  cutoutPath: string | null;
  background: LibraryItem | null;
  fit: FitMode;
  offsetX: number;
  offsetY: number;
  scale: number;
  rotation: number;
  flipH: boolean;
  flipV: boolean;
  view: BgView;
  cutTool: CutTool;
  brushType: BrushType;
  brushSize: number;
  hardness: number;
  onMove: (x: number, y: number) => void;
  onStrokeCommit?: (mask: Blob, kind: "erase" | "restore") => void | Promise<void>;
};

export function BackgroundPreview({
  image,
  cacheKey,
  cutoutPath,
  background,
  fit,
  offsetX,
  offsetY,
  scale,
  rotation,
  flipH,
  flipV,
  view,
  cutTool,
  brushType,
  brushSize,
  hardness,
  onMove,
  onStrokeCommit,
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const maskRef = useRef<HTMLCanvasElement | null>(null);
  const originalRef = useRef<HTMLImageElement | null>(null);
  const subjectRef = useRef<HTMLImageElement | null>(null);
  const bgImgRef = useRef<HTMLImageElement | null>(null);
  const dragRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const dirtyRef = useRef(false);
  const committingRef = useRef(false);
  const [viewSize, setViewSize] = useState({ width: 800, height: 600, scale: 1 });
  const [dragging, setDragging] = useState(false);
  const [original, setOriginal] = useState<HTMLImageElement | null>(null);
  const [subject, setSubject] = useState<HTMLImageElement | null>(null);
  const [bgImg, setBgImg] = useState<HTMLImageElement | null>(null);
  const [cursor, setCursor] = useState({ x: 0, y: 0, on: false });
  const showScene = view === "scene" && Boolean(background && cutoutPath);
  const sceneDrawn = showScene && Boolean(bgImg);
  const canPaint = Boolean(cutoutPath) && (cutTool === "erase" || cutTool === "restore");
  const canDrag = cutTool === "move" && sceneDrawn;
  const layoutRef = useRef({ dx: 0, dy: 0, dw: 1, dh: 1 });
  const drawRef = useRef<() => void>(() => undefined);

  originalRef.current = original;
  subjectRef.current = subject;
  bgImgRef.current = bgImg;

  const ensureMask = (w: number, h: number) => {
    let mask = maskRef.current;
    if (!mask || mask.width !== w || mask.height !== h) {
      mask = document.createElement("canvas");
      mask.width = w;
      mask.height = h;
      maskRef.current = mask;
    }
    return mask;
  };

  const paintMask = (ctx: CanvasRenderingContext2D, x: number, y: number, size: number) => {
    ctx.save();
    ctx.globalCompositeOperation = "source-over";
    if (brushType === "square") {
      ctx.fillStyle = "#fff";
      ctx.fillRect(x - size / 2, y - size / 2, size, size);
    } else {
      const r = size / 2;
      const inner = r * (hardness / 100);
      const g = ctx.createRadialGradient(x, y, Math.max(0, inner), x, y, r);
      g.addColorStop(0, "rgba(255,255,255,1)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = hardness >= 95 ? "#fff" : g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  const liveSubject = () => {
    const sub = subjectRef.current;
    if (!sub) return null;
    const mask = maskRef.current;
    if (!mask || !dirtyRef.current) return sub;
    const c = document.createElement("canvas");
    c.width = sub.width;
    c.height = sub.height;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(sub, 0, 0);
    const alpha = maskToAlpha(mask, sub.width, sub.height);
    if (cutTool === "erase") {
      ctx.globalCompositeOperation = "destination-out";
      ctx.drawImage(alpha, 0, 0);
      return c;
    }
    const orig = originalRef.current;
    if (orig) {
      const overlay = document.createElement("canvas");
      overlay.width = sub.width;
      overlay.height = sub.height;
      const octx = overlay.getContext("2d")!;
      octx.drawImage(orig, 0, 0, sub.width, sub.height);
      octx.globalCompositeOperation = "destination-in";
      octx.drawImage(alpha, 0, 0);
      ctx.drawImage(overlay, 0, 0);
    }
    return c;
  };

  const subjectPlacement = (canvasW: number, canvasH: number, subW: number, subH: number) => {
    const base =
      fit === "cover"
        ? Math.max(canvasW / subW, canvasH / subH)
        : Math.min(canvasW / subW, canvasH / subH);
    return {
      w: subW * base * scale,
      h: subH * base * scale,
      cx: canvasW / 2 + offsetX * canvasW,
      cy: canvasH / 2 + offsetY * canvasH,
    };
  };

  const draw = () => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const orig = originalRef.current;
    const photo = view === "original" ? orig : subjectRef.current;
    const bg = bgImgRef.current;
    if (!photo) return;
    const nextW = Math.max(1, Math.round(wrap.clientWidth));
    const nextH = Math.max(1, Math.round(wrap.clientHeight));
    if (viewSize.width !== nextW || viewSize.height !== nextH) {
      setViewSize({ width: nextW, height: nextH, scale: 1 });
    }
    if (canvas.width !== nextW || canvas.height !== nextH) {
      canvas.width = nextW;
      canvas.height = nextH;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const live = view === "original" ? orig : liveSubject();
    if (!live) return;
    if (sceneDrawn && bg) {
      ctx.drawImage(bg, 0, 0, canvas.width, canvas.height);
      const place = subjectPlacement(canvas.width, canvas.height, live.width, live.height);
      layoutRef.current = { dx: place.cx - place.w / 2, dy: place.cy - place.h / 2, dw: place.w, dh: place.h };
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, canvas.width, canvas.height);
      ctx.clip();
      ctx.translate(place.cx, place.cy);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
      ctx.drawImage(live, -place.w / 2, -place.h / 2, place.w, place.h);
      ctx.restore();
      return;
    }
    ctx.fillStyle = view === "original" ? "#1a1d22" : "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const fitted = contain(live.width, live.height, canvas.width, canvas.height);
    const dx = (canvas.width - fitted.width) / 2;
    const dy = (canvas.height - fitted.height) / 2;
    layoutRef.current = { dx, dy, dw: fitted.width, dh: fitted.height };
    ctx.drawImage(live, dx, dy, fitted.width, fitted.height);
  };
  drawRef.current = draw;

  useEffect(() => {
    let gone = false;
    (async () => {
      const img = await loadImage(fileUrl(image.original, `${image.id}-orig-${cacheKey}`));
      if (!gone) setOriginal(img);
    })().catch(console.error);
    return () => {
      gone = true;
    };
  }, [image.id, image.original, cacheKey]);

  useEffect(() => {
    let gone = false;
    (async () => {
      const img = await loadImage(
        fileUrl(cutoutPath || image.working, `${image.id}-${cutoutPath ? "cut" : "work"}-${cacheKey}`)
      );
      if (gone) return;
      maskRef.current = null;
      dirtyRef.current = false;
      ensureMask(img.width, img.height);
      setSubject(img);
    })().catch(console.error);
    return () => {
      gone = true;
    };
  }, [image.id, image.working, cacheKey, cutoutPath]);

  useEffect(() => {
    let gone = false;
    if (!background) {
      setBgImg(null);
      return;
    }
    (async () => {
      const img = await loadImage(fileUrl(background.path, background.id));
      if (!gone) setBgImg(img);
    })().catch(console.error);
    return () => {
      gone = true;
    };
  }, [background]);

  useEffect(() => {
    draw();
  }, [
    original,
    subject,
    bgImg,
    view,
    showScene,
    canPaint,
    cutTool,
    fit,
    offsetX,
    offsetY,
    scale,
    rotation,
    flipH,
    flipV,
  ]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const ro = new ResizeObserver(() => drawRef.current());
    ro.observe(wrap);
    return () => ro.disconnect();
  }, []);

  const toImage = (clientX: number, clientY: number) => {
    const viewEl = canvasRef.current!;
    const rect = viewEl.getBoundingClientRect();
    const mask = maskRef.current!;
    const sub = subjectRef.current!;
    const x = ((clientX - rect.left) / rect.width) * viewEl.width;
    const y = ((clientY - rect.top) / rect.height) * viewEl.height;
    if (!sceneDrawn) {
      const { dx, dy, dw, dh } = layoutRef.current;
      return {
        x: ((x - dx) / dw) * mask.width,
        y: ((y - dy) / dh) * mask.height,
      };
    }
    const place = subjectPlacement(viewEl.width, viewEl.height, sub.width, sub.height);
    let px = x - place.cx;
    let py = y - place.cy;
    const rad = (-rotation * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const rx = px * cos - py * sin;
    const ry = px * sin + py * cos;
    px = rx / (flipH ? -1 : 1);
    py = ry / (flipV ? -1 : 1);
    return {
      x: ((px + place.w / 2) / place.w) * mask.width,
      y: ((py + place.h / 2) / place.h) * mask.height,
    };
  };

  const brushScale = (() => {
    const sub = subjectRef.current;
    if (!sub) return 1;
    if (!sceneDrawn) return layoutRef.current.dw / sub.width;
    const canvas = canvasRef.current;
    if (!canvas) return 1;
    const place = subjectPlacement(canvas.width, canvas.height, sub.width, sub.height);
    return place.w / sub.width;
  })();
  const paintSize = brushScale > 0.001 ? brushSize / brushScale : brushSize;

  const stroke = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    const mask = maskRef.current;
    if (!mask) return;
    const ctx = mask.getContext("2d")!;
    const dist = Math.hypot(to.x - from.x, to.y - from.y);
    const step = Math.max(1, paintSize * 0.15);
    const n = Math.max(1, Math.ceil(dist / step));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      paintMask(ctx, from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t, paintSize);
    }
    dirtyRef.current = true;
    draw();
  };

  const endDrag = () => {
    dragRef.current = null;
    setDragging(false);
  };

  return (
    <div className="stage">
      <div
        ref={wrapRef}
        className="stage-frame"
        onMouseLeave={() => setCursor((c) => ({ ...c, on: false }))}
      >
        <canvas
          ref={canvasRef}
          className={`bg-canvas ${!sceneDrawn && view !== "original" ? "cutout-white" : ""} ${
            canDrag ? "can-drag" : ""
          } ${dragging ? "dragging" : ""} ${canPaint ? "can-paint" : ""}`}
          onPointerDown={(e) => {
            if (canPaint) {
              if (committingRef.current) return;
              const sub = subjectRef.current;
              if (!sub) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              const mask = ensureMask(sub.width, sub.height);
              mask.getContext("2d")!.clearRect(0, 0, mask.width, mask.height);
              dirtyRef.current = false;
              drawing.current = true;
              last.current = toImage(e.clientX, e.clientY);
              stroke(last.current, last.current);
              return;
            }
            if (!canDrag) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            dragRef.current = { x: e.clientX, y: e.clientY, ox: offsetX, oy: offsetY };
            setDragging(true);
          }}
          onPointerMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            if (canPaint) {
              setCursor({
                x: e.clientX - rect.left,
                y: e.clientY - rect.top,
                on: true,
              });
              if (!drawing.current || !last.current) return;
              const next = toImage(e.clientX, e.clientY);
              stroke(last.current, next);
              last.current = next;
              return;
            }
            const start = dragRef.current;
            if (!start) return;
            if (!rect.width || !rect.height) return;
            onMove(
              clamp(start.ox + (e.clientX - start.x) / rect.width, -1, 1),
              clamp(start.oy + (e.clientY - start.y) / rect.height, -1, 1)
            );
          }}
          onPointerUp={(e) => {
            if (drawing.current) {
              drawing.current = false;
              last.current = null;
              const mask = maskRef.current;
              const commit = onStrokeCommit;
              if (mask && commit && dirtyRef.current && (cutTool === "erase" || cutTool === "restore")) {
                const kind = cutTool;
                committingRef.current = true;
                void canvasToPngBlob(mask)
                  .then((blob) => Promise.resolve(commit(blob, kind)))
                  .catch(() => {
                    mask.getContext("2d")!.clearRect(0, 0, mask.width, mask.height);
                    dirtyRef.current = false;
                    drawRef.current();
                  })
                  .finally(() => {
                    committingRef.current = false;
                  });
                return;
              }
              draw();
              return;
            }
            endDrag();
            e.currentTarget.releasePointerCapture(e.pointerId);
          }}
          onPointerCancel={endDrag}
        />
        {canPaint && cursor.on && (
          <div
            className={`brush-cursor ${brushType === "square" ? "square" : ""}`}
            style={{
              width: brushSize,
              height: brushSize,
              left: cursor.x - brushSize / 2,
              top: cursor.y - brushSize / 2,
            }}
          />
        )}
      </div>
    </div>
  );
}

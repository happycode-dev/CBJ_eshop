import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import type { BlurEffect, BrushType, ImageItem } from "../../types";
import { fileUrl } from "../../lib/api";
import { maskToAlpha, paintBrush } from "../../lib/brush";
import {
  blurCanvas,
  canvasToPngBlob,
  contain,
  loadImage,
  mosaicCanvas,
} from "../../lib/canvas";

export type BlurCanvasHandle = {
  clear: () => void;
};

type Props = {
  image: ImageItem;
  cacheKey: number;
  tool: "brush" | "eraser";
  brushType: BrushType;
  brushSize: number;
  hardness: number;
  effect: BlurEffect;
  radius: number;
  mosaicSize: number;
  previewPath: string | null;
  previewKey: number;
  onStrokeCommit?: (mask: Blob, kind: "brush" | "eraser") => void;
};

export const BlurCanvas = forwardRef<BlurCanvasHandle, Props>(function BlurCanvas(
  {
    image,
    cacheKey,
    tool,
    brushType,
    brushSize,
    hardness,
    effect,
    radius,
    mosaicSize,
    previewPath,
    previewKey,
    onStrokeCommit,
  },
  ref
) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<HTMLCanvasElement>(null);
  const maskRef = useRef<HTMLCanvasElement | null>(null);
  const sourceRef = useRef<HTMLImageElement | null>(null);
  const processedRef = useRef<HTMLCanvasElement | null>(null);
  const resultPreviewRef = useRef<HTMLImageElement | null>(null);
  const dirtyRef = useRef(false);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [cursor, setCursor] = useState<{ x: number; y: number; on: boolean }>({
    x: 0,
    y: 0,
    on: false,
  });
  const [viewSize, setViewSize] = useState({ width: 800, height: 600, scale: 1 });
  const previewPathRef = useRef(previewPath);
  previewPathRef.current = previewPath;

  const paintMask = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number
  ) => {
    paintBrush(ctx, x, y, size, brushType, hardness, tool === "eraser");
  };

  const render = () => {
    const view = viewRef.current;
    const mask = maskRef.current;
    const source = sourceRef.current;
    const processed = processedRef.current;
    if (!view || !mask || !source) return;
    const ctx = view.getContext("2d")!;
    ctx.clearRect(0, 0, view.width, view.height);
    const exact = resultPreviewRef.current;
    const livePaint = drawing.current;
    if (exact && !livePaint) {
      ctx.drawImage(exact, 0, 0, view.width, view.height);
      return;
    }
    ctx.drawImage(source, 0, 0, view.width, view.height);
    if (previewPathRef.current && !livePaint) {
      return;
    }
    if (!processed) return;
    const tmp = document.createElement("canvas");
    tmp.width = view.width;
    tmp.height = view.height;
    const tctx = tmp.getContext("2d")!;
    tctx.drawImage(processed, 0, 0, view.width, view.height);
    tctx.globalCompositeOperation = "destination-in";
    tctx.drawImage(maskToAlpha(mask, view.width, view.height), 0, 0);
    ctx.drawImage(tmp, 0, 0);
  };

  const rebuildProcessed = () => {
    const source = resultPreviewRef.current || sourceRef.current;
    if (!source) return;
    processedRef.current =
      effect === "mosaic"
        ? mosaicCanvas(source, mosaicSize)
        : effect === "inpaint" || effect === "texture" || effect === "auto"
          ? mosaicCanvas(source, Math.max(mosaicSize, 18))
          : blurCanvas(source, Math.max(radius, 8), effect === "box" ? "box" : "gaussian");
    render();
  };

  useEffect(() => {
    let gone = false;
    const setup = async () => {
      const img = await loadImage(fileUrl(image.working, `${image.id}-${cacheKey}`));
      if (gone) return;
      sourceRef.current = img;
      const mask = document.createElement("canvas");
      mask.width = img.width;
      mask.height = img.height;
      maskRef.current = mask;
      dirtyRef.current = false;
      const wrap = wrapRef.current;
      if (wrap) {
        const fitted = contain(img.width, img.height, wrap.clientWidth - 8, wrap.clientHeight - 8);
        setViewSize(fitted);
      }
      rebuildProcessed();
    };
    setup().catch(console.error);
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [image.id, image.working, cacheKey]);

  useEffect(() => {
    let gone = false;
    if (!previewPath) {
      resultPreviewRef.current = null;
      render();
      return;
    }
    loadImage(fileUrl(previewPath, `preview-${previewKey}`))
      .then((img) => {
        if (gone) return;
        resultPreviewRef.current = img;
        rebuildProcessed();
        render();
      })
      .catch(console.error);
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewPath, previewKey]);

  useEffect(() => {
    rebuildProcessed();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effect, radius, mosaicSize, viewSize.width, viewSize.height]);

  useEffect(() => {
    const onResize = () => {
      const wrap = wrapRef.current;
      const source = sourceRef.current;
      if (!wrap || !source) return;
      setViewSize(contain(source.width, source.height, wrap.clientWidth - 8, wrap.clientHeight - 8));
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const toImage = (clientX: number, clientY: number) => {
    const view = viewRef.current!;
    const rect = view.getBoundingClientRect();
    const mask = maskRef.current!;
    return {
      x: ((clientX - rect.left) / rect.width) * mask.width,
      y: ((clientY - rect.top) / rect.height) * mask.height,
    };
  };

  const stroke = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    const mask = maskRef.current;
    if (!mask) return;
    const ctx = mask.getContext("2d")!;
    const dist = Math.hypot(to.x - from.x, to.y - from.y);
    const step = Math.max(1, brushSize * 0.15);
    const n = Math.max(1, Math.ceil(dist / step));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      paintMask(
        ctx,
        from.x + (to.x - from.x) * t,
        from.y + (to.y - from.y) * t,
        brushSize
      );
    }
    dirtyRef.current = true;
    render();
  };

  useImperativeHandle(ref, () => ({
    clear: () => {
      const mask = maskRef.current;
      if (!mask) return;
      mask.getContext("2d")!.clearRect(0, 0, mask.width, mask.height);
      dirtyRef.current = false;
      render();
    },
  }));

  return (
    <div
      ref={wrapRef}
      className="stage"
      onMouseLeave={() => setCursor((c) => ({ ...c, on: false }))}
    >
      <canvas
        ref={viewRef}
        className="checker"
        width={Math.round(viewSize.width)}
        height={Math.round(viewSize.height)}
        style={{ width: viewSize.width, height: viewSize.height, cursor: "none" }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          const mask = maskRef.current;
          if (mask) {
            mask.getContext("2d")!.clearRect(0, 0, mask.width, mask.height);
          }
          dirtyRef.current = false;
          drawing.current = true;
          last.current = toImage(e.clientX, e.clientY);
          stroke(last.current, last.current);
        }}
        onPointerMove={(e) => {
          const view = viewRef.current;
          if (view) {
            const rect = view.getBoundingClientRect();
            setCursor({
              x: e.clientX - rect.left,
              y: e.clientY - rect.top,
              on: true,
            });
          }
          if (!drawing.current || !last.current) return;
          const next = toImage(e.clientX, e.clientY);
          stroke(last.current, next);
          last.current = next;
        }}
        onPointerUp={() => {
          drawing.current = false;
          last.current = null;
          const mask = maskRef.current;
          const commit = onStrokeCommit;
          if (mask && commit && dirtyRef.current) {
            const kind = tool;
            void canvasToPngBlob(mask).then((blob) => {
              commit(blob, kind);
              mask.getContext("2d")!.clearRect(0, 0, mask.width, mask.height);
              dirtyRef.current = false;
              render();
            });
            return;
          }
          render();
        }}
      />
      {cursor.on && (
        <div
          className={`brush-cursor ${brushType === "square" ? "square" : ""}`}
          style={{
            width: brushSize * viewSize.scale,
            height: brushSize * viewSize.scale,
            left: `calc(50% - ${viewSize.width / 2}px + ${cursor.x}px - ${
              (brushSize * viewSize.scale) / 2
            }px)`,
            top: `calc(50% - ${viewSize.height / 2}px + ${cursor.y}px - ${
              (brushSize * viewSize.scale) / 2
            }px)`,
          }}
        />
      )}
    </div>
  );
});

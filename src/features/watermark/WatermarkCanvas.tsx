import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Group, Image as KImage, Layer, Stage, Text, Transformer } from "react-konva";
import type Konva from "konva";
import type { ImageItem, StampOverlay, WatermarkPattern } from "../../types";
import { fileUrl } from "../../lib/api";
import { contain, loadImage } from "../../lib/canvas";

type Props = {
  image: ImageItem;
  cacheKey: number;
  text: string;
  pattern: WatermarkPattern;
  fontSize: number;
  color: string;
  opacity: number;
  rotation: number;
  spacing: number;
  stamps: StampOverlay[];
  onStampsChange: (stamps: StampOverlay[]) => void;
  onSelectStamp: (id: string | null) => void;
};

export function WatermarkCanvas({
  image,
  cacheKey,
  text,
  pattern,
  fontSize,
  color,
  opacity,
  rotation,
  spacing,
  stamps,
  onStampsChange,
  onSelectStamp,
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const trRef = useRef<Konva.Transformer>(null);
  const selectedRef = useRef<Konva.Node | null>(null);
  const [htmlImage, setHtmlImage] = useState<HTMLImageElement | null>(null);
  const [stampImages, setStampImages] = useState<Record<string, HTMLImageElement>>({});
  const [viewSize, setViewSize] = useState({ width: 800, height: 600, scale: 1 });
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    loadImage(fileUrl(image.working, `${image.id}-${cacheKey}`)).then(setHtmlImage);
  }, [image.id, image.working, cacheKey]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap || !htmlImage) return;
    const apply = () =>
      setViewSize(
        contain(htmlImage.width, htmlImage.height, wrap.clientWidth - 8, wrap.clientHeight - 8)
      );
    apply();
    window.addEventListener("resize", apply);
    return () => window.removeEventListener("resize", apply);
  }, [htmlImage]);

  useEffect(() => {
    let gone = false;
    Promise.all(
      stamps.map(async (stamp) => {
        const img = await loadImage(fileUrl(stamp.path, stamp.id));
        return [stamp.id, img] as const;
      })
    ).then((entries) => {
      if (gone) return;
      setStampImages(Object.fromEntries(entries));
    });
    return () => {
      gone = true;
    };
  }, [stamps]);

  useEffect(() => {
    const tr = trRef.current;
    if (!tr) return;
    const node = selectedId
      ? (tr.getStage()?.findOne(`#stamp-${selectedId}`) as Konva.Node | undefined)
      : null;
    selectedRef.current = node || null;
    tr.nodes(node ? [node] : []);
    tr.getLayer()?.batchDraw();
  }, [selectedId, stamps, viewSize]);

  const textNodes = useMemo(() => {
    if (!text.trim() || !htmlImage) return [];
    const w = htmlImage.width;
    const h = htmlImage.height;
    const nodes: { x: number; y: number; rot: number }[] = [];
    const gap = spacing;
    const tw = fontSize * Math.max(3, text.length * 0.55);
    const th = fontSize * 1.2;
    if (pattern === "center") {
      nodes.push({ x: w / 2, y: h / 2, rot: rotation });
    } else if (pattern === "corners") {
      const pad = gap;
      nodes.push(
        { x: pad + tw / 2, y: pad + th / 2, rot: 0 },
        { x: w - pad - tw / 2, y: pad + th / 2, rot: 0 },
        { x: pad + tw / 2, y: h - pad - th / 2, rot: 0 },
        { x: w - pad - tw / 2, y: h - pad - th / 2, rot: 0 }
      );
    } else if (pattern === "header" || pattern === "footer") {
      const y = pattern === "header" ? gap + th / 2 : h - gap - th / 2;
      for (let x = gap; x < w; x += tw + gap) {
        nodes.push({ x, y, rot: 0 });
      }
    } else if (pattern === "diagonal") {
      const rot = rotation || -32;
      let row = 0;
      for (let y = -th; y < h + th; y += th + gap) {
        const shift = row % 2 === 0 ? 0 : (tw + gap) / 2;
        for (let x = -tw + shift; x < w + tw; x += tw + gap) {
          nodes.push({ x, y, rot });
        }
        row += 1;
      }
    } else {
      for (let y = gap; y < h; y += th + gap) {
        for (let x = gap; x < w; x += tw + gap) {
          nodes.push({ x, y, rot: rotation });
        }
      }
    }
    return nodes;
  }, [text, pattern, fontSize, rotation, spacing, htmlImage]);

  const scale = viewSize.scale;

  return (
    <div ref={wrapRef} className="stage">
      {htmlImage && (
        <div className="checker" style={{ width: viewSize.width, height: viewSize.height }}>
        <Stage
          width={Math.round(viewSize.width)}
          height={Math.round(viewSize.height)}
          onMouseDown={(e) => {
            if (e.target === e.target.getStage()) {
              setSelectedId(null);
              onSelectStamp(null);
            }
          }}
        >
          <Layer>
            <KImage
              image={htmlImage}
              width={viewSize.width}
              height={viewSize.height}
              listening={false}
            />
            <Group opacity={opacity} listening={false}>
              {textNodes.map((node, i) => (
                <Text
                  key={i}
                  text={text}
                  x={node.x * scale}
                  y={node.y * scale}
                  fontSize={fontSize * scale}
                  fill={color}
                  rotation={node.rot}
                  offsetX={(fontSize * text.length * 0.28) * scale}
                  offsetY={(fontSize * 0.5) * scale}
                />
              ))}
            </Group>
            {stamps.map((stamp) => {
              const img = stampImages[stamp.id];
              if (!img) return null;
              return (
                <KImage
                  key={stamp.id}
                  id={`stamp-${stamp.id}`}
                  image={img}
                  x={stamp.x * scale}
                  y={stamp.y * scale}
                  offsetX={(stamp.naturalWidth * stamp.scale * scale) / 2}
                  offsetY={(stamp.naturalHeight * stamp.scale * scale) / 2}
                  width={stamp.naturalWidth * stamp.scale * scale}
                  height={stamp.naturalHeight * stamp.scale * scale}
                  rotation={stamp.rotation}
                  opacity={stamp.opacity}
                  draggable
                  onClick={() => {
                    setSelectedId(stamp.id);
                    onSelectStamp(stamp.id);
                  }}
                  onTap={() => {
                    setSelectedId(stamp.id);
                    onSelectStamp(stamp.id);
                  }}
                  onDragEnd={(e) => {
                    onStampsChange(
                      stamps.map((s) =>
                        s.id === stamp.id
                          ? { ...s, x: e.target.x() / scale, y: e.target.y() / scale }
                          : s
                      )
                    );
                  }}
                  onTransformEnd={(e) => {
                    const node = e.target;
                    const sx = node.scaleX();
                    node.scaleX(1);
                    node.scaleY(1);
                    onStampsChange(
                      stamps.map((s) =>
                        s.id === stamp.id
                          ? {
                              ...s,
                              x: node.x() / scale,
                              y: node.y() / scale,
                              rotation: node.rotation(),
                              scale: Math.max(0.05, s.scale * sx),
                            }
                          : s
                      )
                    );
                  }}
                />
              );
            })}
            <Transformer
              ref={trRef}
              rotateEnabled
              enabledAnchors={[
                "top-left",
                "top-right",
                "bottom-left",
                "bottom-right",
              ]}
            />
          </Layer>
        </Stage>
        </div>
      )}
    </div>
  );
}

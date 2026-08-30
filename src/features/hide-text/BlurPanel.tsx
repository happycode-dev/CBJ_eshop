import type { BlurEffect, BlurMode, BrushType } from "../../types";
import { BrushControls } from "../../ui/BrushControls";

type Props = {
  mode: BlurMode;
  tool: "brush" | "eraser";
  onTool: (tool: "brush" | "eraser") => void;
  brushType: BrushType;
  onBrushType: (type: BrushType) => void;
  brushSize: number;
  onBrushSize: (n: number) => void;
  hardness: number;
  onHardness: (n: number) => void;
  effect: BlurEffect;
  onEffect: (effect: BlurEffect) => void;
  radius: number;
  onRadius: (n: number) => void;
  mosaicSize: number;
  onMosaicSize: (n: number) => void;
  strokeCount: number;
  onClear: () => void;
  onUndo: () => void;
};

function EffectFields(props: {
  effect: BlurEffect;
  onEffect: (effect: BlurEffect) => void;
  radius: number;
  onRadius: (n: number) => void;
  mosaicSize: number;
  onMosaicSize: (n: number) => void;
}) {
  const noSlider = props.effect === "inpaint" || props.effect === "texture";
  return (
    <>
      <div className="field">
        <span>How to cover</span>
        <select
          value={props.effect}
          onChange={(e) => props.onEffect(e.target.value as BlurEffect)}
        >
          <option value="inpaint">Fill in smoothly</option>
          <option value="texture">Match nearby area</option>
          <option value="mosaic">Pixelate</option>
          <option value="gaussian">Soft blur</option>
          <option value="box">Strong blur</option>
        </select>
      </div>
      {props.effect === "mosaic" ? (
        <div className="field">
          <span>Block size</span>
          <input
            type="range"
            min={4}
            max={48}
            value={props.mosaicSize}
            onChange={(e) => props.onMosaicSize(Number(e.target.value))}
          />
        </div>
      ) : !noSlider ? (
        <div className="field">
          <span>Blur amount</span>
          <input
            type="range"
            min={2}
            max={60}
            value={props.radius}
            onChange={(e) => props.onRadius(Number(e.target.value))}
          />
        </div>
      ) : null}
    </>
  );
}

export function BlurPanel(props: Props) {
  return (
    <div>
      <h3>Hide text</h3>
      {props.mode === "ai" ? (
        <p className="hint">
          Text is hidden automatically when you add photos. Paint over anything that is still visible.
        </p>
      ) : (
        <p className="hint">Paint over the text you want to hide, then tap Apply.</p>
      )}
      <div className="segment">
        <button className={props.tool === "brush" ? "active" : ""} onClick={() => props.onTool("brush")}>
          Brush
        </button>
        <button className={props.tool === "eraser" ? "active" : ""} onClick={() => props.onTool("eraser")}>
          Eraser
        </button>
      </div>
      <BrushControls
        brushType={props.brushType}
        onBrushType={props.onBrushType}
        brushSize={props.brushSize}
        onBrushSize={props.onBrushSize}
        hardness={props.hardness}
        onHardness={props.onHardness}
      />
      {props.tool === "brush" && (
        <EffectFields
          effect={props.effect}
          onEffect={props.onEffect}
          radius={props.radius}
          onRadius={props.onRadius}
          mosaicSize={props.mosaicSize}
          onMosaicSize={props.onMosaicSize}
        />
      )}
      {props.strokeCount > 0 && (
        <p className="hint">
          {props.strokeCount === 1 ? "1 change on this photo." : `${props.strokeCount} changes on this photo.`}
        </p>
      )}
      <div className="row">
        <button className="ghost" onClick={props.onUndo} disabled={props.strokeCount === 0}>
          Undo
        </button>
        <button className="ghost" onClick={props.onClear} disabled={props.strokeCount === 0}>
          Clear
        </button>
      </div>
    </div>
  );
}

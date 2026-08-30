import type { BrushType } from "../types";

type Props = {
  brushType: BrushType;
  onBrushType: (type: BrushType) => void;
  brushSize: number;
  onBrushSize: (n: number) => void;
  hardness: number;
  onHardness: (n: number) => void;
  sizeMin?: number;
  sizeMax?: number;
  disabled?: boolean;
};

export function BrushControls({
  brushType,
  onBrushType,
  brushSize,
  onBrushSize,
  hardness,
  onHardness,
  sizeMin = 8,
  sizeMax = 220,
  disabled,
}: Props) {
  return (
    <>
      <div className="field">
        <span>Brush shape</span>
        <select
          value={brushType}
          disabled={disabled}
          onChange={(e) => onBrushType(e.target.value as BrushType)}
        >
          <option value="round-hard">Round, sharp edge</option>
          <option value="round-soft">Round, soft edge</option>
          <option value="square">Square</option>
        </select>
      </div>
      <div className="field">
        <span>Size</span>
        <input
          type="range"
          min={sizeMin}
          max={sizeMax}
          value={brushSize}
          disabled={disabled}
          onChange={(e) => onBrushSize(Number(e.target.value))}
        />
      </div>
      <div className="field">
        <span>Edge hardness</span>
        <input
          type="range"
          min={0}
          max={100}
          value={hardness}
          disabled={disabled}
          onChange={(e) => onHardness(Number(e.target.value))}
        />
      </div>
    </>
  );
}

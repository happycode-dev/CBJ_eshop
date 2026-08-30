import type { LibraryItem, StampOverlay, WatermarkPattern } from "../../types";
import { LibraryGrid } from "../../ui/LibraryGrid";

type Props = {
  text: string;
  onText: (v: string) => void;
  pattern: WatermarkPattern;
  onPattern: (v: WatermarkPattern) => void;
  fontSize: number;
  onFontSize: (n: number) => void;
  color: string;
  onColor: (v: string) => void;
  opacity: number;
  onOpacity: (n: number) => void;
  rotation: number;
  onRotation: (n: number) => void;
  spacing: number;
  onSpacing: (n: number) => void;
  stampsLib: LibraryItem[];
  selectedStampId: string | null;
  onSelectStamp: (id: string) => void;
  onAddPng: () => void;
  onPlacePng: () => void;
  selectedOverlay: StampOverlay | null;
  onOverlayOpacity: (n: number) => void;
  onDeleteOverlay: () => void;
  onApply: () => void;
  onApplyAll: () => void;
};

export function WatermarkPanel(props: Props) {
  return (
    <div>
      <h3>Watermark</h3>
      <p className="hint">
        Text and logo are separate. Use one, or both together.
      </p>
      <div className="field">
        <span>Text</span>
        <input
          value={props.text}
          onChange={(e) => props.onText(e.target.value)}
          placeholder="Leave empty for logo only"
        />
        <button
          type="button"
          className="ghost"
          style={{ marginTop: 6 }}
          onClick={() => props.onText("")}
          disabled={!props.text}
        >
          No text
        </button>
        <p className="hint">Clear this if you only want a logo.</p>
      </div>
      <div className="field">
        <span>Pattern</span>
        <select
          value={props.pattern}
          onChange={(e) => props.onPattern(e.target.value as WatermarkPattern)}
        >
          <option value="diagonal">Diagonal repeat</option>
          <option value="tiled">Tiled grid</option>
          <option value="center">Center</option>
          <option value="corners">Corners</option>
          <option value="header">Header</option>
          <option value="footer">Footer</option>
        </select>
      </div>
      <div className="field">
        <span>Size {props.fontSize}px</span>
        <input
          type="range"
          min={12}
          max={120}
          value={props.fontSize}
          onChange={(e) => props.onFontSize(Number(e.target.value))}
        />
      </div>
      <div className="row">
        <label className="field">
          Color
          <input type="color" value={props.color} onChange={(e) => props.onColor(e.target.value)} />
        </label>
        <label className="field">
          Opacity {Math.round(props.opacity * 100)}%
          <input
            type="range"
            min={0.05}
            max={1}
            step={0.01}
            value={props.opacity}
            onChange={(e) => props.onOpacity(Number(e.target.value))}
          />
        </label>
      </div>
      <div className="field">
        <span>Rotation {props.rotation}°</span>
        <input
          type="range"
          min={-90}
          max={90}
          value={props.rotation}
          onChange={(e) => props.onRotation(Number(e.target.value))}
        />
      </div>
      <div className="field">
        <span>Spacing {props.spacing}px</span>
        <input
          type="range"
          min={20}
          max={240}
          value={props.spacing}
          onChange={(e) => props.onSpacing(Number(e.target.value))}
        />
      </div>
      <h3 style={{ marginTop: 18 }}>Logo</h3>
      <p className="hint">Optional. Skip this if you only want text. Place a logo on the photo to use it.</p>
      <div className="row" style={{ marginBottom: 8 }}>
        <button className="ghost" onClick={props.onAddPng}>
          Add logo
        </button>
        <button className="ghost" onClick={props.onPlacePng}>
          Place on photo
        </button>
      </div>
      <LibraryGrid
        items={props.stampsLib}
        selectedId={props.selectedStampId}
        onSelect={props.onSelectStamp}
      />
      {props.selectedOverlay && (
        <>
          <div className="field">
            <span>Logo fade</span>
            <input
              type="range"
              min={0.05}
              max={1}
              step={0.01}
              value={props.selectedOverlay.opacity}
              onChange={(e) => props.onOverlayOpacity(Number(e.target.value))}
            />
          </div>
          <button className="danger" style={{ width: "100%", marginBottom: 10 }} onClick={props.onDeleteOverlay}>
            Remove this logo
          </button>
        </>
      )}
      <button className="primary" style={{ width: "100%", marginBottom: 8 }} onClick={props.onApply}>
        Apply watermark
      </button>
      <button className="ghost" style={{ width: "100%" }} onClick={props.onApplyAll}>
        Apply to all photos
      </button>
    </div>
  );
}

import type { AppSettings, BrushType, CutTool, FitMode, LibraryItem } from "../../types";
import { BrushControls } from "../../ui/BrushControls";
import { LibraryGrid } from "../../ui/LibraryGrid";

export type { BgView, CutTool } from "../../types";

type LibraryProps = {
  items: LibraryItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onMatting: () => void;
  hasCutout: boolean;
  bgModel: AppSettings["bg_model"];
  onBgModel: (model: AppSettings["bg_model"]) => void;
  recommend: "u2netp" | "isnet-general-use";
  sharpReady: boolean;
};

type ToolsProps = {
  fit: FitMode;
  onFit: (fit: FitMode) => void;
  scale: number;
  onScale: (n: number) => void;
  rotation: number;
  onRotation: (n: number) => void;
  flipH: boolean;
  flipV: boolean;
  onFlipH: () => void;
  onFlipV: () => void;
  hasCutout: boolean;
  canPlace: boolean;
  cutTool: CutTool;
  onCutTool: (tool: CutTool) => void;
  brushType: BrushType;
  onBrushType: (type: BrushType) => void;
  brushSize: number;
  onBrushSize: (n: number) => void;
  hardness: number;
  onHardness: (n: number) => void;
};

export function BackgroundLibrary(props: LibraryProps) {
  const picked =
    props.bgModel === "auto"
      ? props.recommend
      : props.bgModel === "isnet-general-use"
        ? "isnet-general-use"
        : "u2netp";

  return (
    <div>
      <h3>Background</h3>
      <p className="hint">Pick a scene. It will not cover the photo until you tap Show background.</p>
      <div className="field">
        <span>Cut-out quality</span>
        <div className="segment">
          <button
            className={picked === "u2netp" ? "active" : ""}
            onClick={() => props.onBgModel("u2netp")}
          >
            Faster
            {props.recommend === "u2netp" ? " · suggested" : ""}
          </button>
          <button
            className={picked === "isnet-general-use" ? "active" : ""}
            onClick={() => props.onBgModel("isnet-general-use")}
          >
            Sharper
            {props.recommend === "isnet-general-use" ? " · suggested" : ""}
          </button>
        </div>
        <p className="hint">
          {picked === "isnet-general-use"
            ? props.sharpReady
              ? "Sharper edges. Already on this computer, works offline."
              : "Sharper edges. The first time may download a larger tool, then it works offline."
            : "Smaller tool. Good on slower computers."}
        </p>
      </div>
      <button className="primary" style={{ width: "100%", marginBottom: 10 }} onClick={props.onMatting}>
        {props.hasCutout ? "Cut out again" : "Remove background"}
      </button>
      <div className="row">
        <button className="ghost" onClick={props.onAdd}>
          Add backgrounds
        </button>
      </div>
      <LibraryGrid items={props.items} selectedId={props.selectedId} onSelect={props.onSelect} />
    </div>
  );
}

export function BackgroundTools(props: ToolsProps) {
  const paintOff = props.cutTool === "move" || !props.hasCutout;
  return (
    <div>
      <h3>Tools</h3>
      <div className="field">
        <span>Pointer</span>
        <div className="segment">
          <button
            className={props.cutTool === "move" ? "active" : ""}
            onClick={() => props.onCutTool("move")}
          >
            Move
          </button>
          <button
            className={props.cutTool === "erase" ? "active" : ""}
            disabled={!props.hasCutout}
            onClick={() => props.onCutTool("erase")}
          >
            Erase
          </button>
          <button
            className={props.cutTool === "restore" ? "active" : ""}
            disabled={!props.hasCutout}
            onClick={() => props.onCutTool("restore")}
          >
            Restore
          </button>
        </div>
        <p className="hint">
          {!props.hasCutout
            ? "Remove the background first, then erase leftover bits."
            : props.cutTool === "move"
              ? "Drag the product on the scene. Pick Erase to wipe leftover bits."
              : props.cutTool === "restore"
                ? "Paint to bring back parts that were cut too much."
                : "Paint leftover bits on the product. They show on white."}
        </p>
      </div>
      <BrushControls
        brushType={props.brushType}
        onBrushType={props.onBrushType}
        brushSize={props.brushSize}
        onBrushSize={props.onBrushSize}
        hardness={props.hardness}
        onHardness={props.onHardness}
        sizeMin={16}
        sizeMax={400}
        disabled={paintOff}
      />
      <div className="segment">
        <button
          className={props.fit === "contain" ? "active" : ""}
          onClick={() => props.onFit("contain")}
          disabled={!props.canPlace}
        >
          Fit
        </button>
        <button
          className={props.fit === "cover" ? "active" : ""}
          onClick={() => props.onFit("cover")}
          disabled={!props.canPlace}
        >
          Fill
        </button>
      </div>
      <div className="field">
        <span>Photo size</span>
        <input
          type="range"
          min={40}
          max={220}
          value={Math.round(props.scale * 100)}
          disabled={!props.canPlace}
          onChange={(e) => props.onScale(Number(e.target.value) / 100)}
        />
      </div>
      <div className="field">
        <span>Turn</span>
        <input
          type="range"
          min={-180}
          max={180}
          value={props.rotation}
          disabled={!props.canPlace}
          onChange={(e) => props.onRotation(Number(e.target.value))}
        />
      </div>
      <div className="segment">
        <button className={props.flipH ? "active" : ""} onClick={props.onFlipH} disabled={!props.canPlace}>
          Flip left-right
        </button>
        <button className={props.flipV ? "active" : ""} onClick={props.onFlipV} disabled={!props.canPlace}>
          Flip up-down
        </button>
      </div>
    </div>
  );
}

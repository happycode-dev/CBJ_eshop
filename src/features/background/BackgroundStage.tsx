import { BackgroundPreview } from "./BackgroundPreview";
import { EmptyStage } from "../../layout/EmptyStage";
import { PhotoStage } from "../../layout/PhotoStage";
import { jobInfo } from "../../jobs";
import type { EditorApi } from "../../hooks/useEditor";
import type { BackgroundApi } from "../../hooks/useBackground";

type Props = {
  editor: EditorApi;
  background: BackgroundApi;
  onAdd: () => void;
  onReset: () => void;
};

export function BackgroundStage({ editor, background, onAdd, onReset }: Props) {
  const { selected, selectedIndex, images, revs, backgrounds } = editor;
  if (!selected) {
    return (
      <EmptyStage
        title="Drop product photos here"
        action={
          <button className="primary" onClick={onAdd}>
            Add photos
          </button>
        }
      >
        <p>{jobInfo("background").empty}</p>
      </EmptyStage>
    );
  }
  return (
    <PhotoStage
      selectedIndex={selectedIndex}
      count={images.length}
      onPrev={editor.goPrevPhoto}
      onNext={editor.goNextPhoto}
    >
      <BackgroundPreview
        image={selected}
        cacheKey={revs[selected.id] || 0}
        cutoutPath={background.cutouts[selected.id] || null}
        background={backgrounds.find((b) => b.id === background.bgId) || null}
        fit={background.fit}
        offsetX={background.bgPlace.offsetX}
        offsetY={background.bgPlace.offsetY}
        scale={background.bgPlace.scale}
        rotation={background.bgPlace.rotation}
        flipH={background.bgPlace.flipH}
        flipV={background.bgPlace.flipV}
        view={background.bgView}
        cutTool={background.cutTool}
        brushType={background.brushType}
        brushSize={background.cutBrushSize}
        hardness={background.hardness}
        onMove={(x, y) => background.patchBgPlace({ offsetX: x, offsetY: y })}
        onStrokeCommit={(mask, kind) => void background.commitCutoutStroke(mask, kind)}
      />
      {background.cutouts[selected.id] && (
        <button
          type="button"
          className="stage-bg-toggle"
          disabled={!background.bgId}
          onClick={() =>
            background.setBgView(background.bgView === "scene" ? "cutout" : "scene")
          }
          title={background.bgId ? "" : "Pick a background first"}
        >
          {background.bgView === "scene" ? "Hide background" : "Show background"}
        </button>
      )}
      <div className="stage-actions">
        <button type="button" className="ghost" onClick={onReset}>
          Reset
        </button>
        <button type="button" className="stage-apply" onClick={background.apply}>
          Apply
        </button>
      </div>
    </PhotoStage>
  );
}

import { BlurCanvas } from "./BlurCanvas";
import { EmptyStage } from "../../layout/EmptyStage";
import { PhotoStage } from "../../layout/PhotoStage";
import type { EditorApi } from "../../hooks/useEditor";
import type { HideTextApi } from "../../hooks/useHideText";

type Props = {
  editor: EditorApi;
  hideText: HideTextApi;
  onAdd: () => void;
  onReset: () => void;
};

export function HideTextStage({ editor, hideText, onAdd, onReset }: Props) {
  const { selected, selectedIndex, images, revs } = editor;
  if (!selected) {
    return (
      <EmptyStage
        title="Drop product photos here"
        action={
          <button className="primary" disabled={!hideText.blurMode} onClick={onAdd}>
            Add photos
          </button>
        }
      >
        <p>Choose how you want to hide text, then add photos.</p>
        <div className="blur-mode-pick">
          <button
            className={hideText.blurMode === "ai" ? "active" : ""}
            onClick={() => hideText.chooseBlurMode("ai")}
          >
            <strong>Automatic</strong>
            <span>We'll hide text when you add photos. Then you can fix anything it missed.</span>
          </button>
          <button
            className={hideText.blurMode === "manual" ? "active" : ""}
            onClick={() => hideText.chooseBlurMode("manual")}
          >
            <strong>Brush only</strong>
            <span>You paint over the text yourself.</span>
          </button>
        </div>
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
      <BlurCanvas
        ref={hideText.blurRef}
        image={selected}
        cacheKey={revs[selected.id] || 0}
        tool={hideText.tool}
        brushType={hideText.brushType}
        brushSize={hideText.brushSize}
        hardness={hideText.hardness}
        effect={hideText.effect}
        radius={hideText.radius}
        mosaicSize={hideText.mosaicSize}
        previewPath={hideText.previewPath}
        previewKey={hideText.previewKey}
        onStrokeCommit={(mask, kind) => void hideText.commitStroke(mask, kind)}
      />
      <div className="stage-actions">
        <button type="button" className="ghost" onClick={onReset}>
          Reset
        </button>
        <button type="button" className="stage-apply" onClick={hideText.apply}>
          Apply
        </button>
      </div>
    </PhotoStage>
  );
}

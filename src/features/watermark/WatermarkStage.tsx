import { WatermarkCanvas } from "./WatermarkCanvas";
import { EmptyStage } from "../../layout/EmptyStage";
import { PhotoStage } from "../../layout/PhotoStage";
import { jobInfo } from "../../jobs";
import type { EditorApi } from "../../hooks/useEditor";
import type { WatermarkApi } from "../../hooks/useWatermark";

type Props = {
  editor: EditorApi;
  watermark: WatermarkApi;
  onAdd: () => void;
};

export function WatermarkStage({ editor, watermark, onAdd }: Props) {
  const { selected, selectedIndex, images, revs } = editor;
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
        <p>{jobInfo("watermark").empty}</p>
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
      <WatermarkCanvas
        image={selected}
        cacheKey={revs[selected.id] || 0}
        text={watermark.wmText}
        pattern={watermark.pattern}
        fontSize={watermark.fontSize}
        color={watermark.color}
        opacity={watermark.opacity}
        rotation={watermark.rotation}
        spacing={watermark.spacing}
        stamps={watermark.selectedOverlays}
        onStampsChange={(next) =>
          watermark.setOverlays((prev) => ({ ...prev, [selected.id]: next }))
        }
        onSelectStamp={watermark.setActiveOverlayId}
      />
    </PhotoStage>
  );
}

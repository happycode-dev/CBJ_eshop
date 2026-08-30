import type { Tab } from "../types";

type Props = {
  current: Tab;
  applied: number;
  total: number;
  onContinue: (job: Tab) => void;
  onSaveAndFinish: () => void;
  onKeepEditing: () => void;
};

export function NextJobDialog({
  current,
  applied,
  total,
  onContinue,
  onSaveAndFinish,
  onKeepEditing,
}: Props) {
  return (
    <div className="modal-back" onClick={onKeepEditing}>
      <div className="modal next-job-modal" onClick={(e) => e.stopPropagation()}>
        <h3 style={{ marginTop: 0 }}>What's next?</h3>
        <p className="hint">
          {applied} of {total} photos are ready. The next job uses only those. Or save them now.
        </p>
        <div className="next-job-actions">
          {current !== "background" && (
            <button className="primary" onClick={() => onContinue("background")}>
              Replace background
            </button>
          )}
          {current !== "watermark" && (
            <button className="primary" onClick={() => onContinue("watermark")}>
              Add watermark
            </button>
          )}
          <button className="ghost" onClick={onSaveAndFinish}>
            Save and finish
          </button>
          <button className="ghost" onClick={onKeepEditing}>
            Keep editing
          </button>
        </div>
      </div>
    </div>
  );
}

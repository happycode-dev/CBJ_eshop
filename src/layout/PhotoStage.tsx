import type { ReactNode } from "react";

type Props = {
  selectedIndex: number;
  count: number;
  onPrev: () => void;
  onNext: () => void;
  children: ReactNode;
};

export function PhotoStage({ selectedIndex, count, onPrev, onNext, children }: Props) {
  return (
    <div className="stage-photo">
      <button
        type="button"
        className="nav-fab"
        disabled={selectedIndex <= 0}
        onClick={onPrev}
        aria-label="Previous photo"
      >
        ‹
      </button>
      <div className="stage-photo-main">{children}</div>
      <button
        type="button"
        className="nav-fab"
        disabled={selectedIndex < 0 || selectedIndex >= count - 1}
        onClick={onNext}
        aria-label="Next photo"
      >
        ›
      </button>
    </div>
  );
}

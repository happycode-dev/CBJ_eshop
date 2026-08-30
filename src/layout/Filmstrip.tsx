import type { MutableRefObject, Ref } from "react";
import { fileUrl } from "../lib/api";
import type { ImageItem } from "../types";

type Props = {
  images: ImageItem[];
  selectedId: string | null;
  appliedIds: string[];
  revs: Record<string, number>;
  filmstripRef: Ref<HTMLDivElement>;
  filmItemRefs: MutableRefObject<Record<string, HTMLButtonElement | null>>;
  onSelect: (id: string) => void;
  onAdd: () => void;
};

export function Filmstrip({
  images,
  selectedId,
  appliedIds,
  revs,
  filmstripRef,
  filmItemRefs,
  onSelect,
  onAdd,
}: Props) {
  return (
    <aside className="filmstrip">
      <div className="filmstrip-label">
        <strong>
          {appliedIds.length}/{images.length || 0}
        </strong>
        <span>done</span>
      </div>
      <div className="filmstrip-track" ref={filmstripRef}>
        {images.length === 0 ? (
          <p className="filmstrip-empty">Add photos to check them here</p>
        ) : (
          images.map((img) => (
            <button
              key={img.id}
              type="button"
              className={`film-item ${img.id === selectedId ? "selected" : ""} ${
                appliedIds.includes(img.id) ? "applied" : ""
              }`}
              onClick={() => onSelect(img.id)}
              ref={(el) => {
                filmItemRefs.current[img.id] = el;
              }}
              title={img.name}
            >
              <span className="film-thumb">
                {img.edited && <span className="badge" />}
                <img src={fileUrl(img.thumb, `${img.id}-${revs[img.id] || 0}`)} alt="" />
              </span>
            </button>
          ))
        )}
        <button type="button" className="film-add" onClick={onAdd} title="Add photos">
          +
        </button>
      </div>
    </aside>
  );
}

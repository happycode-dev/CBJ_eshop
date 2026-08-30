import { fileUrl } from "../lib/api";
import type { LibraryItem } from "../types";

type Props = {
  items: LibraryItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
};

export function LibraryGrid({ items, selectedId, onSelect }: Props) {
  return (
    <div className="grid-lib">
      {items.map((item) => (
        <button
          key={item.id}
          className={selectedId === item.id ? "selected" : ""}
          onClick={() => onSelect(item.id)}
          title={item.name}
        >
          <img src={fileUrl(item.path, item.id)} alt="" />
        </button>
      ))}
    </div>
  );
}

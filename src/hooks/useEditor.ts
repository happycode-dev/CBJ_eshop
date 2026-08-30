import { useEffect, useRef, useState } from "react";
import { api, touch } from "../lib/api";
import type { ImageItem, LibraryItem, ModelsStatus, Tab } from "../types";
import type { BusyApi } from "./useBusy";

export function useEditor(pythonReady: boolean, busy: BusyApi) {
  const [images, setImages] = useState<ImageItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab | null>(null);
  const [nextOpen, setNextOpen] = useState(false);
  const [revs, setRevs] = useState<Record<string, number>>({});
  const [appliedIds, setAppliedIds] = useState<string[]>([]);
  const [backgrounds, setBackgrounds] = useState<LibraryItem[]>([]);
  const [stampsLib, setStampsLib] = useState<LibraryItem[]>([]);
  const [modelsInfo, setModelsInfo] = useState<ModelsStatus | null>(null);
  const filmstripRef = useRef<HTMLDivElement>(null);
  const filmItemRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const selected = images.find((img) => img.id === selectedId) || null;
  const selectedIndex = selected ? images.findIndex((img) => img.id === selected.id) : -1;
  const appliedCount = appliedIds.length;

  const bump = (id: string) => {
    touch(id);
    setRevs((prev) => ({ ...prev, [id]: Date.now() }));
  };

  const replaceImages = (updated: ImageItem[]) => {
    setImages((prev) => {
      const map = new Map(updated.map((item) => [item.id, item]));
      return prev.map((item) => map.get(item.id) || item);
    });
    updated.forEach((item) => bump(item.id));
  };

  const loadLibraries = async () => {
    const [bgs, stamps] = await Promise.all([api.library("backgrounds"), api.library("stamps")]);
    setBackgrounds(bgs.items);
    setStampsLib(stamps.items);
  };

  const clearPhotos = () => {
    setImages([]);
    setSelectedId(null);
    setRevs({});
    setAppliedIds([]);
    setNextOpen(false);
  };

  const resetWork = async () => {
    await api.freshSession();
    clearPhotos();
    await loadLibraries();
  };

  useEffect(() => {
    if (!pythonReady) return;
    setTab(null);
    busy.setError("");
    busy.setMessage("");
    clearPhotos();
    setBackgrounds([]);
    setStampsLib([]);
    api.library("backgrounds").then((res) => setBackgrounds(res.items));
    api.library("stamps").then((res) => setStampsLib(res.items));
    api.modelsStatus().then(setModelsInfo).catch(() => undefined);
  }, [pythonReady]);

  useEffect(() => {
    filmItemRefs.current[selectedId || ""]?.scrollIntoView({
      behavior: "smooth",
      inline: "center",
      block: "nearest",
    });
  }, [selectedId]);

  useEffect(() => {
    const el = filmstripRef.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      event.preventDefault();
      el.scrollLeft += event.deltaY;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [tab]);

  const goPrevPhoto = () => {
    if (selectedIndex > 0) setSelectedId(images[selectedIndex - 1].id);
  };

  const goNextPhoto = () => {
    if (selectedIndex >= 0 && selectedIndex < images.length - 1) {
      setSelectedId(images[selectedIndex + 1].id);
    }
  };

  const importPhotos = async (paths?: string[]) => {
    const picked = paths || (await window.api.openImages());
    if (!picked.length) return [] as ImageItem[];
    const res = await api.importImages(picked);
    setImages((prev) => [...prev, ...res.images]);
    setSelectedId((id) => id || res.images[0]?.id || null);
    return res.images;
  };

  const finishApply = (ids: string[]) => {
    const nextIds = [...appliedIds];
    for (const id of ids) {
      if (!nextIds.includes(id)) nextIds.push(id);
    }
    setAppliedIds(nextIds);
    const applied = new Set(nextIds);
    const remaining = images.filter((img) => !applied.has(img.id));
    if (!remaining.length) {
      busy.setMessage("");
      return nextIds;
    }
    const currentIdx = images.findIndex((img) => img.id === (ids[ids.length - 1] || selectedId));
    const next = images.slice(currentIdx + 1).find((img) => !applied.has(img.id)) || remaining[0];
    setSelectedId(next.id);
    busy.setMessage("");
    return nextIds;
  };

  const markApplied = (id: string) => {
    const ids = appliedIds.includes(id) ? appliedIds : [...appliedIds, id];
    setAppliedIds(ids);
    return ids;
  };

  const keepAppliedAndSwitch = async (next: Tab) => {
    const keep = new Set(appliedIds);
    for (const img of images) {
      if (!keep.has(img.id)) await api.deleteImage(img.id);
    }
    const kept = images.filter((img) => keep.has(img.id));
    setImages(kept);
    setSelectedId(kept[0]?.id || null);
    setAppliedIds([]);
    setNextOpen(false);
    setTab(next);
    return kept.length;
  };

  return {
    images,
    selected,
    selectedId,
    selectedIndex,
    setSelectedId,
    tab,
    setTab,
    nextOpen,
    setNextOpen,
    revs,
    appliedIds,
    setAppliedIds,
    appliedCount,
    backgrounds,
    setBackgrounds,
    stampsLib,
    setStampsLib,
    modelsInfo,
    filmstripRef,
    filmItemRefs,
    bump,
    replaceImages,
    resetWork,
    clearPhotos,
    loadLibraries,
    goPrevPhoto,
    goNextPhoto,
    importPhotos,
    finishApply,
    markApplied,
    keepAppliedAndSwitch,
  };
}

export type EditorApi = ReturnType<typeof useEditor>;

import { useEffect } from "react";
import { api } from "./lib/api";
import { JobHome } from "./features/home/JobHome";
import { HideTextStage } from "./features/hide-text/HideTextStage";
import { BlurPanel } from "./features/hide-text/BlurPanel";
import { BackgroundStage } from "./features/background/BackgroundStage";
import { BackgroundLibrary, BackgroundTools } from "./features/background/BackgroundPanel";
import { WatermarkStage } from "./features/watermark/WatermarkStage";
import { WatermarkPanel } from "./features/watermark/WatermarkPanel";
import { BootScreen } from "./layout/BootScreen";
import { TopBar } from "./layout/TopBar";
import { Filmstrip } from "./layout/Filmstrip";
import { StatusBar } from "./layout/StatusBar";
import { NextJobDialog } from "./layout/NextJobDialog";
import { useBusy } from "./hooks/useBusy";
import { usePython } from "./hooks/usePython";
import { useSettings } from "./hooks/useSettings";
import { useEditor } from "./hooks/useEditor";
import { useHideText } from "./hooks/useHideText";
import { useBackground } from "./hooks/useBackground";
import { useWatermark } from "./hooks/useWatermark";
import { jobInfo } from "./jobs";
import type { Tab } from "./types";

export default function App() {
  const python = usePython();
  const busy = useBusy();
  const { settings, saveSettings } = useSettings(python.status === "ready", busy.setError);
  const editor = useEditor(python.status === "ready", busy);
  const hideText = useHideText(editor, settings, busy);
  const backgroundJob = useBackground(editor, settings, busy);
  const watermark = useWatermark(editor, busy);
  const { tab, selected } = editor;

  useEffect(() => {
    hideText.onPhotoChange();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor.selectedId]);

  useEffect(() => {
    if (python.status !== "ready") return;
    hideText.reset();
    backgroundJob.reset();
    watermark.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [python.status]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (tab === "blur") {
        if (e.key === "[") hideText.setBrushSize((n) => Math.max(8, n - 4));
        if (e.key === "]") hideText.setBrushSize((n) => Math.min(220, n + 4));
        if (e.key === "b") hideText.setTool("brush");
        if (e.key === "e") hideText.setTool("eraser");
        if (e.key === "z" && (e.ctrlKey || e.metaKey)) hideText.undoHide();
      }
      if (tab === "background") {
        if (e.key === "[") backgroundJob.setCutBrushSize((n) => Math.max(16, n - 12));
        if (e.key === "]") backgroundJob.setCutBrushSize((n) => Math.min(400, n + 12));
        if (e.key === "v" || e.key === "m") backgroundJob.setCutTool("move");
        if (e.key === "e") backgroundJob.setCutTool("erase");
        if (e.key === "r") backgroundJob.setCutTool("restore");
      }
      if (!tab) return;
      if (e.key === "ArrowDown" || e.key === "ArrowRight") editor.goNextPhoto();
      if (e.key === "ArrowUp" || e.key === "ArrowLeft") editor.goPrevPhoto();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const resetJobs = () => {
    hideText.reset();
    backgroundJob.reset();
    watermark.reset();
  };

  const goHome = () => {
    void busy.run("Going back…", async () => {
      await editor.resetWork();
      resetJobs();
      editor.setTab(null);
    });
  };

  const startJobFromHome = (next: Tab) => {
    void busy.run("Opening…", async () => {
      await editor.resetWork();
      resetJobs();
      editor.setTab(next);
    });
  };

  const continueJob = (next: Tab) => {
    void busy.run("Continuing…", async () => {
      const count = await editor.keepAppliedAndSwitch(next);
      hideText.resetForContinue();
      backgroundJob.resetForContinue();
      watermark.resetForContinue();
      busy.setMessage(`Continuing with ${count} ready photo(s).`);
    });
  };

  const saveAndFinish = () => {
    const toSave = editor.images.filter((img) => editor.appliedIds.includes(img.id));
    const list = toSave.length ? toSave : editor.images;
    if (!list.length) {
      void goHome();
      return;
    }
    void busy.run("Saving…", async () => {
      if (list.length === 1) {
        const dest = await window.api.chooseSaveFile(list[0].name.replace(/\.[^.]+$/, ".jpg"));
        if (!dest) return;
        await api.exportImages({
          image_id: list[0].id,
          dest,
          jpeg_quality: settings.jpeg_quality,
        });
      } else {
        const dest = await window.api.chooseExportDir();
        if (!dest) return;
        await api.exportImages({
          dest,
          image_ids: list.map((img) => img.id),
          jpeg_quality: settings.jpeg_quality,
        });
      }
      await editor.resetWork();
      resetJobs();
      editor.setTab(null);
    });
  };

  const addImages = async (paths?: string[]) => {
    if (tab === "blur" && !hideText.blurMode) {
      busy.setError("Choose Automatic or Brush only first.");
      return;
    }
    const picked = paths || (await window.api.openImages());
    if (!picked.length) return;
    await busy.run("Adding photos…", async () => {
      const added = await editor.importPhotos(picked);
      if (!added.length) return;
      if (tab === "blur" && hideText.blurMode === "ai") {
        const found = await hideText.processAiQueue(added);
        busy.setMessage(
          found
            ? `Text was hidden on ${added.length} photo(s). Check each one and paint over anything still showing.`
            : "No text was found. Paint over anything you still want to hide."
        );
      }
      if (tab === "background") {
        busy.setMessage("Remove the background on this photo, then pick a scene and tap Apply.");
      }
    });
  };

  const resetPhoto = () => {
    if (!selected) return;
    void busy.run("Resetting…", async () => {
      const item = await api.resetImage(selected.id);
      editor.replaceImages([item]);
      hideText.onResetPhoto(selected.id);
      backgroundJob.onResetPhoto(selected.id);
      editor.setAppliedIds((prev) => prev.filter((id) => id !== selected.id));
      busy.setMessage(tab === "blur" || tab === "background" ? "Original photo restored." : "");
    });
  };

  const finishJob = () => {
    const open = (ids: string[]) => {
      if (!ids.length) {
        busy.setError("Tap Apply on at least one photo first.");
        return;
      }
      busy.setError("");
      editor.setNextOpen(true);
    };
    if (tab === "blur" && selected && (hideText.hideByImageRef.current[selected.id]?.layers || []).length) {
      void busy.run("Saving…", async () => {
        const ids = await hideText.commitPending();
        open(ids || []);
      });
      return;
    }
    if (tab === "background" && selected && backgroundJob.bgId) {
      void busy.run("Saving…", async () => {
        const ids = await backgroundJob.commitPending();
        open(ids || []);
      });
      return;
    }
    open(editor.appliedIds);
  };

  const onDrop = async (event: React.DragEvent) => {
    event.preventDefault();
    if (!tab) return;
    const files = [...event.dataTransfer.files];
    const pngs = files.filter((f) => f.name.toLowerCase().endsWith(".png"));
    const photos = files.filter((f) => /\.(png|jpe?g|webp|bmp)$/i.test(f.name));
    if (tab === "watermark" && pngs.length && selected) {
      const paths = pngs.map((f) => window.api.getPathForFile(f));
      const res = await api.importLibrary("stamps", paths);
      editor.setStampsLib((prev) => [...prev, ...res.items]);
      if (res.items[0]) {
        watermark.setSelectedStampId(res.items[0].id);
        await watermark.placePng(res.items[0]);
      }
      return;
    }
    if (photos.length) {
      await addImages(photos.map((f) => window.api.getPathForFile(f)));
    }
  };

  if (python.status !== "ready") {
    return <BootScreen error={python.status === "error" ? python.error : undefined} />;
  }

  const jobLabel =
    tab &&
    `${jobInfo(tab).title}${
      tab === "blur" && hideText.blurMode
        ? hideText.blurMode === "ai"
          ? " · Automatic"
          : " · Brush only"
        : ""
    }`;

  return (
    <div className="app" onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
      <TopBar
        tab={tab}
        jobLabel={jobLabel || undefined}
        theme={settings.theme}
        onTheme={(theme) => saveSettings({ theme })}
        onHome={() => void goHome()}
        onFinish={finishJob}
      />
      {!tab ? (
        <JobHome onPick={startJobFromHome} />
      ) : (
        <div className={`workspace ${tab === "background" ? "workspace-bg" : ""}`}>
          {tab === "background" && (
            <aside className="side side-lib">
              <BackgroundLibrary
                items={editor.backgrounds}
                selectedId={backgroundJob.bgId}
                onSelect={(id) => {
                  backgroundJob.setBgId(id);
                  busy.setMessage(
                    "Scene picked. Keep erasing leftover bits, or tap Show background to preview."
                  );
                }}
                onAdd={async () => {
                  const paths = await window.api.openBackgrounds();
                  if (!paths.length) return;
                  const res = await api.importLibrary("backgrounds", paths);
                  editor.setBackgrounds((prev) => [...prev, ...res.items]);
                  if (res.items[0]) {
                    backgroundJob.setBgId(res.items[0].id);
                    busy.setMessage(
                      "Scene picked. Keep erasing leftover bits, or tap Show background to preview."
                    );
                  }
                }}
                onMatting={backgroundJob.removeBackground}
                hasCutout={backgroundJob.hasCutout}
                bgModel={settings.bg_model}
                onBgModel={(model) => saveSettings({ bg_model: model })}
                recommend={
                  editor.modelsInfo?.background.machine?.recommend === "isnet-general-use"
                    ? "isnet-general-use"
                    : "u2netp"
                }
                sharpReady={Boolean(editor.modelsInfo?.background["isnet-general-use"])}
              />
            </aside>
          )}
          <section className="stage-wrap">
            {tab === "blur" && (
              <HideTextStage editor={editor} hideText={hideText} onAdd={() => void addImages()} onReset={resetPhoto} />
            )}
            {tab === "background" && (
              <BackgroundStage
                editor={editor}
                background={backgroundJob}
                onAdd={() => void addImages()}
                onReset={resetPhoto}
              />
            )}
            {tab === "watermark" && (
              <WatermarkStage editor={editor} watermark={watermark} onAdd={() => void addImages()} />
            )}
            {busy.busy && (
              <div className="overlay">
                <div className="spinner" />
                <div>{busy.busy}</div>
              </div>
            )}
          </section>
          <Filmstrip
            images={editor.images}
            selectedId={editor.selectedId}
            appliedIds={editor.appliedIds}
            revs={editor.revs}
            filmstripRef={editor.filmstripRef}
            filmItemRefs={editor.filmItemRefs}
            onSelect={editor.setSelectedId}
            onAdd={() => void addImages()}
          />
          <aside className={`side ${tab === "background" ? "side-tools" : ""}`}>
            {tab === "blur" && !hideText.blurMode && (
              <div>
                <h3>Hide text</h3>
                <p className="hint">Choose Automatic or Brush only first, then add photos.</p>
              </div>
            )}
            {tab === "blur" && hideText.blurMode && (
              <BlurPanel
                mode={hideText.blurMode}
                tool={hideText.tool}
                onTool={hideText.setTool}
                brushType={hideText.brushType}
                onBrushType={hideText.setBrushType}
                brushSize={hideText.brushSize}
                onBrushSize={hideText.setBrushSize}
                hardness={hideText.hardness}
                onHardness={hideText.setHardness}
                effect={hideText.effect}
                onEffect={hideText.setEffect}
                radius={hideText.radius}
                onRadius={hideText.setRadius}
                mosaicSize={hideText.mosaicSize}
                onMosaicSize={hideText.setMosaicSize}
                strokeCount={hideText.hideLayers.length}
                onClear={hideText.clearHide}
                onUndo={hideText.undoHide}
              />
            )}
            {tab === "background" && (
              <BackgroundTools
                fit={backgroundJob.fit}
                onFit={backgroundJob.setFit}
                scale={backgroundJob.bgPlace.scale}
                onScale={(n) => backgroundJob.patchBgPlace({ scale: n })}
                rotation={backgroundJob.bgPlace.rotation}
                onRotation={(n) => backgroundJob.patchBgPlace({ rotation: n })}
                flipH={backgroundJob.bgPlace.flipH}
                flipV={backgroundJob.bgPlace.flipV}
                onFlipH={() => backgroundJob.patchBgPlace({ flipH: !backgroundJob.bgPlace.flipH })}
                onFlipV={() => backgroundJob.patchBgPlace({ flipV: !backgroundJob.bgPlace.flipV })}
                hasCutout={backgroundJob.hasCutout}
                canPlace={Boolean(selected && backgroundJob.hasCutout && backgroundJob.bgId)}
                cutTool={backgroundJob.cutTool}
                onCutTool={backgroundJob.setCutTool}
                brushType={backgroundJob.brushType}
                onBrushType={backgroundJob.setBrushType}
                brushSize={backgroundJob.cutBrushSize}
                onBrushSize={backgroundJob.setCutBrushSize}
                hardness={backgroundJob.hardness}
                onHardness={backgroundJob.setHardness}
              />
            )}
            {tab === "watermark" && (
              <WatermarkPanel
                text={watermark.wmText}
                onText={watermark.setWmText}
                pattern={watermark.pattern}
                onPattern={watermark.setPattern}
                fontSize={watermark.fontSize}
                onFontSize={watermark.setFontSize}
                color={watermark.color}
                onColor={watermark.setColor}
                opacity={watermark.opacity}
                onOpacity={watermark.setOpacity}
                rotation={watermark.rotation}
                onRotation={watermark.setRotation}
                spacing={watermark.spacing}
                onSpacing={watermark.setSpacing}
                stampsLib={editor.stampsLib}
                selectedStampId={watermark.selectedStampId}
                onSelectStamp={watermark.setSelectedStampId}
                onAddPng={async () => {
                  const paths = await window.api.openPng();
                  if (!paths.length) return;
                  const res = await api.importLibrary("stamps", paths);
                  editor.setStampsLib((prev) => [...prev, ...res.items]);
                  if (res.items[0]) watermark.setSelectedStampId(res.items[0].id);
                }}
                onPlacePng={() => void watermark.placePng()}
                selectedOverlay={watermark.selectedOverlay}
                onOverlayOpacity={(n) => {
                  if (!selected || !watermark.selectedOverlay) return;
                  watermark.setOverlays((prev) => ({
                    ...prev,
                    [selected.id]: (prev[selected.id] || []).map((s) =>
                      s.id === watermark.selectedOverlay!.id ? { ...s, opacity: n } : s
                    ),
                  }));
                }}
                onDeleteOverlay={() => {
                  if (!selected || !watermark.selectedOverlay) return;
                  const overlayId = watermark.selectedOverlay.id;
                  watermark.setOverlays((prev) => ({
                    ...prev,
                    [selected.id]: (prev[selected.id] || []).filter((s) => s.id !== overlayId),
                  }));
                }}
                onApply={() => watermark.apply(false)}
                onApplyAll={() => watermark.apply(true)}
              />
            )}
            <StatusBar error={busy.error} message={busy.message} />
          </aside>
        </div>
      )}
      {editor.nextOpen && tab && (
        <NextJobDialog
          current={tab}
          applied={editor.appliedCount}
          total={editor.images.length}
          onContinue={continueJob}
          onSaveAndFinish={saveAndFinish}
          onKeepEditing={() => editor.setNextOpen(false)}
        />
      )}
    </div>
  );
}

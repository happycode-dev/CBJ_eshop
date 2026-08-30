# Product Photo Editor

Desktop app for batch-editing product photos: hide labels and logos, replace backgrounds, and add text or PNG watermarks. It is a Windows Electron shell with a React UI and a local Python (FastAPI) backend that does the image work.

The UI never edits pixels itself. Canvas tools (Konva) collect masks and placements; Python applies OCR, inpainting, rembg cut-outs, compositing, watermarks, and export.

---

## 1. Project overview

### How a session works

1. Electron starts, picks a free local port, and launches the Python backend on `127.0.0.1`.
2. The boot screen waits until `GET /health` succeeds.
3. The home screen asks which **job** to run. Only one job is open at a time.
4. You add photos (file dialog or drag-and-drop). Copies live in a session folder; originals on disk are not overwritten until you export.
5. You edit, then **Apply**. Applied photos are marked in the filmstrip.
6. **Finish** opens a dialog: continue to another job with only the applied photos, save and quit, or keep editing.
7. Going home or starting a new job wipes the current photo session. Background and logo libraries stay.

Supported photo formats: JPEG, PNG, WebP, BMP. Working copies are stored as PNG so transparency survives cut-outs.

### Architecture

| Layer | Role |
| --- | --- |
| `electron/` | Window, native dialogs, spawn Python, IPC to the renderer |
| `src/` | React UI, job screens, Konva canvases, HTTP client |
| `python/` | FastAPI app: session files, OCR, blur, rembg, watermark, export |

Communication: the renderer talks to Python over HTTP (`src/lib/api.ts`). File dialogs and the backend port go through Electron IPC (`electron/preload.ts`). The backend only serves files under its data directory (`python/http_util.py`).

### Shared chrome (every job)

- **Top bar** (`src/layout/TopBar.tsx`): app name, Back to jobs, current job label, Finish. Theme toggle is on the home screen only.
- **Filmstrip** (`src/layout/Filmstrip.tsx`): all photos in the session, add more, select one. Horizontal mouse-wheel scroll. Arrow keys move between photos.
- **Status bar** (`src/layout/StatusBar.tsx`): errors and short hints.
- **Busy overlay**: blocks the stage while a long Python call runs.
- **Next job dialog** (`src/layout/NextJobDialog.tsx`): after Finish, continue to another job, save, or keep editing. Continuing deletes photos you did not Apply.

Jobs are listed in `src/jobs.ts`. Routing of the three workspaces is in `src/App.tsx`.

---

### Job 1 — Hide text

**What it is for.** Cover SKUs, prices, watermarks, and logos on product shots so listings can be reused.

**Entry.** Home → Hide text. You must pick **Automatic** or **Brush only** before photos can be added (`src/App.tsx` `addImages`).

**Automatic mode**

- Each new photo is sent to `POST /blur/detect`.
- RapidOCR (ONNX, detection only) finds text boxes. Threshold and padding come from settings (`text_threshold` default `0.58`, `box_padding` default `2`).
- A mask is built from the boxes. Hardware profile (`python/services/hardware.py`) can upscale small text, run CLAHE, and optionally invert for light-on-dark text.
- The mask is filled with the **auto** hide pipeline (inpaint / texture mix depending on region size).
- If nothing is detected, the photo is left as-is and you can still paint.
- You can then paint extra coverage the same way as brush mode.

**Brush only**

- No OCR. You paint regions to hide, then optionally erase mistakes (restore from the current working image).

**Cover styles** (`python/services/blur.py`, UI in `src/features/hide-text/BlurPanel.tsx`)

| UI label | Internal id | Behavior |
| --- | --- | --- |
| Fill in smoothly | `inpaint` | OpenCV inpaint (NS on stronger PCs, Telea on light ones) |
| Match nearby area | `texture` | Clone nearby pixels into the mask |
| Pixelate | `mosaic` | Block size slider 4–48 |
| Soft blur | `gaussian` | Blur amount 2–60 |
| Strong blur | `box` | Box blur, same radius slider |

Each brush stroke is a PNG mask uploaded to `POST /blur/preview`. Results stack as preview layers so Undo / Clear work. **Finish** (or leaving with pending strokes) commits the last preview via `POST /blur/commit`, which becomes the working PNG.

**Brushes.** Round hard, round soft, square. Size 8–220 (`[` / `]`). Hardness slider. `B` brush, `E` eraser, `Ctrl+Z` undo. Implementation: `src/lib/brush.ts`, `src/features/hide-text/BlurCanvas.tsx`, `src/hooks/useHideText.ts`.

**Reset.** Restores that photo from the imported original and drops hide layers for it.

---

### Job 2 — Replace background

**What it is for.** Cut the product out and place it on a studio or lifestyle scene.

**Flow**

1. Add photos.
2. **Remove background** runs rembg on the working image (`POST /background/matting`) and stores an RGBA cut-out under the session `cutouts/` folder.
3. Refine the cut-out on canvas: **Move**, **Erase** leftover background, **Restore** missing product (`POST /background/refine`). Erase/restore send a brush mask; restore samples the original photo.
4. Import or pick a scene from the left library (`POST /library/backgrounds`). Scenes persist across sessions.
5. **Show background** previews the composite. Fit **contain** or **cover**; scale, rotate, flip, drag offset (`src/hooks/useBackground.ts`, `src/features/background/BackgroundStage.tsx`).
6. Apply writes `POST /background/composite` and replaces the working image. Apply-to-all composites every photo that already has a cut-out (and will matting others if needed).

**Models** (`python/services/background.py`)

| Setting | Model | Notes |
| --- | --- | --- |
| Faster | `u2netp` | ~4 MB ONNX, max side 640, good on weak PCs |
| Sharper | `isnet-general-use` | ~176 MB, max side 768, MD5-checked |
| Auto | hardware pick | Strong PC (GPU, or ≥12 GB RAM and ≥6 cores) → sharper if the file is already downloaded; otherwise faster |

Cut-out never starts a download mid-job. If the sharp model is selected but missing, the app falls back to `u2netp`. First-time download is via `POST /models/download` / rembg warmup.

**Shortcuts.** `[` `]` cut brush size 16–400. `V` / `M` move, `E` erase, `R` restore.

---

### Job 3 — Watermark

**What it is for.** Brand photos with repeated text, a PNG logo, or both.

**Text** (`python/services/watermark.py`)

- Patterns: diagonal repeat, tiled grid, center, corners, header, footer.
- Font size 12–120, color, opacity, rotation, spacing.
- Fonts tried in order: Arial, Segoe UI, DejaVu Sans, then Pillow default.
- Empty text is allowed if at least one PNG stamp is placed.

**PNG stamps**

- Library of PNGs only (`POST /library/stamps`), persisted like backgrounds.
- Place on the canvas; drag, scale, rotate, per-stamp opacity, delete (`src/features/watermark/WatermarkCanvas.tsx`).
- Dropping PNGs onto the watermark stage imports them as stamps.

**Apply / Apply all.** `POST /watermark/apply`. Apply all maps stamp positions from the current photo’s size onto other photos. Text and stamps are burned into the working PNG (not a live overlay after apply).

---

### Export, settings, models

**Export** (`python/routers/export.py`)

- One photo: save-file dialog, JPEG or PNG.
- Several: folder dialog, JPEG named from the original stem (`name.jpg`, `name_1.jpg`, …).
- Quality from settings (`jpeg_quality`, default 92).

**Settings** (`python/config.py`, `src/lib/defaults.ts`)

Stored as JSON in the data directory. Theme is also mirrored to `localStorage` key `ppe-theme` (`dark` / `white`).

**Model status.** `GET /models/status` reports OCR readiness, which rembg weights exist, and the hardware profile (cores, RAM, GPU, recommended model).

**Boot.** `src/layout/BootScreen.tsx` until Python is ready. If the backend dies, Electron shows an error box.

---

## 2. Environment setup and how to run

### Requirements

- Windows 10/11 x64 (packaging is Windows-only today).
- [Node.js](https://nodejs.org/) 18 or newer.
- [Python](https://www.python.org/) 3.10 or 3.11 (64-bit). 3.12 can work; rembg/onnxruntime are picky—if install fails, use 3.11.
- Git (optional), for cloning source. Do not commit `node_modules` or `python/.venv`.
- Internet for the **first** setup (`npm install`, `pip install`, electron-builder tools, AI models). After those are on disk, development, packing, and using the app can work offline.

Electron looks for `python/.venv/Scripts/python.exe`. If that file is missing it falls back to `python` on `PATH`.

### 2.1 First-time setup (online)

Clone or copy the **source** only (see `.gitignore`). From the project root:

```bash
npm install

python -m venv python/.venv
python/.venv/Scripts/python.exe -m pip install -U pip
python/.venv/Scripts/python.exe -m pip install -r python/requirements.txt
python/.venv/Scripts/python.exe -m pip install pyinstaller
```

`pyinstaller` is only required when you build an `.exe` / installer.

### 2.2 Run in development

```bash
npm run dev
```

This starts Vite on `http://127.0.0.1:5173` and opens the Electron window. Electron starts uvicorn (`app:app`) from the `python/` folder on a random local port and waits on `/health` (up to 60 seconds).

Keep the terminal open. Python logs are prefixed `[python]`.

The first time you use **Hide text** or **Replace background**, RapidOCR / rembg may download ONNX weights. After that, `npm run dev` works with no network.

### 2.3 Offline setup and run

Prefer recreating `python/.venv` on each PC (`python -m venv` + pip). A copied venv stores the old Python path in `pyvenv.cfg` and often breaks. Do not put `node_modules` or `.venv` in git.

If you already have a **RAR of the venv**, you can reuse the packages offline as follows.

#### Using a venv RAR

This project’s venv is **Python 3.10** only. Packages like `pydantic_core`, OpenCV, and ONNX are compiled `.pyd` files for 3.10. **Python 3.14 / 3.13 / 3.11 will fail** with errors such as `No module named 'pydantic_core._pydantic_core'`. Do not run `python -m venv --upgrade` unless `python --version` is already `3.10.x`.

1. On the offline PC, install **Python 3.10** (not the latest). Copy the installer from the original PC, or copy the whole folder  
   `C:\Users\admin\AppData\Local\Programs\Python\Python310`  
   to the offline PC (for example `C:\Python310`).

2. Confirm you are using 3.10, not 3.14:

   ```bash
   py -0p
   py -3.10 --version
   ```

   You want a line like `Python 3.10.x`. If `py -3.10` is missing, 3.10 is not installed.

3. Extract the venv RAR so you have `python/.venv/Scripts/python.exe` (not a nested `.venv/.venv`).

4. Point the venv at **3.10 on this PC** (do not use 3.14):

   ```bash
   py -3.10 -m venv python/.venv --upgrade
   ```

   Or edit `python/.venv/pyvenv.cfg`:

   ```
   home = C:\Python310
   include-system-site-packages = false
   version = 3.10.10
   ```

   `home` must be the folder that contains **3.10** `python.exe`. If it says `pythoncore-3.14-64`, that is wrong.

5. Test (must use the venv exe):

   ```bash
   python/.venv/Scripts/python.exe -c "import sys; print(sys.version); import pydantic_core, fastapi, rembg, cv2; print('ok')"
   ```

   The printed version must start with `3.10`. Then `npm run dev`.

#### Rest of the offline PC

**On a machine that still has internet**, do section 2.1, run `npm run dev` once, and use Hide text + Replace background once so models download. Optionally run `npm run dist:installer` once so electron-builder caches NSIS/Electron (needed later for offline packing).

**Move source to the offline PC** (zip/git of the repo). Copy the venv RAR separately and follow “Using a venv RAR” above. You still need Node.js and Python installers (USB is fine). If npm/pip cannot reach the network, also copy:

| Copy from the online PC | Typical location | Purpose |
| --- | --- | --- |
| npm cache | `%AppData%/npm-cache` or `npm config get cache` | `npm install` without the registry |
| pip wheel/cache | `%LocalAppData%/pip/Cache` | `pip install` without PyPI if you are not using the venv RAR |
| Project `node_modules` | repo `node_modules/` | Skip npm if you copy the **whole** folder onto the **same** Windows x64 PC |
| electron-builder cache | `%LocalAppData%/electron-builder/Cache` | Offline `dist:installer` / `dist:portable` |
| AI models | `python/models/` and `%AppData%/product-photo-editor/photo-editor/models/` | Hide text / background without download |

Then from the project root:

```bash
# If you did not copy node_modules:
npm install --offline

# If you did not use a venv RAR:
python -m venv python/.venv
python/.venv/Scripts/python.exe -m pip install --offline -r python/requirements.txt
python/.venv/Scripts/python.exe -m pip install --offline pyinstaller

npm run dev
```

If `npm install --offline` or `pip install --offline` fails, the cache was incomplete—copy `node_modules` from the online Windows PC, and copy pip’s cache (or run pip while online once).

**Using the finished app offline:** install or copy the built `.exe` (section 2.4). Recipients do not need Node or Python. First launch still needs models on disk (copy the models folders above, or run the jobs once while online).

Do **not** upload a RAR of the whole dev folder (`node_modules` + `.venv`) to git. Share source in git; share the built installer/`win-unpacked` as a Release or archive. A venv RAR is only a local/offline shortcut, not a git artifact.

### 2.4 Make an installer or a portable `.exe`

Do this from the project root after section 2.1. The **first** pack must be online (electron-builder downloads NSIS). Later packs can be offline if that cache is still on the PC.

**Installer** (Setup wizard, Start Menu, desktop shortcut, Add/Remove Programs):

```bash
npm run dist:installer
```

Output: `release/Product Photo Editor-Setup-1.0.0.exe`  
Give people this one file. They run it, pick a folder, and get shortcuts. This is the “install version.”

**Portable `.exe`** (no installer; copy a folder and double-click):

```bash
npm run dist:portable
```

Output: `release/win-unpacked/Product Photo Editor.exe`  
Copy the **entire** `win-unpacked` folder. The `.exe` will not run if you send it alone. Archives are also written:

- `release/Product Photo Editor-Portable-1.0.0.zip`
- `release/Product Photo Editor-Portable-1.0.0.7z` (usually smaller than zip)
- `.rar` if [WinRAR](https://www.win-rar.com/) is installed (`npm run dist:rar` if you pack rar later)

**Both installer and portable:**

```bash
npm run dist:win
```

The pack is slow and the result is large (OpenCV, ONNX, rembg). Recipients of the Setup exe or `win-unpacked` folder do not need Node or Python.

If `pack:backend` errors about `python/.venv`, recreate the venv (section 2.1). Do not start the npm script with a `python/...` path in Git Bash; use `npm run dist:installer` as written.

### 2.5 Data locations while developing

| What | Where |
| --- | --- |
| Session photos, previews, settings | `%APPDATA%/product-photo-editor/photo-editor/` (Electron `userData`) |
| If you start Python without Electron | `user-data/` in the repo |
| OCR / rembg weights (dev) | `python/models/` plus copies from AppData |
| Background library | `…/photo-editor/backgrounds/` |
| Logo library | `…/photo-editor/stamps/` |

Each app launch calls `store.fresh_start()`: current photos and edits are deleted; libraries are kept.

---

## 3. How to scale the project (which files to change)

Change the **UI types and job list first**, then the **Python schema and service**, then **wire the API**. Keep pixel work in Python and interaction in React.

### Add a fourth job (example: crop, color, or resize)

1. `src/types.ts` — add the tab id to `Tab`.
2. `src/jobs.ts` — title, blurb, empty-state copy (home cards are generated from this).
3. `src/layout/NextJobDialog.tsx` — button so users can continue into the new job (and skip it when it is already current).
4. `src/App.tsx` — workspace, side panel, Finish/commit, keyboard shortcuts, drag-and-drop rules.
5. New files: `src/features/<job>/`, `src/hooks/use<Job>.ts`.
6. `python/schemas.py` — request bodies.
7. `python/services/<job>.py` — image logic.
8. `python/routers/<job>.py` — HTTP routes.
9. `python/routers/__init__.py` — `include_router`.
10. `src/lib/api.ts` — client methods and timeouts (heavy jobs already use 60–300s).

### Add a hide-text cover style

1. `src/types.ts` — `BlurEffect`.
2. `src/features/hide-text/BlurPanel.tsx` — `<option>` and sliders.
3. `python/services/blur.py` — implement the mode inside `_hide_roi` / `apply_from_mask_file`.
4. Defaults if it should be the factory choice: `python/config.py` `DEFAULTS`, `src/lib/defaults.ts`.

OCR quality (threshold, padding, extra detectors): `python/services/blur.py`, `python/config.py`, and `src/hooks/useHideText.ts` (what it sends to `/blur/detect`). Hardware-based OCR limits live in `python/services/hardware.py` (`hide` dict).

### Add or swap a background model

1. `python/services/background.py` — `FAST_MODEL` / `SHARP_MODEL`, `_INFER_MAX_SIDE`, `_MIN_ONNX_BYTES`, `resolve_model()`.
2. `src/types.ts` — `AppSettings["bg_model"]` and `ModelsStatus`.
3. `src/features/background/BackgroundPanel.tsx` — Faster / Sharper buttons and copy.
4. `src/lib/defaults.ts` + `python/config.py` — default `bg_model`.
5. `python/services/hardware.py` — `recommend` (when Auto picks sharp vs fast).

Do not download weights during matting; keep the “only use what’s on disk” rule in `resolve_model()`.

### Add a watermark pattern or stamp behavior

1. `src/types.ts` — `WatermarkPattern`.
2. `src/features/watermark/WatermarkPanel.tsx` — dropdown.
3. `python/services/watermark.py` — `apply_text_watermark` branches.
4. PNG placement / apply-all scaling: `python/routers/watermark.py` and `src/hooks/useWatermark.ts`.
5. Extra fonts: `_font()` in `python/services/watermark.py`.

### Accept more image types

1. `python/services/session.py` — `IMAGE_EXTS` (and stamps stay PNG-only unless you change `import_library`).
2. `electron/main.ts` — dialog `filters` for photos, backgrounds, and PNG stamps.

### Change export (WebP, naming, quality)

1. `python/services/session.py` — `export_image` / `export_selected`.
2. `python/routers/export.py` and `src/lib/api.ts`.
3. Save dialogs: `electron/main.ts` (`choose-save-file`, `choose-export-dir`).
4. Default JPEG quality: `python/config.py`, `src/lib/defaults.ts`.

### Persist more settings

1. `python/config.py` `DEFAULTS`.
2. `python/schemas.py` `SettingsBody`.
3. `src/types.ts` `AppSettings` and `src/lib/defaults.ts` `pickSettings`.
4. Controls: home / job panels that call `saveSettings`.

### Tune performance for weak vs strong PCs

All of this is `python/services/hardware.py`: RAM/core/GPU tiers, OCR max side, inpaint algorithm, OpenCV thread cap, rembg recommendation. Background thread env vars are set in `python/services/background.py` `_configure_threads`.

### Theme, layout, product name

| Change | Files |
| --- | --- |
| Colors, spacing, dark/light | `src/index.css` (`[data-theme="white"]`) |
| Window size / title | `electron/main.ts` `createWindow` |
| App display name / installer | `package.json` `productName`, `build.appId`, `nsis` |
| Version on artifacts | `package.json` `"version"` |
| HTML title / CSP | `index.html` |

### New HTTP endpoint without a new job

Add the route in the matching `python/routers/*.py` (or a new router registered in `python/routers/__init__.py`), then a function in `src/lib/api.ts`. Keep serving user files through `GET /file` and `safe_file()` so paths cannot escape the data directory.

### Packaging / archive size

| Change | Files |
| --- | --- |
| Installer vs zip vs 7z | `package.json` `build.win.target`, npm scripts |
| RAR options | `scripts/make-rar.mjs` |
| What goes in the frozen backend | `python/backend.spec`, `python/run_server.py` |
| Packaged backend launch | `electron/main.ts` `packagedBackendExe()` |
| Extra Electron locales / compression | `package.json` `electronLanguages`, `compression` |

AI models are not baked into the PyInstaller freeze; they download on first use. That keeps the installer smaller. To ship models inside the app, add them back as `datas` in `python/backend.spec` and seed from `bundled_models_dir()` in `python/config.py`.

---

## 4. Extra important information

**Two processes, one window.** If Python fails to bind or health-check, the UI stays on the boot screen. Check the terminal for `[python]` traces. Packaged builds hide the Python console (`windowsHide`).

**Loopback only.** The API is `127.0.0.1` on a random port. CORS allows `*` because the renderer is `file://` or localhost. Do not expose that server on a LAN without auth; `GET /file` can read any file under the data directory.

**Working files vs originals.** Import copies into `session/originals` and `session/working`. Reset copies original → working. Export writes a new file; it does not replace the user’s source unless they pick that path.

**Finish vs Apply.** Apply commits the current job onto selected photo(s). Finish commits pending hide/background work, then asks what to do next. Continuing to another job **drops photos that were not applied**.

**Libraries survive, sessions do not.** Backgrounds and stamps stay in AppData. Photo batches are wiped on every backend start and when you go home.

**First-run downloads.** RapidOCR weights can be copied from the `rapidocr` package. rembg `u2netp` / `isnet-general-use` download into the models folder (needs network once). The sharp model is verified by size and MD5.

**GPU.** `onnxruntime` in `requirements.txt` is CPU. A GPU build (`onnxruntime-gpu` or DirectML) is not wired; `hardware._has_gpu()` only changes the recommended rembg model if those providers already exist.

**Memory.** ISNet is large. On 8 GB machines keep Faster (`u2netp`). Strong-tier machines may still swap on huge batches.

**Timeouts.** Hide-text detect and matting wait up to 180s; composite up to 300s (`src/lib/api.ts`). Raise those if you process very large images.

**Path security.** `python/http_util.py` rejects any file outside `PHOTO_EDITOR_DATA_DIR`. Masks and previews must be written into the session folders, not temp paths the UI invents.

**Keyboard.** Shortcuts are ignored while typing in an input. Hide text: `[` `]` `B` `E` `Ctrl+Z`. Background: `[` `]` `V` `M` `E` `R`. All jobs: arrow keys change the selected photo.

**Theme.** Dark is default. Light is `white` in settings and `document.documentElement.dataset.theme`. Toggle is on the home top bar.

**Unsigned Windows builds.** SmartScreen may warn until you code-sign. `package.json` has `signAndEditExecutable: false`.

**Zip vs 7z vs installer.** Zip barely shrinks this stack. Prefer `.7z` or the NSIS setup for distribution. RAR is optional and needs WinRAR.

**Dev vs packaged Python.** Dev: `python/.venv` + `uvicorn app:app`. Packaged: `resources/backend/photo-editor-backend.exe` from PyInstaller. Frozen apps write models under the Electron data dir, not Program Files.

**Do not commit** `python/.venv`, `python/models`, `python/dist`, `python/build`, `release/`, `user-data/`, or `node_modules/` (see `.gitignore`).

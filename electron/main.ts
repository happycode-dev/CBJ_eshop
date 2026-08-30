import {
  app,
  BrowserWindow,
  Menu,
  dialog,
  ipcMain,
} from "electron";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

process.env.APP_ROOT = path.join(__dirname, "..");

let mainWindow: BrowserWindow | null = null;
let pythonProc: ChildProcessWithoutNullStreams | null = null;
let pythonPort = 0;
let shuttingDown = false;

const isDev = !app.isPackaged;

function dataDir() {
  return path.join(app.getPath("userData"), "photo-editor");
}

function pythonRoot() {
  return isDev
    ? path.join(process.env.APP_ROOT!, "python")
    : path.join(process.resourcesPath, "python");
}

function packagedBackendExe(): string {
  return path.join(process.resourcesPath, "backend", "photo-editor-backend.exe");
}

function pythonExecutable(): string {
  if (!isDev) {
    const frozen = packagedBackendExe();
    if (fs.existsSync(frozen)) return frozen;
  }
  const root = pythonRoot();
  const venvWin = path.join(root, ".venv", "Scripts", "python.exe");
  const venvUnix = path.join(root, ".venv", "bin", "python");
  if (fs.existsSync(venvWin)) return venvWin;
  if (fs.existsSync(venvUnix)) return venvUnix;
  return process.platform === "win32" ? "python" : "python3";
}

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      if (addr && typeof addr === "object") {
        const port = addr.port;
        server.close(() => resolve(port));
      } else {
        server.close(() => reject(new Error("Could not bind port")));
      }
    });
    server.on("error", reject);
  });
}

function waitForHealth(port: number, timeoutMs = 60000): Promise<void> {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tryOnce = () => {
      const req = http.get(
        { host: "127.0.0.1", port, path: "/health", timeout: 1500 },
        (res) => {
          res.resume();
          if (res.statusCode && res.statusCode < 500) {
            resolve();
            return;
          }
          retry();
        }
      );
      req.on("error", retry);
      req.on("timeout", () => {
        req.destroy();
        retry();
      });
    };
    const retry = () => {
      if (Date.now() - start > timeoutMs) {
        reject(new Error("Python backend did not start in time"));
        return;
      }
      setTimeout(tryOnce, 400);
    };
    tryOnce();
  });
}

function sendStatus(status: {
  status: "starting" | "ready" | "error";
  port?: number;
  error?: string;
}) {
  mainWindow?.webContents.send("python-status", status);
}

function postFreshSession(port: number): Promise<void> {
  return new Promise((resolve) => {
    const req = http.request(
      {
        host: "127.0.0.1",
        port,
        path: "/session/fresh",
        method: "POST",
        headers: { "Content-Type": "application/json" },
        timeout: 3000,
      },
      (res) => {
        res.resume();
        resolve();
      }
    );
    req.on("error", () => resolve());
    req.on("timeout", () => {
      req.destroy();
      resolve();
    });
    req.end("{}");
  });
}

async function startPython() {
  pythonPort = await getFreePort();
  const cwd = pythonRoot();
  const exe = pythonExecutable();
  const env = {
    ...process.env,
    PHOTO_EDITOR_DATA_DIR: dataDir(),
    PHOTO_EDITOR_PORT: String(pythonPort),
    PYTHONUNBUFFERED: "1",
  };

  sendStatus({ status: "starting", port: pythonPort });

  const frozen = !isDev && exe === packagedBackendExe();
  pythonProc = spawn(
    exe,
    frozen
      ? []
      : ["-m", "uvicorn", "app:app", "--host", "127.0.0.1", "--port", String(pythonPort)],
    { cwd: frozen ? path.dirname(exe) : cwd, env, windowsHide: !isDev }
  );

  pythonProc.stdout.on("data", (buf) => {
    console.log("[python]", buf.toString().trimEnd());
  });
  pythonProc.stderr.on("data", (buf) => {
    console.error("[python]", buf.toString().trimEnd());
  });
  pythonProc.on("exit", (code) => {
    pythonProc = null;
    if (!shuttingDown && code !== 0) {
      sendStatus({
        status: "error",
        error: `Python backend exited (code ${code})`,
      });
    }
  });

  await waitForHealth(pythonPort);
  await postFreshSession(pythonPort);
  console.log("[main] python ready on", pythonPort, "preload", preloadFile());
  sendStatus({ status: "ready", port: pythonPort });
}

function preloadFile() {
  for (const name of ["preload.cjs", "preload.js", "preload.mjs"]) {
    const candidate = path.join(__dirname, name);
    if (fs.existsSync(candidate)) return candidate;
  }
  return path.join(__dirname, "preload.js");
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: "#16181c",
    title: "Product Photo Editor",
    autoHideMenuBar: true,
    webPreferences: {
      preload: preloadFile(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  let loadTries = 0;
  const loadRenderer = () => {
    if (isDev && process.env.VITE_DEV_SERVER_URL) {
      const url = process.env.VITE_DEV_SERVER_URL.replace("localhost", "127.0.0.1");
      mainWindow!.loadURL(url);
    } else {
      mainWindow!.loadFile(path.join(process.env.APP_ROOT!, "dist", "index.html"));
    }
  };

  mainWindow.webContents.on("preload-error", (_event, preloadPath, error) => {
    console.error("[main] preload-error", preloadPath, error);
  });

  mainWindow.webContents.on("did-fail-load", (_event, code, desc, url) => {
    console.error("did-fail-load", code, desc, url);
    if (loadTries++ < 12) setTimeout(loadRenderer, 700);
  });

  mainWindow.webContents.on("did-finish-load", () => {
    if (pythonProc && pythonPort) {
      sendStatus({ status: "ready", port: pythonPort });
    } else {
      sendStatus({ status: "starting", port: pythonPort || undefined });
    }
  });

  loadRenderer();
}

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  fs.mkdirSync(dataDir(), { recursive: true });

  ipcMain.handle("python-port", () => pythonPort);
  ipcMain.handle("open-images", async () => {
    const res = await dialog.showOpenDialog(mainWindow!, {
      title: "Add product photos",
      properties: ["openFile", "multiSelections"],
      filters: [
        { name: "Images", extensions: ["jpg", "jpeg", "png", "webp", "bmp"] },
      ],
    });
    return res.canceled ? [] : res.filePaths;
  });
  ipcMain.handle("open-backgrounds", async () => {
    const res = await dialog.showOpenDialog(mainWindow!, {
      title: "Add background images",
      properties: ["openFile", "multiSelections"],
      filters: [
        { name: "Images", extensions: ["jpg", "jpeg", "png", "webp", "bmp"] },
      ],
    });
    return res.canceled ? [] : res.filePaths;
  });
  ipcMain.handle("open-png", async () => {
    const res = await dialog.showOpenDialog(mainWindow!, {
      title: "Add PNG watermark",
      properties: ["openFile", "multiSelections"],
      filters: [{ name: "PNG", extensions: ["png"] }],
    });
    return res.canceled ? [] : res.filePaths;
  });
  ipcMain.handle("choose-export-dir", async () => {
    const res = await dialog.showOpenDialog(mainWindow!, {
      title: "Export folder",
      properties: ["openDirectory", "createDirectory"],
    });
    return res.canceled ? null : res.filePaths[0];
  });
  ipcMain.handle("choose-save-file", async (_e, defaultName: string) => {
    const res = await dialog.showSaveDialog(mainWindow!, {
      title: "Export image",
      defaultPath: defaultName,
      filters: [
        { name: "JPEG", extensions: ["jpg", "jpeg"] },
        { name: "PNG", extensions: ["png"] },
      ],
    });
    return res.canceled ? null : res.filePath;
  });

  createWindow();
  try {
    await startPython();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    sendStatus({ status: "error", error: message });
    dialog.showErrorBox("Backend failed", message);
  }
});

app.on("window-all-closed", () => {
  shuttingDown = true;
  pythonProc?.kill();
  app.quit();
});

app.on("before-quit", () => {
  shuttingDown = true;
  pythonProc?.kill();
});

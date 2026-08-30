import { contextBridge, ipcRenderer, webUtils } from "electron";

contextBridge.exposeInMainWorld("api", {
  getPythonPort: () => ipcRenderer.invoke("python-port"),
  openImages: () => ipcRenderer.invoke("open-images"),
  openBackgrounds: () => ipcRenderer.invoke("open-backgrounds"),
  openPng: () => ipcRenderer.invoke("open-png"),
  chooseExportDir: () => ipcRenderer.invoke("choose-export-dir"),
  chooseSaveFile: (defaultName: string) =>
    ipcRenderer.invoke("choose-save-file", defaultName),
  onPythonStatus: (callback: (status: PythonStatus) => void) => {
    const listener = (_event: unknown, status: PythonStatus) => callback(status);
    ipcRenderer.on("python-status", listener);
    return () => ipcRenderer.removeListener("python-status", listener);
  },
  getPathForFile: (file: File) => webUtils.getPathForFile(file),
});

type PythonStatus = {
  status: "starting" | "ready" | "error";
  port?: number;
  error?: string;
};

/// <reference types="vite/client" />

import type { PythonStatus } from "./types";

declare global {
  interface Window {
    api: {
      getPythonPort: () => Promise<number>;
      openImages: () => Promise<string[]>;
      openBackgrounds: () => Promise<string[]>;
      openPng: () => Promise<string[]>;
      chooseExportDir: () => Promise<string | null>;
      chooseSaveFile: (defaultName: string) => Promise<string | null>;
      onPythonStatus: (callback: (status: PythonStatus) => void) => () => void;
      getPathForFile: (file: File) => string;
    };
  }
}

export {};

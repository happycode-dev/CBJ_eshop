import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { DEFAULT_SETTINGS, THEME_KEY, pickSettings } from "../lib/defaults";
import type { AppSettings } from "../types";

export function useSettings(pythonReady: boolean, onError: (message: string) => void) {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);

  useEffect(() => {
    const theme = settings.theme === "white" ? "white" : "dark";
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(THEME_KEY, theme);
  }, [settings.theme]);

  useEffect(() => {
    if (!pythonReady) return;
    api
      .settings()
      .then((raw) => setSettings(pickSettings(raw)))
      .catch(() => undefined);
  }, [pythonReady]);

  const saveSettings = (patch: Partial<AppSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    api.saveSettings(patch).catch((err) => onError(String(err)));
  };

  return { settings, saveSettings };
}

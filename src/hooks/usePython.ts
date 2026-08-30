import { useEffect, useState } from "react";
import { api, setPort } from "../lib/api";
import type { PythonStatus } from "../types";

export function usePython() {
  const [python, setPython] = useState<PythonStatus>({ status: "starting" });

  useEffect(() => {
    if (!window.api) {
      setPython({ status: "error", error: "Preload bridge missing. Restart the app." });
      return;
    }
    const off = window.api.onPythonStatus((status) => {
      setPython(status);
      if (status.port) setPort(status.port);
    });
    window.api.getPythonPort().then(async (port) => {
      if (!port) return;
      setPort(port);
      try {
        await api.health();
        setPython({ status: "ready", port });
      } catch {
        setPython({ status: "starting", port });
      }
    });
    return off;
  }, []);

  return python;
}

import { useCallback, useState } from "react";

export function useBusy() {
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const run = useCallback(async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setError("");
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }, []);

  return { busy, message, error, setBusy, setMessage, setError, run };
}

export type BusyApi = ReturnType<typeof useBusy>;

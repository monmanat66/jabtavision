"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { requestJson, errorMessage, REQUEST_CANCELLED } from "./client-api";
export function useApi<T>(
  url: string | null,
  normalize: (value: unknown) => T,
  interval = 0,
) {
  const [state, setState] = useState<{
    url: string | null;
    data: T | null;
    error: string;
    loading: boolean;
    updated: number;
  }>({ url: null, data: null, error: "", loading: !!url, updated: 0 });
  const [version, setVersion] = useState(0);
  const normalizer = useRef(normalize),
    intervalRef = useRef(interval),
    timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined),
    loadRef = useRef<(() => Promise<void>) | null>(null),
    inFlight = useRef(false);
  normalizer.current = normalize;
  intervalRef.current = interval;
  const retry = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    async function load() {
      if (controller.signal.aborted || inFlight.current) return;
      inFlight.current = true;
      setState((s) => ({
        url,
        data: s.url === url ? s.data : null,
        error: s.url === url ? s.error : "",
        loading: true,
        updated: s.url === url ? s.updated : 0,
      }));
      try {
        const result = await requestJson(url!, { signal: controller.signal });
        if (controller.signal.aborted || result === REQUEST_CANCELLED) return;
        const data = normalizer.current(result);
        if (!controller.signal.aborted)
          setState({
            url,
            data,
            error: "",
            loading: false,
            updated: Date.now(),
          });
      } catch (e) {
        if (!controller.signal.aborted)
          setState((s) => ({ ...s, error: errorMessage(e), loading: false }));
      } finally {
        if (!controller.signal.aborted) {
          inFlight.current = false;
          clearTimeout(timer.current);
          if (intervalRef.current)
            timer.current = setTimeout(load, intervalRef.current);
        }
      }
    }
    inFlight.current = false;
    loadRef.current = load;
    // Strict Mode may clean up the first mount immediately. Defer starting I/O
    // until that setup pass survives, rather than starting and aborting a fetch.
    const initial = setTimeout(() => {
      void load();
    }, 0);
    return () => {
      clearTimeout(initial);
      clearTimeout(timer.current);
      loadRef.current = null;
      inFlight.current = false;
      controller.abort();
    };
  }, [url, version]);
  // Changing the refresh preference changes only the timer, not the current request/data.
  useEffect(() => {
    clearTimeout(timer.current);
    if (interval && !inFlight.current && loadRef.current)
      timer.current = setTimeout(() => {
        void loadRef.current?.();
      }, interval);
    return () => clearTimeout(timer.current);
  }, [interval]);
  return {
    ...(state.url === url && url
      ? state
      : { data: null, error: "", loading: !!url, updated: 0 }),
    retry,
  };
}

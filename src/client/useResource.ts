'use client';
import { useState, useEffect, useCallback, useRef } from 'react';
import { message } from './api';
export function useResource<T>(load: () => Promise<T>, options: { intervalMs?: number; paused?: boolean } = {}) {
  const [version, bump] = useState(0);
  const [state, set] = useState<{ data?: T; error?: string }>({});
  const { intervalMs, paused = false } = options;
  const previousLoad = useRef(load);
  const pause = useRef(paused);
  pause.current = paused;
  useEffect(() => {
    let active = true;
    let loading = false;
    if (previousLoad.current !== load) {
      previousLoad.current = load;
      set({});
    }
    async function read() {
      if (!active || loading) return;
      loading = true;
      try {
        const data = await load();
        if (active) set({ data });
      } catch (err) {
        if (active) set(before => ({ ...before, error: message(err) }));
      } finally { loading = false; }
    }
    void read();
    const refresh = () => { if (!document.hidden && !pause.current) void read(); };
    const timer = intervalMs ? window.setInterval(refresh, intervalMs) : undefined;
    if (intervalMs) {
      document.addEventListener('visibilitychange', refresh);
      window.addEventListener('focus', refresh);
    }
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [load, version, intervalMs]);
  const reload = useCallback(() => bump((v) => v + 1), []);
  return { ...state, reload };
}

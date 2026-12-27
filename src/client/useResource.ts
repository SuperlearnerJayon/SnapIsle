'use client';
import { useState, useEffect, useCallback } from 'react';
import { message } from './api';
export function useResource<T>(load: () => Promise<T>) {
  const [version, bump] = useState(0);
  const [state, set] = useState<{ data?: T; error?: string }>({});
  useEffect(() => {
    let active = true;
    set({});
    load().then(
      (data) => {
        if (active) set({ data });
      },
      (err) => {
        if (active) set({ error: message(err) });
      },
    );
    return () => {
      active = false;
    };
  }, [load, version]);
  const reload = useCallback(() => bump((v) => v + 1), []);
  return { ...state, reload };
}

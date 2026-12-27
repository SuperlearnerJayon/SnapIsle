import { useEffect, useState } from 'react';
import { api, message, server } from '@/client/api';
import { z } from 'zod';
import type { MapMarker } from '@/contracts/types';
import type { View } from './leaflet';

export type Scope = { mode: 'PUBLIC' | 'PERSONAL' } | { mode: 'OVERLAP'; host?: string; share?: { ids: string[]; code: string } };
const bookmark = z.object({
  mode: z.enum(['PUBLIC', 'PERSONAL', 'OVERLAP']),
  view: z.object({
    center: z.tuple([z.number().min(-90).max(90), z.number().finite()]),
    zoom: z.number().min(0).max(19),
  }).optional(),
  selected: z.string().optional(),
});

// Carry the comparison through a client-side round trip only. Never put a code in storage or a URL.
let comparison: Extract<Scope, { mode: 'OVERLAP' }> | undefined;
export function remember(scope: Scope, view?: View, selected?: string) {
  comparison = scope.mode === 'OVERLAP' ? scope : undefined;
  const mark: z.infer<typeof bookmark> = { mode: scope.mode, view, selected };
  try { sessionStorage.setItem('snap:map', JSON.stringify(mark)); } catch { /* Storage disabled. */ }
}

export function restore(): { scope: Scope; view?: View; selected?: string } {
  const fallback: Scope = { mode: 'PUBLIC' };
  try {
    const { mode, view, selected } = bookmark.parse(JSON.parse(sessionStorage.getItem('snap:map') ?? 'null'));
    const scope: Scope = mode === 'OVERLAP' ? comparison ?? { mode } : { mode };
    return { scope, selected, view };
  } catch { return { scope: fallback }; }
}

type Feed = { scope: Scope; pins?: MapMarker[]; error?: string; expired?: boolean };
export function usePins(scope: Scope) {
  const [state, set] = useState<Feed>();
  const [retry, bump] = useState(0);
  useEffect(() => {
    const overlap = scope.mode === 'OVERLAP';
    if (overlap && !scope.share && !scope.host) return;
    let stopped = false;
    let loading = false;
    async function load() {
      if (stopped || loading) return;
      loading = true;
      try {
        const { markers } = overlap && scope.host
          ? await server.common(scope.host)
          : await (await api()).map(scope.mode, overlap ? scope.share : undefined);
        if (!stopped) set({ scope, pins: markers });
      } catch (e) {
        if (stopped) return;
        const expired = overlap && e instanceof Error && 'code' in e &&
          (e.code === 'NOT_FOUND' || e.code === 'VALIDATION_ERROR');
        set({ scope, error: message(e), expired });
        if (expired) stopped = true;
      } finally { loading = false; }
    }
    const refresh = () => { if (!document.hidden) void load(); };
    void load();
    const timer = window.setInterval(refresh, overlap ? 8000 : 30000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [scope, retry]);
  return { ...(state?.scope === scope ? state : undefined), reload: () => bump(n => n + 1) };
}

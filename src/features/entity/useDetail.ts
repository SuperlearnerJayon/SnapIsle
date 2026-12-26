import { useCallback, useEffect, useRef, useState } from 'react';
import { api, message } from '@/client/api';
import type { EntityDetailResponse } from '@/contracts/types';

// Keep the selected encounter and drafts stable while refreshing public permissions.
export function useDetail(id: string, initial: string | null) {
  const [data, set] = useState<EntityDetailResponse>();
  const [selected, select] = useState(initial);
  const [error, warn] = useState('');
  const serial = useRef(0);
  const reload = useCallback(async () => {
    const token = ++serial.current;
    try {
      const result = await (await api()).detail(id);
      if (token !== serial.current) return;
      set(result);
      warn('');
      select(before => {
        if (!before) return null;
        if (result.contributions.some(c=>c.status==='ACTIVE' && c.contributionId===before)) return before;
        const original = result.viewerPersonal?.memories.find(m=>m.memoryId===before);
        return original?.activeContributionId ?? original?.memoryId ?? null;
      });
    } catch (e) {
      if (token === serial.current) warn(message(e));
    }
  }, [id]);
  useEffect(() => {
    void reload();
    const refresh = () => { if (!document.hidden) void reload(); };
    const timer = window.setInterval(refresh, 8000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      ++serial.current;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [reload]);
  return { data, error, selected, select, reload };
}

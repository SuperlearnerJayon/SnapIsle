import { useEffect, useRef, useState, type RefObject } from 'react';
import { message } from '@/client/api';
import { candidate, lookup, type Candidate, type Lookup, type SearchArea } from './lookup';
import type { Crop } from './image';

type Search = { kind: 'nearby'; scope: SearchArea } | { kind: 'target'; id: string };
type State =
  | { status: 'idle' | 'pending' }
  | { status: 'error'; error: string }
  | { status: 'ready'; data: Lookup };

export function useDiscovery(
  image: RefObject<HTMLImageElement | null>, crop: Crop, enabled: boolean, target: string | null,
) {
  const [search, setSearch] = useState<Search | null>(target ? { kind: 'target', id: target } : null);
  const [state, setState] = useState<State>({ status: 'idle' });
  const [selected, select] = useState<Candidate>();
  const [rejected, reject] = useState(false);
  const run = useRef<AbortController | null>(null);
  const scope = search?.kind === 'nearby' ? search.scope : null;
  const searching = state.status === 'pending' || (state.status === 'idle' &&
    (search?.kind === 'target' || !!scope?.point || !!scope?.area.trim()));
  const data = state.status === 'ready' ? state.data : undefined;
  const result = data?.result;
  function restart(next: Search | null) {
    run.current?.abort();
    setState({ status: 'idle' });
    setSearch(next && { ...next });
    select(undefined);
    reject(false);
  }
  useEffect(() => {
    if (!search || (search.kind === 'nearby' && !search.scope.area.trim() && !search.scope.point)) return;
    const controller = new AbortController();
    run.current = controller;
    const { signal } = controller;
    const timeout = window.setTimeout(() => {
      if (signal.aborted) return;
      controller.abort();
      setState({ status: 'error', error: '查找超时了。可以重试，或先把照片留给自己。' });
    }, 23000);
    async function find() {
      if (signal.aborted) return;
      setState({ status: 'pending' });
      try {
        if (!search || !image.current) throw new Error('请重新选一张照片。');
        await image.current.decode();
        if (signal.aborted) return;
        const data = search.kind === 'target'
          ? { candidates: [await candidate(search.id, '从你刚才看的档案来，确认后才能关联。')] }
          : await lookup(image.current, crop, search.scope, enabled, signal);
        if (!signal.aborted) setState({ status: 'ready', data });
      } catch (e) {
        if (!signal.aborted) setState({ status: 'error', error: message(e) });
      } finally {
        window.clearTimeout(timeout);
      }
    }
    const timer = window.setTimeout(find, search.kind === 'nearby' ? 520 : 0);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      window.clearTimeout(timeout);
    };
  }, [image, search, crop, enabled]);
  const reason = selected ? undefined
    : result?.status === 'NO_MATCH' && result.canCreatePublicEntity ? 'NO_MATCH'
    : rejected && (result?.status === 'MATCHED' || result?.status === 'AMBIGUOUS') ? 'REJECTED_CANDIDATES'
    : undefined;
  return {
    state, searching, scope, data, selected, rejected, result, reason, search, restart,
    stop: () => run.current?.abort(),
    choose: (value?: Candidate) => { select(value); reject(false); },
    exclude: () => { select(undefined); reject(true); },
    fail: (error: string) => {
      run.current?.abort();
      setState({ status: 'error', error });
      select(undefined);
      reject(false);
    },
  } as const;
}

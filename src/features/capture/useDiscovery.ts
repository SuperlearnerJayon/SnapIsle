import type { GeoPoint } from '@/contracts/types';
import { distanceMeters, nearbyMeters } from '@/contracts/nearby';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { rememberMatches } from './history';
import { message } from '@/client/api';
import { candidate, lookup, type Lookup } from './lookup';
import type { Crop } from './image';

type State =
  | { status: 'idle' | 'pending' }
  | { status: 'error'; error: string }
  | { status: 'ready'; data: Lookup };

export function useDiscovery(
  image: RefObject<HTMLImageElement | null>, crop: Crop, enabled: boolean, target: string | null, point: GeoPoint,
) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<State>({ status: 'idle' });
  const run = useRef<AbortController | null>(null);
  const searching = state.status === 'pending' || state.status === 'idle';
  const data = state.status === 'ready' ? state.data : undefined;
  const result = data?.result;
  function restart() {
    run.current?.abort();
    setState({ status: 'idle' });
    setAttempt(i => i + 1);
  }
  useEffect(() => {
    const controller = new AbortController();
    run.current = controller;
    const { signal } = controller;
    const timeout = window.setTimeout(() => {
      if (signal.aborted) return;
      controller.abort();
      setState({ status: 'error', error: '查找超时了。可以重试，或更换拍摄点。' });
    }, 23000);
    async function find() {
      if (signal.aborted) return;
      setState({ status: 'pending' });
      try {
        if (!image.current) throw new Error('请重新选一张照片。');
        await image.current.decode();
        if (signal.aborted) return;
        const data = target
          ? { candidates: [await candidate(target, '')] }
          : await lookup(image.current, crop, point, enabled, signal);
        if (signal.aborted) return;
        if (data.candidates.some(row => distanceMeters(point, row.entity.publicLocation) > nearbyMeters)) {
          throw new Error('相遇地点离档案太远了，请返回确认拍摄点。');
        }
        if (!target) void rememberMatches(data, signal);
        setState({ status: 'ready', data });
      } catch (e) {
        if (!signal.aborted) setState({ status: 'error', error: message(e) });
      } finally {
        window.clearTimeout(timeout);
      }
    }
    const timer = window.setTimeout(find, attempt ? 350 : 0);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      window.clearTimeout(timeout);
    };
  }, [image, attempt, crop, enabled, target, point]);
  // 离线只报告相似度；云端超时、拒绝或结果不完整时不开放建档。
  const local = !target && !enabled && data && !result;
  const reason = result?.status === 'NO_MATCH' && result.canCreatePublicEntity ? 'NO_MATCH'
    : result?.status === 'MATCHED' || result?.status === 'AMBIGUOUS' ? 'REJECTED_CANDIDATES'
    : local ? (data.candidates.length ? 'REJECTED_CANDIDATES' : 'NO_MATCH')
    : undefined;
  return {
    state, searching, data, result, reason, restart,
    stop: () => run.current?.abort(),
    fail: (error: string) => {
      run.current?.abort();
      setState({ status: 'error', error });
    },
  } as const;
}

import { z } from 'zod';
import { api, session } from '@/client/api';
import type { Lookup } from './lookup';

const record = z.object({ entityId: z.string(), at: z.string().datetime(), similar: z.boolean() });
const records = z.array(record);

// 本机只记查到的公开对象。标题和封面每次按当前公开状态取，撤回后不再展示。
async function storageKey() {
  const owner = (await session()).user.userId;
  return 'snap:recognition:' + owner;
}

function read(key: string) {
  const parsed = records.safeParse(JSON.parse(localStorage.getItem(key) ?? '[]'));
  return parsed.success ? parsed.data : [];
}

export async function rememberMatches(data: Lookup, signal: AbortSignal) {
  if (!data.candidates.length) return;
  try {
    const key = await storageKey();
    if (signal.aborted) return;
    const at = new Date().toISOString();
    const latest = data.candidates.map(({ entity }, index) => ({
      entityId: entity.entityId, at, similar: index > 0 || data.result?.status !== 'MATCHED',
    }));
    const ids = new Set(latest.map(item => item.entityId));
    const earlier = read(key).filter(item => !ids.has(item.entityId));
    localStorage.setItem(key, JSON.stringify([...latest, ...earlier].slice(0, 50)));
  } catch {
    // 禁止本地存储时仍能拍摄与识别。
  }
}

export async function recentMatches() {
  const key = await storageKey();
  const history = read(key);
  if (!history.length) return [];
  const { markers } = await (await api()).map('PUBLIC');
  const current = new Map(markers.map(pin => [pin.entityId, pin]));
  return history.flatMap(({ entityId, at, similar }) => {
    const pin = current.get(entityId);
    return pin ? [{
      id: entityId, title: pin.title, src: pin.photoMedia.thumbUrl, at, similar,
      href: '/e/' + encodeURIComponent(entityId) + '?from=capture',
    }] : [];
  });
}

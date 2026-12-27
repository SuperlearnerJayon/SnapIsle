import type { GuestIsland, PublicPiece } from '@/contracts/harbor';
import type { MapResponse } from '@/contracts/types';
import type { Place } from '@/contracts/world';
import type { Store } from '@/server/db';
import { DomainError } from '@/server/errors';
import { mediaUrls } from '@/server/media';
import { getWorld } from '@/server/play/world';
import { sailor } from './port';

function requireOpen(store: Store, viewer: string, host: string) {
  const profile = sailor(store, viewer, host);
  if (!profile.open) throw new DomainError('FORBIDDEN', '岛主暂时关闭了参观');
  return profile;
}

// 对外只按公共档案投影。私人条目主键仅在服务端匹配落点，不读取回忆表。
const onShow = `FROM personalEntities p JOIN publicReferences r USING(entityId)
  JOIN entityModels m USING(entityId) WHERE p.ownerUserId=? AND p.onIsland=1 AND p.collected=1
  AND m.status='READY' AND m.spec IS NOT NULL`;

type Exhibit = Omit<PublicPiece, 'cover'> & { mediaId: string };
export function visit(store: Store, viewer: string, hostId: string): GuestIsland {
  const { db } = store;
  return db.transaction(() => {
    const host = requireOpen(store, viewer, hostId);
    const layout = getWorld(store,hostId);
    const islands = layout.islands.map(({ theme, presets }, index) => ({
      id: index ? 'isle-' + index : 'home', name: index ? '小岛 ' + (index + 1) : '主岛', theme, presets,
    }));
    const rows = db.prepare<[string], Exhibit>(`SELECT p.personalEntityId AS id, r.entityId, r.currentName AS title,
      r.mediaId, (SELECT modelHint FROM entities WHERE entityId=r.entityId) AS kind ${onShow} ORDER BY p.slotIndex`).all(hostId);
    const exhibition = db.prepare<[string], Exhibit>(`SELECT w.id, w.entityId, r.currentName AS title, r.mediaId, e.modelHint AS kind
      FROM publishedModels w JOIN publicReferences r USING(entityId) JOIN entities e USING(entityId) WHERE w.id=?`);
    for (const p of layout.places) {
      if (!p.id.startsWith('work:')) continue;
      const piece = exhibition.get(p.id);
      if (piece) rows.push(piece);
    }
    const items: PublicPiece[] = [], places: Place[] = [];
    for (const row of rows) {
      const pose = layout.places.find(p => p.id === row.id);
      const index = pose ? layout.islands.findIndex(i => i.id === pose.island) : 0;
      const id = 'show-' + items.length;
      items.push({ id, kind: row.kind, entityId: row.entityId, title: row.title, cover: mediaUrls(row.mediaId).thumbUrl });
      places.push({ id, island: islands[index].id, x: pose?.x, z: pose?.z, rotationY: pose?.rotationY });
    }
    return { host, items, world: { version: 0, islands, places } };
  })();
}

export function common(store: Store, viewer: string, host: string): MapResponse {
  return store.db.transaction(() => {
    requireOpen(store, viewer, host);
    const rows = store.db.prepare<[string,string], {
      entityId: string; title: string; lat: number; lng: number; zoneLabel: string; mediaId: string;
    }>(`SELECT r.entityId, r.currentName AS title, r.lat, r.lng, r.zoneLabel, r.mediaId ${onShow}
      AND EXISTS(SELECT 1 FROM personalEntities v WHERE v.ownerUserId=? AND v.collected=1 AND v.entityId=r.entityId)`)
      .all(host, viewer);
    return { mode: 'OVERLAP' as const, markers: rows.map(({ mediaId, ...row }) => ({
      ...row, markerId: row.entityId, personalEntityId: null, photoMedia: mediaUrls(mediaId), isOverlapShared: true,
    })) };
  })();
}

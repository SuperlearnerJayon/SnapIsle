import { z } from 'zod';
import type { Store } from '@/server/db';
import { DomainError } from '@/server/errors';
import { themes, originalWorld, type World } from '@/contracts/world';
const id = z.string().min(1).max(100);
const maxPlaces = 2000;
const followerLimitMessage = '整个群岛最多只能有一个跟随摆件。';
const place = z.object({
  id,
  island: id,
  x: z.number().min(-14).max(14).optional(),
  z: z.number().min(-12).max(12).optional(),
  rotationY: z.number().min(-Math.PI).max(Math.PI).optional(),
  behavior: z.enum(['STILL', 'NEARBY', 'FOLLOW']).optional(),
});

function hasAtMostOneFollower(places: z.infer<typeof place>[]): boolean {
  return places.filter((place) => place.behavior === 'FOLLOW').length <= 1;
}

export const layout = z
  .object({
    version: z.number().int().nonnegative(),
    islands: z
      .array(z.object({ id, name: z.string().trim().min(1).max(16), theme: z.enum(themes) }))
      .min(1)
      .max(8),
    places: z.array(place).max(maxPlaces).refine(hasAtMostOneFollower, followerLimitMessage),
  })
  .refine(
    (w) =>
      w.islands[0].id === 'home' &&
      new Set(w.islands.map((t) => t.id)).size === w.islands.length &&
      new Set(w.places.map((p) => p.id)).size === w.places.length &&
      w.places.every(
        (p) =>
          w.islands.some((t) => t.id === p.island) &&
          ((p.x === undefined && p.z === undefined) ||
            (p.x !== undefined && p.z !== undefined && Math.hypot(p.x / 14, p.z / 11) <= 1)),
      ),
  );
export function getWorld({ db }: Store, user: string): World {
  const row = db.prepare<[string], { layout: string }>('SELECT layout FROM islandLayouts WHERE owner=?').get(user);
  return row ? layout.parse(JSON.parse(row.layout)) : originalWorld;
}
export function saveWorld(store: Store, user: string, world: World): World {
  const { db } = store;
  return db
    .transaction(() => {
      const previous = getWorld(store, user);
      if (previous.version !== world.version)
        throw new DomainError('CONFLICT', '另一处已更新群岛，请刷新后再布置。');
      const owned = db.prepare<[string, string], { onIsland: number }>(
        'SELECT onIsland FROM personalEntities WHERE personalEntityId=? AND ownerUserId=?',
      );
      if (world.places.some((place) => !owned.get(place.id, user)))
        throw new DomainError('NOT_FOUND', '没有找到这份收藏');

      // 全量提交可以只含当前上岛条目，仍保留收起条目的最后一次摆放。
      const submittedIds = new Set(world.places.map((place) => place.id));
      const hiddenPlaces = previous.places.filter(
        (place) => !submittedIds.has(place.id) && owned.get(place.id, user)?.onIsland === 0,
      );
      const islandIds = new Set(world.islands.map((island) => island.id));
      if (hiddenPlaces.some((place) => !islandIds.has(place.island)))
        throw new DomainError('VALIDATION_ERROR', '移除岛屿前，请先为该岛收起的收藏指定新位置。');
      const places = [...world.places, ...hiddenPlaces];
      if (places.length > maxPlaces)
        throw new DomainError('VALIDATION_ERROR', '保存的摆放数量超过上限。');
      if (!hasAtMostOneFollower(places))
        throw new DomainError('VALIDATION_ERROR', followerLimitMessage);

      const next: World = { ...world, places, version: world.version + 1 };
      db.prepare(
        'INSERT INTO islandLayouts(owner,version,layout) VALUES (?,?,?) ON CONFLICT(owner) DO UPDATE SET version=excluded.version,layout=excluded.layout',
      ).run(user, next.version, JSON.stringify(next));
      return next;
    })
    .immediate();
}

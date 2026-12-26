import { z } from 'zod';
import type { Store } from '@/server/db';
import { DomainError } from '@/server/errors';
import { themes, originalWorld, type World } from '@/contracts/world';
const id = z.string().min(1).max(100);
export const layout = z
  .object({
    version: z.number().int().nonnegative(),
    islands: z
      .array(z.object({ id, name: z.string().trim().min(1).max(16), theme: z.enum(themes) }))
      .min(1)
      .max(8),
    places: z
      .array(
        z.object({
          id,
          island: id,
          x: z.number().min(-14).max(14).optional(),
          z: z.number().min(-12).max(12).optional(),
        }),
      )
      .max(2000),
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
  const row = db.prepare('SELECT layout FROM islandLayouts WHERE owner=?').get(user) as
    { layout: string } | undefined;
  return row ? JSON.parse(row.layout) : originalWorld;
}
export function saveWorld(store: Store, user: string, world: World) {
  const { db } = store;
  return db
    .transaction(() => {
      if (getWorld(store, user).version !== world.version)
        throw new DomainError('CONFLICT', '另一处已更新群岛，请刷新后再布置。');
      const owned = db.prepare('SELECT 1 FROM personalEntities WHERE personalEntityId=? AND ownerUserId=?');
      if (world.places.some((p) => !owned.get(p.id, user)))
        throw new DomainError('NOT_FOUND', '没有找到这份收藏');
      const next = { ...world, version: world.version + 1 };
      db.prepare(
        'INSERT INTO islandLayouts(owner,version,layout) VALUES (?,?,?) ON CONFLICT(owner) DO UPDATE SET version=excluded.version,layout=excluded.layout',
      ).run(user, next.version, JSON.stringify(next));
      return next;
    })
    .immediate();
}

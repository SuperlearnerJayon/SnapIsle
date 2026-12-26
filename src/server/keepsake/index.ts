import { join } from 'node:path';
import NodeModule from 'node:module';
import type { Keepsake, PublicKeepsake } from '@/contracts/keepsake';
import type { IslandModelHint } from '@/contracts/types';
import type { Store } from '@/server/db';
import { DomainError } from '@/server/errors';
import { readThumbnail } from '@/server/media';

const load = NodeModule.createRequire(join(process.cwd(), 'package.json'));
const { getSharp } = load(
  'next/dist/server/image-optimizer',
) as typeof import('next/dist/server/image-optimizer');
type Source = { mediaId: string; modelHint: IslandModelHint };

export function source(store: Store, userId: string, id: string) {
  const asset = store.db
    .prepare<[string, string], Source>(
      `SELECT m.mediaId,p.modelHint FROM memories m
 JOIN personalEntities p ON p.personalEntityId=m.personalEntityId AND p.ownerUserId=m.ownerUserId
 WHERE m.memoryId=? AND m.ownerUserId=?`,
    )
    .get(id, userId);
  if (!asset) throw new DomainError('NOT_FOUND', '找不到这次遇见');
  return { photo: readThumbnail(store, asset.mediaId), kind: asset.modelHint };
}

/** 公共捏捏乐只使用有效贡献的独立副本，生成期间撤回也不再返回。 */
export async function withPublicPhoto<T>(
  store: Store, contributionId: string, render: (photo: Buffer, kind: IslandModelHint) => Promise<T>,
): Promise<T> {
  const active = store.db.prepare<[string], Source>(`
    SELECT c.mediaId, e.modelHint FROM contributions c JOIN entities e ON e.entityId = c.entityId
    WHERE c.contributionId = ? AND c.status = 'ACTIVE'`);
  const asset = active.get(contributionId);
  if (!asset) throw new DomainError('NOT_FOUND', '找不到这条公开记录');
  const result = await render(readThumbnail(store, asset.mediaId), asset.modelHint);
  if (!active.get(contributionId)) throw new DomainError('NOT_FOUND', '找不到这条公开记录');
  return result;
}

export async function surface(photo: Buffer) {
  // Crop the server thumbnail. No metadata or client-supplied path gets embedded.
  const glass = Buffer.from(`<svg width="384" height="384" xmlns="http://www.w3.org/2000/svg">
 <defs><radialGradient id="glaze"><stop offset=".65" stop-color="#fff" stop-opacity="0"/><stop offset=".94" stop-color="#fff2da" stop-opacity=".16"/><stop offset="1" stop-color="#ffeed0" stop-opacity=".52"/></radialGradient></defs>
 <rect width="384" height="384" fill="url(#glaze)"/>
 <ellipse cx="101" cy="83" rx="46" ry="13" fill="#fff" opacity=".46" transform="rotate(-34 101 83)"/>
 <circle cx="54" cy="129" r="7" fill="#fff" opacity=".6"/></svg>`);
  return getSharp(1)(photo)
    .resize(384, 384, { fit: 'cover' })
    .composite([{ input: glass }])
    .webp({ quality: 90 })
    .toBuffer();
}

// Closed lenticular relief. Luminance only controls the shallow surface detail, not estimated depth.
async function relief(photo: Buffer, kind: IslandModelHint): Promise<Omit<Keepsake, 'memoryId' | 'surfaceUrl'>> {
  const n = 32,
    steps = 48,
    rings = 24;
  const gray = await getSharp(1)(photo)
    .resize(n, n, { fit: 'cover' })
    .removeAlpha()
    .greyscale()
    .blur(1)
    .raw()
    .toBuffer();
  const positions: number[] = [],
    uv: number[] = [],
    triangles: number[] = [];
  const round = (v: number) => Math.round(v * 10000) / 10000;
  const square = kind === 'building' || kind === 'cafe';
  for (let j = 0; j <= rings; j++) {
    const phi = (Math.PI * j) / rings,
      r = Math.sin(phi),
      z = Math.cos(phi);
    for (let i = 0; i < steps; i++) {
      const a = (2 * Math.PI * i) / steps;
      const x = r * Math.cos(a),
        y = r * Math.sin(a);
      const u = 0.5 + x * 0.5,
        v = 0.5 + y * 0.5;
      const value = gray[Math.round((1 - v) * (n - 1)) * n + Math.round(u * (n - 1))] / 255;
      const ears =
        kind === 'cat'
          ? Math.max(0, 1 - Math.abs(Math.abs(x) - 0.66) * 4) * Math.max(0, y - 0.32) * 0.57
          : 0;
      const form = (t: number) => (square ? Math.sign(t) * Math.pow(Math.abs(t), 0.65) : t);
      positions.push(round(form(x)), round(form(y) + ears), round(z * (0.39 + 0.12 * (value - 0.5))));
      uv.push(round(u), round(v));
      if (j === rings) continue;
      const p = j * steps + i,
        q = j * steps + ((i + 1) % steps);
      if (j > 0) triangles.push(p, p + steps, q);
      if (j < rings - 1) triangles.push(q, p + steps, q + steps);
    }
  }
  return {
    positions,
    uv,
    triangles,
    spring: square ? 0.18 : 0.13,
  };
}

export async function sculpt(memoryId: string, photo: Buffer, kind: IslandModelHint): Promise<Keepsake> {
  return {
    memoryId, ...await relief(photo, kind),
    surfaceUrl: '/api/me/memories/' + encodeURIComponent(memoryId) + '/keepsake?part=surface',
  };
}

export async function sculptPublic(contributionId: string, photo: Buffer, kind: IslandModelHint): Promise<PublicKeepsake> {
  return {
    contributionId, ...await relief(photo, kind),
    surfaceUrl: '/api/contributions/' + encodeURIComponent(contributionId) + '/keepsake?part=surface',
  };
}

// Derive the colour from the middle of the selected photo, without making a model API call.
export async function palette(photo: Buffer) {
  const pixels = await getSharp(1)(photo)
    .resize(24, 24)
    .toColourspace('srgb')
    .removeAlpha()
    .raw()
    .toBuffer();
  const rgb = [0, 0, 0];
  let total = 0;
  for (let y = 4; y < 20; y++)
    for (let x = 4; x < 20; x++) {
      const d = (x - 12) ** 2 + (y - 12) ** 2;
      const w = 1 / (1 + d / 22);
      for (let k = 0; k < 3; k++) rgb[k] += pixels[(y * 24 + x) * 3 + k] * w;
      total += w;
    }
  return rgb.map((n) => Math.round(n / total));
}

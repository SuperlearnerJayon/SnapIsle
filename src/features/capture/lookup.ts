import { distanceMeters, nearbyMeters } from '@/contracts/nearby';
import { z } from 'zod';
import { api } from '@/client/api';
import type { EntityDetailResponse, GeoPoint, IdentifyRequest, IdentifyResult, MapMarker } from '@/contracts/types';
import { cropForIdentification, type Crop } from './image';
import { compareLocal } from './local';

export type Candidate = Pick<EntityDetailResponse, 'entity' | 'viewerPersonal'> & {
  compared?: NonNullable<EntityDetailResponse['entity']['coverMedia']>;
  reason: string;
  takenAt?: string;
};
export type Lookup = { candidates: Candidate[]; result?: IdentifyResult };

// Only a complete, consistent identification can unlock the public creation flow.
const text = z.string().trim().min(1);
const resultSchema: z.ZodType<IdentifyResult> = z.object({
  status: z.enum(['MATCHED', 'AMBIGUOUS', 'NO_MATCH', 'REJECTED_NON_PHYSICAL', 'TIMEOUT']),
  visualSummary: z.string(),
  suggestedModelHint: z.enum(['cat', 'dog', 'tree', 'building', 'cafe', 'object']),
  canCreatePublicEntity: z.boolean(),
  rejectionReason: text.optional(),
  candidates: z.array(z.object({
    entityId: text, currentName: text, summary: z.string(), zoneLabel: z.string(), reason: text,
    confidence: z.number().min(0).max(1), distanceMeters: z.number().nonnegative().nullable(),
    coverMedia: z.object({ mediaId: text, thumbUrl: text, originalUrl: text }),
  })),
}).refine((r) => {
  const match = r.status === 'MATCHED' || r.status === 'AMBIGUOUS';
  return match === (r.candidates.length > 0) && (!r.canCreatePublicEntity || r.status === 'NO_MATCH') &&
    (r.status === 'TIMEOUT' || !!r.visualSummary.trim());
});

async function identify(body: IdentifyRequest, signal: AbortSignal): Promise<IdentifyResult> {
  const data = await (await api()).identify(body, signal);
  const parsed = resultSchema.safeParse(data);
  if (!parsed.success) throw new Error('这次比对没有得到完整的结果。');
  if (parsed.data.status === 'TIMEOUT') throw new Error('比对超时了，还不能确定有没有人拍过它。');
  return parsed.data;
}

export async function candidate(id: string, reason: string, expectedCover?: string, matchedPhoto?: string): Promise<Candidate> {
  const { entity, contributions, viewerPersonal } = await (await api()).detail(id);
  const cover = entity.coverMedia;
  if (entity.entityId !== id || !cover || (expectedCover && expectedCover !== cover.mediaId)) {
    throw new Error('这张公开照片已变更，请重新查找。');
  }
  const photo = contributions.find(c => c.media.mediaId === (matchedPhoto ?? cover.mediaId) && c.status === 'ACTIVE');
  if (matchedPhoto && !photo) throw new Error('这张公开照片已撤回，请重新查找。');
  return { entity, viewerPersonal, reason, takenAt: photo?.takenAt, compared: matchedPhoto ? photo?.media : undefined };
}

export async function publicPhotos(point: GeoPoint) {
  const { markers } = await (await api()).map('PUBLIC');
  return markers.filter((m): m is MapMarker & { entityId: string } =>
    !!m.entityId && distanceMeters(m, point) <= nearbyMeters)
    .sort((a, b) => distanceMeters(a, point) - distanceMeters(b, point));
}

export async function lookup(
  image: HTMLImageElement, crop: Crop, point: GeoPoint, enabled: boolean, signal: AbortSignal,
): Promise<Lookup> {
  if (!enabled) {
    const rows = await publicPhotos(point);
    if (signal.aborted) return { candidates: [] };
    let hits = await compareLocal(image, crop, rows, signal);
    const historical = !hits.length;
    if (historical && !signal.aborted) {
      // 封面可能已换成另一季的照片。只补比最近 6 个档案各两张仍公开的旧照。
      const client = await api();
      const archives = await Promise.all(rows.slice(0, 6).map(async row => {
        const { contributions } = await client.detail(row.entityId, signal);
        return contributions.filter(c => c.status === 'ACTIVE' && c.media.mediaId !== row.photoMedia.mediaId)
          .slice(0, 2).map(c => ({ ...row, photoMedia: c.media }));
      }));
      hits = await compareLocal(image, crop, archives.flat(), signal);
    }
    signal.throwIfAborted();
    const candidates = await Promise.all(hits.map((m) =>
      candidate(m.entityId, historical ? '和档案里的一张旧照很像。' : '颜色和轮廓很像。',
        historical ? undefined : m.photoMedia.mediaId, historical ? m.photoMedia.mediaId : undefined)));
    return { candidates };
  }
  const result = await identify({
    cropImageDataUrl: cropForIdentification(image, crop),
    location: point,
  }, signal);
  signal.throwIfAborted();
  const candidates = await Promise.all(result.candidates.map((c) =>
    candidate(c.entityId, c.reason, c.coverMedia.mediaId)));
  return { result, candidates };
}

import { z } from 'zod';
import { api, preview } from '@/client/api';
import type { EntityDetailResponse, GeoPoint, IdentifyRequest, IdentifyResult, MapMarker } from '@/contracts/types';
import { cropForIdentification, type Crop } from './image';
import { compareLocal } from './local';

export type SearchArea = { area: string; point: GeoPoint | null };
export type Candidate = Pick<EntityDetailResponse, 'entity' | 'viewerPersonal'> & {
  reason: string;
  takenAt?: string;
};
export type Lookup = { candidates: Candidate[]; result?: IdentifyResult; notice?: string };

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

export async function candidate(id: string, reason: string, expectedCover?: string): Promise<Candidate> {
  const { entity, contributions, viewerPersonal } = await (await api()).detail(id);
  const cover = entity.coverMedia;
  if (entity.entityId !== id || !cover || (!preview && expectedCover && expectedCover !== cover.mediaId)) {
    throw new Error('这张公开照片已变更，请重新查找。');
  }
  const photo = contributions.find((c) => c.media.mediaId === cover.mediaId && c.status === 'ACTIVE');
  return { entity, viewerPersonal, reason, takenAt: photo?.takenAt };
}

export async function publicPhotos({ area, point }: SearchArea) {
  const { markers } = await (await api()).map('PUBLIC');
  const sorted = markers.filter((m): m is MapMarker & { entityId: string } => !!m.entityId);
  const distance = (m: MapMarker) => point
    ? Math.hypot(m.lat - point.lat, (m.lng - point.lng) * Math.cos(point.lat * Math.PI / 180))
    : Number(!m.zoneLabel.includes(area.trim()));
  return sorted.sort((a, b) => distance(a) - distance(b));
}

async function localLookup(
  image: HTMLImageElement, crop: Crop, scope: SearchArea, signal: AbortSignal,
): Promise<Lookup> {
  const rows = await publicPhotos(scope);
  signal.throwIfAborted();
  const hits = await compareLocal(image, crop, rows, signal);
  signal.throwIfAborted();
  const candidates = await Promise.all(hits.map((m) =>
    candidate(m.entityId, '本机比对 · 两张照片的颜色和轮廓相似，请你再看看。', m.photoMedia.mediaId)));
  return { candidates, notice: '云端识图暂不可用，已改为本机比对最多 32 张公开缩略图；本机只比对颜色和轮廓，结果需人工确认。' };
}

export async function lookup(
  image: HTMLImageElement, crop: Crop, scope: SearchArea, enabled: boolean, signal: AbortSignal,
): Promise<Lookup> {
  if (!scope.area.trim() && !scope.point) throw new Error('请先告诉我在哪里遇到了它。');
  if (!enabled && !preview) {
    return localLookup(image, crop, scope, signal);
  }
  let result: IdentifyResult;
  try {
    result = await identify({
      cropImageDataUrl: cropForIdentification(image, crop),
      areaHint: scope.area.trim() || undefined,
      location: scope.point,
    }, signal);
  } catch (error) {
    signal.throwIfAborted();
    if (!preview && error instanceof Error && 'code' in error && error.code === 'IDENTIFY_UNAVAILABLE') {
      return localLookup(image, crop, scope, signal);
    }
    throw error;
  }
  signal.throwIfAborted();
  const candidates = await Promise.all(result.candidates.map((c) =>
    candidate(c.entityId, c.reason, c.coverMedia.mediaId)));
  return { result, candidates };
}

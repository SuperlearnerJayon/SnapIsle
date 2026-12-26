import type { IdentifyRequest, IdentifyResult } from '@/contracts/types';
import type { Store } from '@/server/db';
import { DomainError } from '@/server/errors';
import { readThumbnail } from '@/server/media';
import { vision } from './model';
import { describe, nearby, recall } from './references';

/** 识别只提供建议，不保存裁片，也不写入收藏或公共档案。 */
export async function identify(store: Store, request: IdentifyRequest): Promise<IdentifyResult> {
  const pool = nearby(store.db, request.location);
  const model = vision(request.cropImageDataUrl);
  try {
    const { visualSummary, suggestedModelHint, keywords } = await model.fingerprint();
    const references = recall(store.db, pool, keywords);
    // 空列表也要精排，由模型区分现实中的新对象与非现实内容。
    const result = await model.rank(references.map(({ entityId, mediaId }) => ({
      entityId, thumbnail: readThumbnail(store, mediaId),
    })));
    const allowed = new Map(references.map(ref => [ref.entityId, ref]));
    const candidates = result.candidates.map(candidate => {
      const ref = allowed.get(candidate.entityId);
      if (!ref) throw new DomainError('IDENTIFY_PARSE_FAILED', '识图结果包含未知或重复的候选');
      allowed.delete(candidate.entityId);
      return { ...candidate, ...describe(store.db, ref) };
    });
    return {
      ...result, visualSummary, suggestedModelHint,
      candidates: candidates.sort((a, b) => b.confidence - a.confidence),
      canCreatePublicEntity: result.status === 'NO_MATCH',
    };
  } catch (error) {
    if (!(error instanceof DomainError && error.code === 'IDENTIFY_TIMEOUT')) throw error;
    return {
      status: 'TIMEOUT', visualSummary: '', suggestedModelHint: 'object',
      candidates: [], canCreatePublicEntity: false,
    };
  }
}

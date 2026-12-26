import type { IdentifyRequest, IdentifyResult } from '@/contracts/types';
import type { Store } from '@/server/db';
import { DomainError } from '@/server/errors';
import { readThumbnail } from '@/server/media';
import { contactSheets } from './contact-sheet';
import { vision } from './model';
import { describe, recall, smallReferencePool, verifyReferences, type RecalledReference } from './references';

function validateNumbers(numbers: readonly number[], count: number): void {
  if (numbers.some(number => number < 1 || number > count) || new Set(numbers).size !== numbers.length) {
    throw new DomainError('IDENTIFY_PARSE_FAILED', '识图结果包含未知或重复的参照编号');
  }
}

type Vision = ReturnType<typeof vision>;
type Ranked = Awaited<ReturnType<Vision['rank']>> & Awaited<ReturnType<Vision['fingerprint']>>;

function present(
  db: Store['db'], result: Ranked, selected: RecalledReference[],
  recallLimit?: { dense: boolean; truncatedTie: boolean; distinctive: Set<string> },
): IdentifyResult {
  validateNumbers(result.candidates.map(candidate => candidate.number), selected.length);
  const candidates = result.candidates.map(({ number, ...candidate }) => {
    const ref = selected[number - 1];
    return { ...candidate, entityId: ref.entityId, ...describe(db, ref) };
  }).sort((a, b) => b.confidence - a.confidence);

  if (result.status === 'INCONCLUSIVE' || (result.status === 'NO_MATCH' && recallLimit?.dense)) {
    throw new DomainError('IDENTIFY_INCONCLUSIVE', '还无法排除相似对象，请再拍一张细节或先私存');
  }
  let status = result.status;
  if (status === 'MATCHED' && (!result.features.marks.length ||
    (recallLimit?.truncatedTie && !recallLimit.distinctive.has(candidates[0].entityId)))) {
    status = 'AMBIGUOUS';
  }
  return {
    status, visualSummary: result.visualSummary, suggestedModelHint: result.suggestedModelHint, candidates,
    ...(result.status === 'REJECTED_NON_PHYSICAL' ? { rejectionReason: result.rejectionReason } : {}),
    canCreatePublicEntity: status === 'NO_MATCH',
  };
}

async function identifyRanked(store: Store, request: IdentifyRequest, model: Vision): Promise<IdentifyResult> {
  const { db } = store;
  const extracted = await model.fingerprint();
  const { references, distinctive, protectedIndex, truncatedTie } = recall(db, request, extracted.features, extracted.suggestedModelHint);
  verifyReferences(db, references);
  const thumbnails = references.map(({ mediaId }) => readThumbnail(store, mediaId));
  const dense = references.length > 5;
  let chosen = references.map((_, index) => index + 1);
  if (dense) {
    const sheets = await contactSheets(thumbnails);
    verifyReferences(db, references);
    const { numbers } = await model.shortlist(sheets);
    validateNumbers(numbers, references.length);
    chosen = numbers;
    if (protectedIndex >= 0 && !chosen.includes(protectedIndex + 1)) chosen.push(protectedIndex + 1);
  }
  verifyReferences(db, references);
  const result = await model.rank(chosen.map(number => thumbnails[number - 1]));
  verifyReferences(db, references);
  return present(db, { ...extracted, ...result }, chosen.map(number => references[number - 1]), {
    dense, truncatedTie, distinctive,
  });
}

/** 识别只提供建议，不保存裁片，也不写入收藏或公共档案。 */
export async function identify(store: Store, request: IdentifyRequest): Promise<IdentifyResult> {
  const model = vision(request.cropImageDataUrl);
  const { db } = store;
  try {
    const references = model.provider === 'deepseek' ? smallReferencePool(db, request) : null;
    if (!references) return await identifyRanked(store, request, model);
    verifyReferences(db, references);
    const result = await model.identifySmall(references.map(({ mediaId }) => readThumbnail(store, mediaId)));
    verifyReferences(db, references);
    return present(db, result, references);
  } catch (error) {
    if (!(error instanceof DomainError && error.code === 'IDENTIFY_TIMEOUT')) throw error;
    return {
      status: 'TIMEOUT', visualSummary: '', suggestedModelHint: 'object',
      candidates: [], canCreatePublicEntity: false,
    };
  }
}

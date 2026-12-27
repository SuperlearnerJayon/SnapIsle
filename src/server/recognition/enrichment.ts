import type { Store } from '@/server/db';
import { readThumbnail } from '@/server/media';
import { saveVisualFeatures } from './features';
import { vision, visionEnabled } from './model';

const running = new Set<string>();

/** 建档后仅发送公开缩略图。失败时，建档事务写入的手填词仍可检索。 */
export async function enrichPublicContribution(store: Store, contributionId: string): Promise<void> {
  if (!visionEnabled() || running.has(contributionId)) return;
  running.add(contributionId);
  try {
    const source = store.db.prepare<[string], { mediaId: string }>(`
      SELECT c.mediaId FROM contributions c WHERE c.contributionId = ? AND c.status = 'ACTIVE'
        AND NOT EXISTS (SELECT 1 FROM contributionVisualFeatures f WHERE f.contributionId = c.contributionId)
    `).get(contributionId);
    if (!source) return;
    const thumbnail = readThumbnail(store, source.mediaId);
    const { features } = await vision('data:image/webp;base64,' + thumbnail.toString('base64')).fingerprint();
    saveVisualFeatures(store, contributionId, features);
  } catch {
    // 图片撤回、模型不可用或无法解析均不影响已完成的建档。
  } finally {
    running.delete(contributionId);
  }
}

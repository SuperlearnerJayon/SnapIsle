import { z } from 'zod';
import type { Store } from '@/server/db';

const phrase = z.string().trim().max(64);
const terms = z.array(phrase.min(1)).max(12);
export const visualFeatures = z.object({
  category: phrase, colors: terms, patterns: terms, marks: terms, context: terms,
  mobility: z.enum(['FIXED', 'MOVABLE', 'UNKNOWN']),
});
export type VisualFeatures = z.infer<typeof visualFeatures>;

export const visualFeatureSchema = `
  CREATE TABLE IF NOT EXISTS contributionVisualFeatures (
    contributionId TEXT PRIMARY KEY REFERENCES contributions(contributionId),
    features TEXT NOT NULL
  );
  CREATE TRIGGER IF NOT EXISTS revokeVisualFeatures AFTER UPDATE OF status ON contributions
    WHEN NEW.status = 'REVOKED'
    BEGIN DELETE FROM contributionVisualFeatures WHERE contributionId = OLD.contributionId; END;
`;

/** 只有写入时仍有效的同一来源可入库，重复抽取不覆盖原记录。 */
export function saveVisualFeatures({ db }: Store, contributionId: string, features: VisualFeatures): void {
  db.prepare(`
    INSERT INTO contributionVisualFeatures (contributionId, features)
    SELECT contributionId, ? FROM contributions WHERE contributionId = ? AND status = 'ACTIVE'
    ON CONFLICT(contributionId) DO NOTHING
  `).run(JSON.stringify(features), contributionId);
}

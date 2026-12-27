import { nearbyMeters } from '@/contracts/nearby';
import type { IdentifyCandidate, IdentifyRequest } from '@/contracts/types';
import type { Store } from '@/server/db';
import { DomainError } from '@/server/errors';
import { mediaUrls } from '@/server/media';
import { visualFeatures, type VisualFeatures } from './features';

type Metadata = Pick<IdentifyCandidate, 'currentName' | 'summary' | 'zoneLabel'>;
type Reference = Pick<IdentifyCandidate, 'entityId' | 'distanceMeters'> & { mediaId: string };
export type RecalledReference = Reference & { visualSources: string[] };
type PublicRow = Reference & { zoneLabel: string; modelHint: string };

const normalize = (term: string) => term.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu, '');

function overlaps(left: string, right: string): boolean {
  const a = normalize(left);
  const b = normalize(right);
  if (!a || !b) return false;
  return a === b || (a.length >= 2 && b.length >= 2 && (a.includes(b) || b.includes(a)));
}

function countMatches(query: string[], terms: string[]): number {
  return query.filter(term => terms.some(candidate => overlaps(term, candidate))).length;
}

function manualHits(db: Store['db'], terms: string[]): Set<string> {
  const phrases = [...new Set(terms.map(term => term.trim()).filter(Boolean))];
  if (!phrases.length) return new Set();
  const expression = phrases.map(term => `"${term.replaceAll('"', '""')}"*`).join(' OR ');
  const rows = db.prepare<[string], { entityId: string }>(`
    SELECT entityId FROM entitySearch WHERE entitySearch MATCH ?
  `).all(expression);
  return new Set(rows.map(row => row.entityId));
}

function publicReferences(db: Store['db'], request: IdentifyRequest, limit = -1): PublicRow[] {
  const { lat, lng } = request.location;
  const params = { lat, lng, limit, nearbyMeters };
  return db.prepare<typeof params, PublicRow>(`
    SELECT r.entityId, r.mediaId, r.zoneLabel, e.modelHint,
      round(6371000 * acos(max(-1, min(1,
        sin(radians(@lat)) * sin(radians(r.lat)) +
        cos(radians(@lat)) * cos(radians(r.lat)) * cos(radians(r.lng - @lng))
      )))) AS distanceMeters
    FROM publicReferences r JOIN entities e ON e.entityId = r.entityId
    WHERE distanceMeters <= @nearbyMeters ORDER BY distanceMeters, r.entityId LIMIT @limit
  `).all(params);
}

export function smallReferencePool(db: Store['db'], request: IdentifyRequest): RecalledReference[] | null {
  const rows = publicReferences(db, request, 6);
  return rows.length > 5 ? null : rows.map(ref => ({ ...ref, visualSources: [] }));
}

export function recall(
  db: Store['db'], request: IdentifyRequest, query: VisualFeatures, modelHint: string,
) {
  const publicRows = publicReferences(db, request);
  const sources = db.prepare<[string], { entityId: string; contributionId: string; features: string }>(`
    SELECT c.entityId, c.contributionId, v.features FROM contributionVisualFeatures v
    JOIN contributions c ON c.contributionId = v.contributionId WHERE c.status = 'ACTIVE'
      AND c.entityId IN (SELECT value FROM json_each(?))
  `).all(JSON.stringify(publicRows.map(row => row.entityId)));
  const profiles = new Map<string, (VisualFeatures & { contributionId: string })[]>();
  for (const source of sources) {
    const profile = { ...visualFeatures.parse(JSON.parse(source.features)), contributionId: source.contributionId };
    const existing = profiles.get(source.entityId);
    if (existing) existing.push(profile);
    else profiles.set(source.entityId, [profile]);
  }

  const generic = manualHits(db, [query.category, ...query.colors, ...query.patterns]);
  const manualMarks = manualHits(db, query.marks);
  const area = [request.location.zoneLabel];
  const candidates = publicRows.map(ref => {
    const profilesForEntity = profiles.get(ref.entityId) ?? [];
    const marks = query.marks.filter(term => profilesForEntity.some(profile => profile.marks.some(mark => overlaps(term, mark))));
    const visual = profilesForEntity.reduce((best, profile) => Math.max(best,
      (overlaps(query.category, profile.category) ? 8 : 0) +
      4 * countMatches(query.patterns, profile.patterns) + 3 * countMatches(query.colors, profile.colors),
    ), 0);
    const score = 24 * marks.length + (manualMarks.has(ref.entityId) ? 10 : 0) + visual +
      (generic.has(ref.entityId) ? 2 : 0) + (ref.modelHint === modelHint ? 3 : 0);
    const context = [ref.zoneLabel, ...profilesForEntity.flatMap(profile => profile.context)];
    const locality = Number(countMatches(area, context) > 0) * 2 + Number(countMatches(query.context, context) > 0);
    return { ref: { ...ref, visualSources: profilesForEntity.map(profile => profile.contributionId) }, marks, score, locality };
  });
  const markFrequency = new Map<string, number>();
  for (const { marks } of candidates) for (const mark of marks) {
    markFrequency.set(mark, (markFrequency.get(mark) ?? 0) + 1);
  }
  const sorted = candidates.map(candidate => ({
    ...candidate, distinct: candidate.marks.some(mark => markFrequency.get(mark) === 1),
  })).sort((a, b) =>
    b.score - a.score || Number(b.distinct) - Number(a.distinct) || b.locality - a.locality ||
    (query.mobility === 'FIXED'
      ? (a.ref.distanceMeters ?? 0) - (b.ref.distanceMeters ?? 0) : 0) ||
    a.ref.entityId.localeCompare(b.ref.entityId),
  );

  const tiedAt = (limit: number) => sorted.length > limit && sorted[limit - 1].score === sorted[limit].score;
  const limit = tiedAt(16) ? 32 : 16;
  const chosen = sorted.slice(0, limit);
  return {
    references: chosen.map(row => row.ref),
    distinctive: new Set(chosen.filter(row => row.distinct).map(row => row.ref.entityId)),
    protectedIndex: chosen.findIndex(row => row.distinct),
    truncatedTie: tiedAt(limit),
  };
}

function currentMetadata(db: Store['db'], ref: Reference): Metadata {
  const metadata = db.prepare<[string, string], Metadata>(`
    SELECT currentName, summary, zoneLabel FROM publicReferences WHERE entityId = ? AND mediaId = ?
  `).get(ref.entityId, ref.mediaId);
  if (!metadata) throw new DomainError('CONFLICT', '公开参照图已变更，请重新识别');
  return metadata;
}

export function verifyReferences(db: Store['db'], references: readonly RecalledReference[]): void {
  const activeSource = db.prepare(`SELECT 1 FROM contributions WHERE contributionId = ? AND status = 'ACTIVE'`);
  for (const ref of references) {
    currentMetadata(db, ref);
    if (ref.visualSources.some(source => !activeSource.get(source))) {
      throw new DomainError('CONFLICT', '公开参照图已变更，请重新识别');
    }
  }
}

export function describe(db: Store['db'], ref: Reference) {
  return { ...currentMetadata(db, ref), distanceMeters: ref.distanceMeters, coverMedia: mediaUrls(ref.mediaId) };
}

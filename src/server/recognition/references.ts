import type { IdentifyCandidate, IdentifyRequest } from '@/contracts/types';
import type { Store } from '@/server/db';
import { DomainError } from '@/server/errors';
import { mediaUrls } from '@/server/media';

const radiusMeters = 3000;
const referenceLimit = 5;
const words = new Intl.Segmenter('zh-CN', { granularity: 'word' });

type Nearby = Pick<IdentifyCandidate, 'entityId' | 'distanceMeters'>;
type Reference = Nearby & { mediaId: string };
type Metadata = Pick<IdentifyCandidate, 'currentName' | 'summary' | 'zoneLabel'>;

/** 用球面余弦算距离；手选片区只参与筛选和排序，不展示为实测距离。 */
export function nearby(db: Store['db'], location: IdentifyRequest['location']): Nearby[] {
  const point = location?.source === 'NONE' ? null : location;
  const params = { lat: point?.lat ?? null, lng: point?.lng ?? null, radiusMeters };
  const rows = db.prepare<typeof params, Nearby>(`
    SELECT entityId, round(6371000 * acos(min(1,
      sin(radians(@lat)) * sin(radians(lat)) +
      cos(radians(@lat)) * cos(radians(lat)) * cos(radians(lng - @lng))
    ))) AS distanceMeters
    FROM publicReferences
    WHERE @lat IS NULL OR distanceMeters <= @radiusMeters
    ORDER BY distanceMeters, entityId
  `).all(params);
  if (point?.source !== 'GPS') return rows.map(({ entityId }) => ({ entityId, distanceMeters: null }));
  return rows;
}

function searchTerms(keywords: string[]) {
  const terms = new Set<string>();
  for (const keyword of keywords) {
    terms.add(keyword);
    for (const word of words.segment(keyword)) {
      if (word.isWordLike) terms.add(word.segment);
    }
  }
  // 整词和分词均按 FTS5 字面量前缀查询，不将模型文本当作检索语法。
  return Array.from(terms, term => `"${term.replaceAll('"', '""')}"*`).join(' OR ') || '""';
}

export function recall(db: Store['db'], pool: Nearby[], keywords: string[]): Reference[] {
  // 指纹提取期间可能发生撤回，发送前重新从公开视图取封面。
  const params = { pool: JSON.stringify(pool), terms: searchTerms(keywords), referenceLimit };
  const rows = db.prepare<typeof params, Reference & { rank: number | null }>(`
    SELECT p.entityId, p.mediaId, json_extract(g.value, '$.distanceMeters') AS distanceMeters, hits.rank
    FROM json_each(@pool) g
    JOIN publicReferences p ON p.entityId = json_extract(g.value, '$.entityId')
    LEFT JOIN (SELECT entityId, rank FROM entitySearch WHERE entitySearch MATCH @terms) hits
      ON hits.entityId = p.entityId
    ORDER BY hits.rank IS NULL, hits.rank, g.key
    LIMIT @referenceLimit
  `).all(params);
  const hits = rows.filter(row => row.rank !== null);
  return hits.length ? hits : rows;
}

export function describe(db: Store['db'], ref: Reference) {
  // 精排后只返回仍有效的参照图，名称以此时的公共档案为准。
  const metadata = db.prepare<[string, string], Metadata>(`
    SELECT currentName, summary, zoneLabel FROM publicReferences WHERE entityId = ? AND mediaId = ?
  `).get(ref.entityId, ref.mediaId);
  if (!metadata) throw new DomainError('CONFLICT', '公开参照图已变更，请重新识别');
  return { ...metadata, distanceMeters: ref.distanceMeters, coverMedia: mediaUrls(ref.mediaId) };
}

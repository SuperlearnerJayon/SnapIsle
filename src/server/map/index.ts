import type { MapMarker, MapQuery, MapResponse } from '@/contracts/types';
import type { Store } from '@/server/db';
import { DomainError } from '@/server/errors';
import { mediaUrls } from '@/server/media';
import { readMapShare } from './shares';

type MarkerRow = Omit<MapMarker, 'photoMedia' | 'isOverlapShared'> & { mediaId: string };
type Bounds = { west: number; south: number; east: number; north: number };

const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

function parseBounds(bbox: string): Bounds {
  const parts = bbox.split(',').map(part => part.trim());
  if (parts.length !== 4 || parts.some(part => !decimal.test(part))) {
    throw new DomainError('VALIDATION_ERROR', 'bbox 必须包含西、南、东、北四个坐标');
  }
  const [west, south, east, north] = parts.map(Number);
  if (west < -180 || east > 180 || south < -90 || north > 90 || west > east || south > north) {
    throw new DomainError('VALIDATION_ERROR', 'bbox 坐标超出范围或顺序不正确');
  }
  return { west, south, east, north };
}

function personalMarkers({ db }: Store, userId: string): MarkerRow[] {
  return db.prepare<[string], MarkerRow>(`
    SELECT p.personalEntityId AS markerId, p.personalEntityId, p.entityId, p.privateName AS title,
           m.lat, m.lng, m.zoneLabel, m.mediaId
    FROM personalEntities p
    JOIN memories m ON m.rowid = (
      SELECT rowid FROM memories
      WHERE personalEntityId = p.personalEntityId AND ownerUserId = p.ownerUserId
        AND source IN ('GPS', 'MANUAL_ZONE') AND lat IS NOT NULL AND lng IS NOT NULL AND zoneLabel IS NOT NULL
      ORDER BY julianday(takenAt) DESC, rowid DESC LIMIT 1
    )
    WHERE p.ownerUserId = ? AND p.entityId IS NOT NULL AND p.collected = 1 ORDER BY p.slotIndex
  `).all(userId);
}

const publicMarkers = `
  SELECT r.entityId AS markerId, r.entityId, NULL AS personalEntityId, r.currentName AS title,
         r.lat, r.lng, r.zoneLabel, r.mediaId
  FROM publicReferences r`;

function overlapMarkers(store: Store, userId: string, entityIds: string[], shareCode?: string): MarkerRow[] {
  if (!shareCode) throw new DomainError('VALIDATION_ERROR', 'OVERLAP 需要 X-Map-Share 分享码');
  const { db } = store;
  return db.transaction(() => {
    const share = readMapShare(store, userId, shareCode);
    return db.prepare<[string, string, string, string], MarkerRow>(`
      ${publicMarkers}
      JOIN personalEntities owner ON owner.entityId = r.entityId AND owner.ownerUserId = ? AND owner.collected = 1
      JOIN personalEntities viewer ON viewer.entityId = r.entityId AND viewer.ownerUserId = ? AND viewer.collected = 1
      WHERE r.entityId IN (SELECT value FROM json_each(?))
        AND r.entityId IN (SELECT value FROM json_each(?))
      ORDER BY r.entityId
    `).all(share.ownerUserId, userId, share.entityIds, JSON.stringify(entityIds));
  })();
}

export function getMap(store: Store, userId: string, query: MapQuery, shareCode?: string): MapResponse {
  const { mode, bbox } = query;
  const bounds = bbox === undefined ? null : parseBounds(bbox);
  let rows: MarkerRow[];
  switch (mode) {
    case 'PERSONAL':
      rows = personalMarkers(store, userId);
      break;
    case 'PUBLIC':
      rows = store.db.prepare<[], MarkerRow>(`${publicMarkers} ORDER BY r.entityId`).all();
      break;
    case 'OVERLAP':
      rows = overlapMarkers(store, userId, query.entityId, shareCode);
      break;
  }
  if (bounds) {
    rows = rows.filter(({ lat, lng }) =>
      lng >= bounds.west && lng <= bounds.east && lat >= bounds.south && lat <= bounds.north,
    );
  }
  const markers = rows.map(({ mediaId, ...marker }) => ({
    ...marker, photoMedia: mediaUrls(mediaId), isOverlapShared: mode === 'OVERLAP',
  }));
  return { mode, markers };
}

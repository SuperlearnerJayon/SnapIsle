import type { GeoPoint } from './types';

// 校园和附近街区共用同一查找半径，手动标记的是真实拍摄点。
export const nearbyMeters = 5000;
type Point = Pick<GeoPoint, 'lat' | 'lng'>;
export function distanceMeters(a: Point, b: Point) {
  const rad = Math.PI / 180;
  const cos = Math.sin(a.lat * rad) * Math.sin(b.lat * rad) +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos((a.lng - b.lng) * rad);
  return Math.round(6371000 * Math.acos(Math.min(1, Math.max(-1, cos))));
}

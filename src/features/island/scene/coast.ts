import { islandScale } from '@/contracts/world';

// 沙滩、浪花和可行走区域共用同一条极坐标岸线。
export const seaLevel = -1.67;
export const shore = { x: 15.4 * islandScale, z: 12.4 * islandScale, sand: 1.088, segments: 80 };
export function radiusAt(angle: number) {
  return 1 + 0.035 * Math.cos(7 * angle) + 0.023 * Math.sin(9 * angle + 1) + 0.041 * Math.sin(4 * angle);
}

export function insideIsland(x: number, z: number, margin = 0.6) {
  const u = x / shore.x, v = z / shore.z;
  return Math.hypot(u, v) < radiusAt(Math.atan2(v, u)) - margin * 0.105;
}

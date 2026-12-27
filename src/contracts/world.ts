// 岛内坐标统一使用场景单位，放置和存档共用同一片椭圆区域。
export const islandScale = 1.18;
export const placementRadii = { x: 14 * islandScale, z: 11 * islandScale };
export function withinPlacement(x: number, z: number) {
  return Math.hypot(x / placementRadii.x, z / placementRadii.z) <= 1;
}

export const themes = ['meadow', 'pets', 'music', 'city', 'garden'] as const;
export type Theme = (typeof themes)[number];
export const presetKinds = ['pine', 'cottage'] as const;
export type PresetPose = {
  kind: (typeof presetKinds)[number];
  index: number;
  x: number;
  z: number;
  rotationY: number;
};
export type IslandInfo = { id: string; name: string; theme: Theme; presets?: PresetPose[] };
export type Place = { id: string; island: string; x?: number; z?: number; rotationY?: number };
export type World = { version: number; islands: IslandInfo[]; places: Place[] };
export const originalWorld: World = {
  version: 0,
  islands: [{ id: 'home', name: '我的岛', theme: 'meadow' }],
  places: [],
};

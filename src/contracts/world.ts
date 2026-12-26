export const themes = ['meadow', 'pets', 'music', 'city', 'garden'] as const;
export type Theme = (typeof themes)[number];
export type IslandInfo = { id: string; name: string; theme: Theme };
export type Place = { id: string; island: string; x?: number; z?: number; rotationY?: number };
export type World = { version: number; islands: IslandInfo[]; places: Place[] };
export const originalWorld: World = {
  version: 0,
  islands: [{ id: 'home', name: '我的岛', theme: 'meadow' }],
  places: [],
};

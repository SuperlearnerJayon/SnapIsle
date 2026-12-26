import type { Slot } from './model';
import type { World, IslandInfo } from '@/contracts/world';
export interface Scene {
  edit(enabled: boolean): void;
  overview(enabled: boolean): void;
  positions(): { id: string; x: number; z: number }[];
  focusItem(id: string): void;
  day(night: boolean): void;
  release(): void;
  reset(): void;
  zoom(factor: number): void;
  destroy(): void;
}
export function createWalk(
  canvas: HTMLCanvasElement,
  slots: Slot[],
  onPick: (id: string) => void,
  onBlank: () => void,
  night: boolean,
  config: { world: World; active: IslandInfo; visit: (id: string) => void },
): Scene;

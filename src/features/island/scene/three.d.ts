import type { Slot } from './model';
import type { World, IslandInfo } from '@/contracts/world';
import type { Behavior } from './layout';
export type Light = 'day' | 'sunset' | 'night';
export interface Scene {
  edit(enabled: boolean): void;
  depart(id: string): Promise<void>;
  cross(id: string): void;
  overview(enabled: boolean): void;
  positions(): { id: string; x: number; z: number; rotationY: number; behavior?: Behavior }[];
  /** Top of the current model, in client CSS pixels. Null for an unplaced item. */
  anchor(id: string): { x: number; y: number } | null;
  omitted(): string[];
  focusItem(id: string): void;
  day(light: Light): void;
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
  light: Light,
  config: { context: WebGL2RenderingContext; world: World; active: IslandInfo; visit: (id: string) => void; arrivalId?: string },
): Scene;

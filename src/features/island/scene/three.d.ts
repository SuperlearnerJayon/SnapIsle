import type { Slot } from './model';
import type { World, IslandInfo, PresetPose } from '@/contracts/world';
import type { Behavior } from './layout';
export type Light = 'day' | 'sunset' | 'night';
export interface Scene {
  edit(enabled: boolean): void;
  positions(): { id: string; x: number; z: number; rotationY: number; behavior?: Behavior }[];
  presets(): PresetPose[];
  omitted(): string[];
  day(light: Light): void;
  reset(): void;
  destroy(): void;
}
export function createWalk(
  canvas: HTMLCanvasElement,
  slots: Slot[],
  onPick: (id: string) => void,
  light: Light,
  config: { context: WebGL2RenderingContext; world: World; active: IslandInfo; boatMarker: HTMLButtonElement; onBoat: () => void; arrivalId?: string },
): Scene;

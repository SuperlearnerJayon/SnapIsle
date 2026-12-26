import type { Slot } from './model';
export interface Scene {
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
): Scene;

import type { Theme } from '@/contracts/world';
import { flowerGarden, petHouse } from './gardenPets';
import { lighthouse } from './lighthouse';
import { recordPlayer, skyline } from './musicCity';

type Solid = (color: string, x: number, y: number, z: number, w: number, h: number, d: number,
  yaw?: number, pitch?: number, roll?: number) => void;

// 地标只描述局部几何与配色，共用场景的材质、合批和资源释放。
export interface Palette {
  accent: string;
  box: Solid;
  cyl(color: string, x: number, y: number, z: number, radius: number, height: number,
    segments?: number, topRatio?: number, pitch?: number, yaw?: number): void;
  rock(color: string, x: number, y: number, z: number, w: number, h: number, d: number, yaw?: number): void;
  lit(x: number, y: number, z: number, w: number, h: number, d: number): void;
}

export const landmarks: Record<Theme, (p: Palette) => void> = {
  meadow: lighthouse, pets: petHouse, garden: flowerGarden, music: recordPlayer, city: skyline,
};

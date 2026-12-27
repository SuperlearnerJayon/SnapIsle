import * as T from 'three';
import type { Theme } from '@/contracts/world';

type VesselKind = 'sloop' | 'trawler' | 'ferry';
type Point = [x: number, y: number, z: number];
type Layer = [height: number, scale: number];

const cream = 0xfff3d4, bark = 0x704535, glass = 0x26516a;
const grass = {
  meadow: 0x9bcd76, pets: 0xc2d874, music: 0xa9c9ae, city: 0xcfce8b, garden: 0x8fcc77,
} satisfies Record<Theme, number>;
const hull = { sloop: 0x287f96, trawler: 0xd84f39, ferry: 0x284976 } satisfies Record<VesselKind, number>;

// 展开索引后按面计算法线，让接缝和折角保持清晰。
function model() {
  const positions: number[] = [];
  const colors: number[] = [];
  const tint = new T.Color();

  function triangle(color: number, a: Point, b: Point, c: Point) {
    positions.push(...a, ...b, ...c);
    tint.setHex(color);
    for (let i = 0; i < 3; i++) colors.push(tint.r, tint.g, tint.b);
  }

  function shape(color: number, geometry: T.BufferGeometry, [x, y, z]: Point) {
    const p = geometry.getAttribute('position'), index = geometry.index;
    tint.setHex(color);
    for (let i = 0; i < (index?.count ?? p.count); i++) {
      const j = index ? index.getX(i) : i;
      positions.push(x + p.getX(j), y + p.getY(j), z + p.getZ(j));
      colors.push(tint.r, tint.g, tint.b);
    }
  }

  function box(color: number, center: Point, size: Point, tilt = 0) {
    shape(color, new T.BoxGeometry(...size).rotateZ(tilt), center);
  }

  function rock(color: number, center: Point, radii: Point) {
    shape(color, new T.IcosahedronGeometry().scale(...radii), center);
  }

  // 轮廓从上方看为逆时针。自水下向上连接两圈侧壁并封顶，水下不封底。
  function tiers(
    outline: [x: number, z: number][],
    middle: Layer,
    top: Layer,
    baseScale: number,
    palette: [lower: number, upper: number, surface: number],
  ) {
    const ring = (y: number, scale: number): Point[] => outline.map(([x, z]) => [x * scale, y, z * scale]);
    const rings = [ring(-0.08, baseScale), ring(...middle), ring(...top)];
    for (let i = 0; i < outline.length; i++) {
      const j = (i + 1) % outline.length;
      for (let k = 0; k < 2; k++) {
        const low = rings[k], high = rings[k + 1];
        triangle(palette[k], low[i], low[j], high[i]);
        triangle(palette[k], high[i], low[j], high[j]);
      }
      triangle(palette[2], [0, top[0], 0], rings[2][i], rings[2][j]);
    }
  }

  function finish() {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    return geometry;
  }
  return { triangle, shape, box, rock, tiers, finish };
}

/** 远岛水线为 y = 0，地标正面朝 +Z。返回值由场景负责释放。 */
export function miniature(theme: Theme | 'chart' | 'lens' | 'journal' | 'pier'): T.BufferGeometry {
  const { shape, rock, box, tiers, finish } = model();
  tiers([
    [2.05, 0], [1.7, -0.67], [1.26, -1.19], [0.28, -1.48], [-0.49, -1.28],
    [-1.28, -1.18], [-1.83, -0.62], [-2.04, 0.12], [-1.7, 0.59], [-1.37, 1.13],
    [-0.58, 1.29], [0.18, 1.5], [0.94, 1.18], [1.55, 1.05], [1.76, 0.48],
  ], [0.14, 0.91], [0.23, 0.8], 1, [0xf8dc9c, 0x80ab5a, theme === 'chart' || theme === 'lens' || theme === 'journal' || theme === 'pier' ? grass.meadow : grass[theme]]);

  // 两边的松树错开高度，正面留出通向地标的沙地。
  for (const [x, z, h] of [[-1.15, -0.12, 1.06], [-0.94, 0.38, 0.6], [1.18, 0.07, 0.81]]) {
    box(bark, [x, 0.23 + h * 0.15, z], [0.1, h * 0.3, 0.1]);
    shape(0x38765a, new T.ConeGeometry(h * 0.31, h * 0.58, 7), [x, 0.23 + h * 0.47, z]);
    shape(0x79ae59, new T.ConeGeometry(h * 0.24, h * 0.56, 7), [x, 0.23 + h * 0.72, z]);
  }
  rock(0x6da450, [0.93, 0.34, 0.46], [0.32, 0.26, 0.24]);
  rock(0xb4b398, [-1.56, 0.15, 0.61], [0.27, 0.23, 0.24]);
  rock(0xf8dc9c, [0, 0.22, 0.74], [0.37, 0.045, 0.62]);
  shape(cream, new T.CylinderGeometry(0.73, 0.78, 0.13, 12), [0, 0.285, 0]);

  switch (theme) {
    case 'chart': {
      // 定位针下是摊开的折页地图。
      for (let i = -1; i <= 1; i++) {
        box(i === 0 ? 0xffdfa3 : cream, [i * 0.56, 0.45, 0], [0.57, 0.09, 1.2], i * 0.18);
        box(0x4db5b2, [i * 0.56, 0.514, 0.16 * i], [0.56, 0.018, 0.22], i * 0.18);
      }
      shape(0xeb563a, new T.ConeGeometry(0.37, 0.66, 16).rotateX(Math.PI), [0, 0.93, 0]);
      shape(0xe54831, new T.SphereGeometry(0.43, 16, 10), [0, 1.41, 0]);
      shape(cream, new T.CylinderGeometry(0.19, 0.19, 0.11, 16).rotateX(Math.PI / 2), [0, 1.43, 0.36]);
      break;
    }
    case 'lens': {
      // 搪瓷相机和肩带，镜头由同轴圆环叠出。
      for (const x of [-0.89, 0.89]) {
        box(bark, [x, 1.26, 0], [0.17, 0.2, 0.18]);
        box(0xd95033, [x * 1.1, 0.91, 0.05], [0.09, 0.82, 0.09], x * 0.23);
      }
      box(0x854739, [0, 0.42, 0], [1.57, 0.13, 0.68]);
      box(0xe16139, [0, 0.87, 0], [1.76, 0.85, 0.71]);
      box(0xffefd0, [0, 1.39, 0], [1.77, 0.31, 0.73]);
      box(0xffd692, [0, 1.61, 0], [0.65, 0.22, 0.5]);
      box(glass, [0, 1.6, 0.26], [0.46, 0.12, 0.08]);
      box(0xe75338, [-0.6, 1.59, 0], [0.3, 0.14, 0.37]);
      box(0x373b49, [0.58, 1.4, 0.37], [0.36, 0.19, 0.06]);
      box(cream, [0.58, 1.4, 0.41], [0.27, 0.13, 0.04]);
      for (const [r, z, color] of [[0.53, 0.38, bark], [0.49, 0.48, cream], [0.42, 0.57, 0x244353],
        [0.34, 0.65, 0x12253a], [0.28, 0.68, 0x306381], [0.19, 0.7, 0x19394c]]) {
        shape(color, new T.CylinderGeometry(r, r, 0.13, 28).rotateX(Math.PI / 2), [0, 0.98, z]);
      }
      rock(0xf4feff, [-0.12, 1.1, 0.78], [0.1, 0.1, 0.036]);
      rock(0x6cebd5, [0.14, 0.83, 0.78], [0.045, 0.045, 0.026]);
      break;
    }
    case 'journal': {
      // 展开的精装相册，书页边缘有分层和丝带书签。
      for (const side of [-1, 1]) {
        const angle = side * 0.23;
        box(0x215b50, [side * 0.57, 0.5, 0], [1.19, 0.09, 1.62], angle);
        for (let i = 0; i < 4; i++) {
          box(i % 2 ? cream : 0xeebc70, [side * 0.55, 0.57 + 0.06 * i, 0], [1.12, 0.06, 1.53], angle);
        }
        box(0x80cdc8, [side * 0.55, 0.795, -0.22], [0.8, 0.025, 0.69], angle);
        rock(0x60976a, [side * 0.58, 0.82, -0.09], [0.35, 0.08, 0.19]);
        rock(0xffad35, [side * 0.72, 0.88, -0.4], [0.105, 0.045, 0.105]);
        for (const z of [0.28, 0.44]) box(0xbb8951, [side * 0.56, 0.795, z], [0.68, 0.02, 0.05], angle);
      }
      box(0xd74431, [0.18, 0.73, 0.69], [0.12, 0.04, 0.7]);
      break;
    }
    case 'pier': {
      for (let i = 0; i < 8; i++) {
        box(i % 2 ? 0xd69157 : 0xba7143, [0.5, 0.24, 1.13 + i * 0.17], [0.68, 0.08, 0.15]);
        if (i % 3 === 1) for (const x of [0.18, 0.82]) box(bark, [x, 0.22, 1.13 + i * 0.17], [0.08, 0.5, 0.08]);
      }
      box(0xffdb93, [0, 0.81, 0], [1.48, 0.94, 1]);
      box(0x236862, [0.25, 0.72, 0.52], [0.35, 0.78, 0.06]);
      box(cream, [-0.36, 0.93, 0.52], [0.44, 0.43, 0.1]);
      for (const x of [-0.45, -0.27]) box(glass, [x, 0.93, 0.58], [0.14, 0.32, 0.04]);
      for (const side of [-1, 1]) box(0xc94530, [side * 0.42, 1.43, 0], [1.04, 0.16, 1.38], -side * 0.52);
      box(0x8e4c33, [-0.55, 1.55, -0.16], [0.27, 0.63, 0.27]);
      box(cream, [-0.55, 1.88, -0.16], [0.33, 0.12, 0.33]);
      break;
    }
    case 'meadow':
      shape(cream, new T.CylinderGeometry(0.26, 0.4, 1.05, 10), [0, 0.87, 0]);
      shape(0xcc543e, new T.CylinderGeometry(0.33, 0.37, 0.25, 10), [0, 0.86, 0]);
      box(bark, [0, 0.51, 0.37], [0.18, 0.32, 0.07]);
      shape(bark, new T.CylinderGeometry(0.43, 0.4, 0.09, 10), [0, 1.4, 0]);
      box(0xffcf55, [0, 1.6, 0], [0.42, 0.32, 0.42]);
      for (const x of [-0.23, 0.23]) box(bark, [x, 1.6, 0.2], [0.055, 0.33, 0.055]);
      shape(0xbf5135, new T.CylinderGeometry(0.06, 0.43, 0.29, 10), [0, 1.89, 0]);
      break;
    case 'pets':
      box(0xdb985c, [0, 0.8, 0], [1.08, 0.91, 0.86]);
      // 三棱柱补齐屋脊下的山墙。
      const gable = new T.CylinderGeometry(1, 1, 0.85, 3).rotateX(-Math.PI / 2).scale(0.64, 0.36, 1);
      shape(0xdb985c, gable, [0, 1.43, 0]);
      box(bark, [0, 0.68, 0.43], [0.55, 0.66, 0.06]);
      for (const s of [-1, 1]) {
        box(0xed714d, [s * 0.34, 1.55, 0], [1.03, 0.16, 1.09], -s * 0.73);
        rock(cream, [s * 0.34, 0.61, 0.53], [0.13, 0.16, 0.12]);
      }
      box(cream, [0, 0.61, 0.53], [0.69, 0.11, 0.11]);
      break;
    case 'music':
      for (const [radius, z, color] of [
        [0.82, 0, 0x37303f], [0.7, 0.05, 0x60546b], [0.61, 0.1, 0x292534],
        [0.33, 0.15, 0xcf70a0], [0.085, 0.2, cream],
      ]) {
        shape(color, new T.CylinderGeometry(radius, radius, 0.1, 18).rotateX(Math.PI / 2), [0, 1.15, z]);
      }
      break;
    case 'city':
      for (const [x, h, color] of [[-0.47, 1.12, 0xdc8160], [0, 1.68, 0x478fb1], [0.47, 0.84, 0xfab456]]) {
        box(color, [x, 0.35 + h / 2, 0], [0.45, h, 0.62]);
        for (let y = 0.56; y < h + 0.28; y += 0.29) box(cream, [x, y, 0.31], [0.25, 0.13, 0.035]);
      }
      break;
    case 'garden':
      box(0x547743, [0, 0.87, 0], [0.15, 1.05, 0.15]);
      for (const s of [-1, 1]) rock(0x72aa4a, [s * 0.23, 0.63, 0], [0.32, 0.16, 0.14]);
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4;
        rock(0xef92aa, [0.45 * Math.sin(a), 1.35 + 0.45 * Math.cos(a), 0], [0.3, 0.3, 0.23]);
      }
      rock(0xffcf55, [0, 1.35, 0.17], [0.37, 0.37, 0.21]);
      break;
  }
  return finish();
}

/** 船首朝 +X，水线为 y = 0。返回值由场景负责释放。 */
export function vessel(kind: VesselKind): T.BufferGeometry {
  const { box, triangle, tiers, finish } = model();
  tiers([
    [1.2, 0], [0.76, -0.32], [0.32, -0.4], [-0.92, -0.38], [-1.2, -0.25],
    [-1.2, 0.25], [-0.92, 0.38], [0.32, 0.4], [0.76, 0.32],
  ], [0.23, 0.98], [0.31, 1], 0.83, [hull[kind], cream, 0xe6a664]);

  switch (kind) {
    case 'sloop': {
      box(bark, [0.08, 1.16, 0], [0.055, 1.71, 0.055]);
      // 两面都铺帆布，单面材质下回航也能看到。
      function sail(color: number, a: Point, b: Point, c: Point) {
        triangle(color, a, b, c);
        triangle(color, c, b, a);
      }
      sail(cream, [0.055, 1.79, 0], [-1.03, 0.53, 0.22], [0.055, 0.46, 0]);
      sail(0xffbc38, [0.1, 1.66, 0], [0.16, 0.43, 0], [1.04, 0.51, -0.12]);
      sail(0xe94a39, [0.08, 2, 0], [-0.33, 1.93, 0], [0.08, 1.84, 0]);
      break;
    }
    case 'trawler':
      box(cream, [0.32, 0.54, 0], [0.69, 0.48, 0.57]);
      box(glass, [0.32, 0.68, 0], [0.57, 0.19, 0.59]);
      box(hull.trawler, [0.32, 0.82, 0], [0.84, 0.1, 0.69]);
      box(0xffbd43, [0.26, 0.97, 0], [0.15, 0.21, 0.15]);
      box(bark, [-0.34, 0.8, 0], [0.08, 1, 0.08]);
      box(bark, [-0.71, 0.89, 0], [1.14, 0.08, 0.08], -0.69);
      box(glass, [-1.1, 0.93, 0], [0.035, 0.55, 0.035]);
      box(0xffba45, [-1.1, 0.61, 0], [0.17, 0.18, 0.17]);
      break;
    case 'ferry':
      box(cream, [-0.1, 0.5, 0], [1.81, 0.4, 0.62]);
      for (let i = 0; i < 6; i++) box(glass, [-0.83 + i * 0.29, 0.52, 0], [0.2, 0.17, 0.64]);
      box(0x2d97ac, [-0.1, 0.72, 0], [1.94, 0.08, 0.72]);
      box(cream, [0.19, 0.9, 0], [0.9, 0.3, 0.5]);
      box(glass, [0.23, 0.93, 0], [0.75, 0.14, 0.52]);
      box(cream, [0.19, 1.07, 0], [1.01, 0.07, 0.59]);
      box(0xe7533c, [-0.58, 0.95, 0], [0.3, 0.46, 0.34], 0.14);
      box(hull.ferry, [-0.62, 1.18, 0], [0.31, 0.12, 0.35], 0.14);
      break;
  }
  return finish();
}

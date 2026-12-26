import type { IslandModelHint } from '@/contracts/types';
// Static model parts use group-local coordinates. Joint references drive only client animation.
export type Part = {
  op: 'box' | 'rock' | 'group' | 'cyl' | 'lit';
  parent: number;
  args: (string | number | boolean)[];
};
export type IslandModel = {
  parts: Part[];
  joints: { head: number; tail: number; ears: number[]; limbs: { g: number; p: number }[] };
  canopy: string[];
};
export function buildModel(kind: IslandModelHint, rgb?: number[]): IslandModel {
  const parts: Part[] = [],
    ears: number[] = [],
    limbs: { g: number; p: number }[] = [];
  let head = 0,
    tail = 0,
    groups = 0;
  function group(parent: number, ...args: number[]) {
    parts.push({ op: 'group', parent, args });
    return ++groups;
  }
  function primitive(op: Part['op']) {
    return (parent: number, ...args: Part['args']) => {
      parts.push({ op, parent, args });
    };
  }
  const box = primitive('box'),
    rock = primitive('rock'),
    cyl = primitive('cyl'),
    lit = primitive('lit');
  const { PI, sin, cos } = Math,
    TAU = 2 * PI;
  let seed = 19031;
  function R() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function range(a: number, b: number) {
    return a + (b - a) * R();
  }
  function clamp(n: number, a: number, b: number) {
    return Math.max(a, Math.min(n, b));
  }
  function pick(a: string[]) {
    return a[Math.floor(R() * a.length)];
  }
  function tint(hex: string, amount = 0.32) {
    if (!rgb) return hex;
    return (
      '#' +
      rgb
        .map((value, i) =>
          Math.round(parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) * (1 - amount) + value * amount)
            .toString(16)
            .padStart(2, '0'),
        )
        .join('')
    );
  }
  const body = 0,
    cafe = 0,
    tower = 0,
    tree = 0;
  const ink = '#37282a',
    snow = '#fff4db';
  const dog = kind === 'dog',
    coat = tint(dog ? '#cf773b' : '#f58a25', 0.53),
    mark = tint(dog ? '#954726' : '#bd571e', 0.25);
  const autumn = !rgb || rgb[0] >= rgb[1];
  const gold = ['#df7717', '#ee9220', '#faad1e', '#ffbd23', '#ffcd3b', '#ffdd54'];
  const canopy = (autumn ? gold : ['#4b8741', '#6d9e36', '#93b747', '#aaca4f', '#b9d762', '#bde169']).map(
    (c) => tint(c, 0.21),
  );
  const green = ['#668e50', '#52865a', '#7eaa56', '#98ba5c', '#aed16b'],
    wood = '#925839',
    bark = '#704535',
    cream = '#fff3d4';
  function flowers(p: number, x: number, z: number, hue: string, y = 0) {
    for (let j = 0; j < 5; j++) {
      let xx = x + range(-0.32, 0.32),
        zz = z + range(-0.25, 0.25),
        h = range(0.18, 0.38);
      box(p, '#638d34', xx, y + h * 0.5, zz, 0.035, h, 0.04);
      box(p, j === 1 ? '#fffdd9' : hue, xx, y + h, zz, 0.135, 0.101, 0.13, 0.24);
      box(p, '#fcb829', xx, y + h + 0.052, zz, 0.063, 0.031, 0.06);
    }
  }
  function bush(p: number, x: number, z: number, r: number, y = 0) {
    for (let j = 0; j < 4; j++)
      rock(
        p,
        green[j + 1],
        x + r * range(-0.62, 0.62),
        y + r * (0.31 + j * 0.09),
        z + r * range(-0.6, 0.6),
        r * 0.74,
        r * 0.75,
        r * 0.69,
        R(),
        true,
      );
  }
  function roof(p: number, x: number, y: number, z: number, w: number, d: number, h: number, c: string[]) {
    for (let i = 0; i < 6; i++) {
      let k = 1 - i * 0.143;
      box(p, i % 2 ? c[0] : c[1], x, y + (i * h) / 6, z, w * k, h / 6 + 0.045, d * k);
    }
  }
  function windows(p: number, x: number, y: number, z: number, w: number, h: number) {
    box(p, wood, x, y, z, w + 0.18, h + 0.18, 0.138);
    lit(p, x, y, z + 0.072, w, h, 0.068);
    box(p, wood, x, y, z + 0.13, 0.055, h, 0.048);
    box(p, wood, x, y + 0.13, z + 0.13, w, 0.06, 0.05);
    box(p, '#ffefcf', x, y - h * 0.5 - 0.074, z + 0.038, w + 0.28, 0.087, 0.26);
  }
  if (kind === 'cat' || dog) {
    box(body, coat, 0, 0.58, -0.14, 0.62, 0.562, 1.06);
    box(body, snow, 0, 0.48, 0.277, 0.53, 0.447, 0.32);
    head = group(body, 0, 0.98, 0.44);
    box(head, coat, 0, 0, 0, 0.86, 0.67, 0.657);
    box(head, snow, 0, -0.154, 0.325, 0.55, 0.27, 0.094);
    box(head, snow, 0, -0.078, 0.35, 0.148, 0.38, 0.058);
    for (let s of [-1, 1]) {
      box(head, ink, s * 0.229, 0.012, 0.342, 0.095, 0.121, 0.055);
      box(head, '#fffeef', s * 0.215, 0.046, 0.373, 0.033, 0.032, 0.014);
      const ear = group(head, s * 0.284, 0.31, -0.012);
      ears.push(ear);
      if (dog) {
        box(ear, mark, 0.16 * s, -0.15, 0, 0.212, 0.53, 0.434, 0, 0, s * 0.19);
        box(head, snow, 0, -0.1, 0.403, 0.404, 0.22, 0.224);
      } else {
        box(ear, coat, 0, 0.063, 0, 0.247, 0.226, 0.25);
        box(ear, coat, 0, 0.21, 0, 0.125, 0.138, 0.185);
        box(ear, '#f4a173', 0, 0.081, 0.128, 0.126, 0.139, 0.018);
        for (let j = 0; j < 2; j++) box(head, mark, s * 0.42, 0.05 - j * 0.121, 0, 0.031, 0.053, 0.55);
      }
      for (let side of [1, -1]) {
        let leg = group(body, s * 0.207, 0.47, side * 0.346 - 0.145);
        box(leg, coat, 0, -0.162, 0, 0.202, 0.336, 0.217);
        box(leg, snow, 0, -0.367, 0.031, 0.223, 0.202, 0.292);
        limbs.push({ g: leg, p: s * side });
      }
    }
    box(head, dog ? ink : '#cc6551', 0, -0.069, dog ? 0.526 : 0.404, dog ? 0.157 : 0.109, 0.074, 0.05);
    if (!dog) {
      for (let j = -1; j <= 1; j++)
        box(head, mark, j * 0.151, 0.286, 0.333, 0.068, j ? 0.106 : 0.169, 0.035);
      for (let j = 0; j < 3; j++) box(body, mark, 0, 0.79, -0.52 + j * 0.224, 0.644, 0.166, 0.096);
    } else {
      box(body, '#34957a', 0, 0.741, 0.29, 0.703, 0.178, 0.385);
      box(body, '#31986d', 0, 0.564, 0.484, 0.35, 0.35, 0.054, 0, 0, PI * 0.25);
    }
    tail = group(body, 0, 0.66, -0.661);
    if (dog) {
      box(tail, snow, 0, 0.19, 0, 0.238, 0.432, 0.24);
      box(tail, coat, 0, 0.39, -0.02, 0.255, 0.22, 0.28);
    } else {
      for (let n = 0; n < 5; n++)
        box(
          tail,
          n === 4 ? snow : n % 2 === 1 ? mark : coat,
          0,
          n * 0.157,
          n === 4 ? 0.096 : 0,
          0.15,
          0.185,
          0.17,
        );
    }
  } else if (kind === 'tree') {
    cyl(tree, bark, 0, 1.42, 0, 0.41, 2.84, 8, 0.57);
    for (let j = 0; j < 7; j++) {
      let f = group(tree, 0, 0, 0, j * 0.89);
      box(f, wood, 0.46, 2.24, 0, 0.245, 1.63, 0.24, 0, 0, -0.71);
      box(f, bark, 0.35, 0.21, 0, 0.22, 0.81, 0.22, 0, 0, -0.76);
    }
    for (let [x, y, z, r] of [
      [-1.35, 2.7, 0, 1.04],
      [1.26, 2.86, 0.22, 1.13],
      [0, 2.94, 0.88, 1.04],
      [0.24, 2.83, -1, 1.16],
      [-0.91, 3.68, 0.02, 1.24],
      [0.65, 3.77, 0.06, 1.38],
      [0, 4.47, -0.2, 1.16],
    ]) {
      rock(tree, canopy[y < 3 ? 1 : 3], x, y, z, r, r * 0.79, r, R());
      for (let j = 0; j < 10; j++) {
        let a = R() * TAU,
          l = range(0.48, 0.78) * r,
          h = range(-0.2, 0.46);
        let col = canopy[clamp(Math.floor((h + 0.4) * 4 + R() * 1.6 + (y - 2.4) * 0.65), 0, 5)];
        rock(tree, col, x + cos(a) * l, y + h * r, z + sin(a) * l, r * 0.58, r * 0.49, r * 0.6, R(), true);
      }
    }

    for (let j = 0; j < 120; j++) {
      let a = R() * TAU,
        l = range(0.35, 3.24);
      box(tree, pick(canopy), cos(a) * l, 0.026, sin(a) * l, 0.162, 0.017, 0.087, R() * TAU);
    }
  } else if (kind === 'cafe') {
    const red = tint('#cc4b32'),
      milk = '#ffe9bf',
      coffee = '#763e2e';
    box(cafe, '#b77549', 0, 0.18, 0, 3.9, 0.37, 2.86);
    box(cafe, milk, 0, 1.36, 0, 3.73, 2.26, 2.76);
    for (let x of [-1.76, 1.76]) for (let z of [-1.36, 1.36]) box(cafe, wood, x, 1.37, z, 0.13, 2.3, 0.14);
    for (let z of [-1.39, 1.39]) box(cafe, '#a65a35', 0, 2.27, z, 3.8, 0.165, 0.158);
    box(cafe, coffee, -0.41, 1, 1.4, 0.92, 2, 0.16);
    lit(cafe, -0.41, 1.35, 1.5, 0.59, 0.82, 0.048);
    box(cafe, '#ffbc5c', -0.13, 0.83, 1.52, 0.083, 0.083, 0.078);
    box(cafe, '#d9af7c', -0.41, 0.099, 1.71, 1.23, 0.21, 0.52);
    windows(cafe, 0.86, 1.22, 1.41, 1.02, 1.05);
    windows(cafe, -1.31, 1.21, 1.41, 0.49, 0.89);
    for (let side of [-1, 1]) {
      let end = group(cafe, 1.86 * side, 0, 0, side * PI * 0.5);
      windows(end, 0, 1.25, 0, 1.42, 1.07);
    }
    let back = group(cafe, 0, 0, -1.38, PI);
    windows(back, -0.88, 1.26, 0, 0.95, 0.91);
    windows(back, 0.88, 1.26, 0, 0.95, 0.91);
    for (let j = 0; j < 11; j++) {
      const c = j % 2 ? cream : tint('#e95a3c'),
        x = (j - 5) * 0.344;
      box(cafe, c, x, 2.22, 1.88, 0.346, 0.105, 1.02, 0, 0.31);
      box(cafe, c, x, 1.97, 2.35, 0.346, 0.22, 0.085);
    }
    roof(cafe, 0, 2.55, 0, 4.29, 3.29, 1.1, [red, '#e2653b']);
    box(cafe, coffee, 1.16, 3.36, -0.68, 0.43, 1.24, 0.45);
    box(cafe, red, 1.16, 4, -0.68, 0.54, 0.17, 0.55);
    cyl(cafe, '#ffe9b9', 0, 3.61, 0.09, 0.68, 0.075, 12);
    cyl(cafe, cream, 0, 3.88, 0.09, 0.36, 0.5, 12, 1.38);
    cyl(cafe, coffee, 0, 4.14, 0.09, 0.437, 0.021, 12);
    for (let j of [-1, 1]) box(cafe, cream, 0.533, 3.92 + j * 0.142, 0.088, 0.28, 0.075, 0.088);
    box(cafe, cream, 0.69, 3.92, 0.088, 0.079, 0.32, 0.09);
    for (let x of [-1.59, 1.58]) {
      cyl(cafe, '#ac4933', x, 0.24, 1.83, 0.19, 0.48, 7, 1.39);
      bush(cafe, x, 1.81, 0.36, 0.43);
      flowers(cafe, x, 1.83, '#ff785a', 0.64);
    }
    for (let s of [-1, 1]) {
      let stool = group(cafe, 1 + s * 0.61, 0, 2.85, 0.22 * s);
      box(stool, wood, 0, 0.25, 0, 0.36, 0.48, 0.36);
      box(stool, '#f1a742', 0, 0.5, 0, 0.46, 0.1, 0.46);
    }
    cyl(cafe, bark, 1, 0.35, 2.86, 0.087, 0.71);
    cyl(cafe, '#ffe6b1', 1, 0.767, 2.86, 0.478, 0.12, 10);
    cyl(cafe, cream, 0.9, 0.915, 2.86, 0.104, 0.17);
  } else if (kind === 'building') {
    box(tower, tint('#b26140'), 0, 1.95, 0, 2.12, 3.86, 2.05);
    for (let j of [0, 0.21, 2.26, 3.87]) box(tower, '#f1c994', 0, j + 0.1, 0, 2.34, 0.2, 2.26);
    for (let j = 0; j < 4; j++) {
      let f = group(tower, 0, 0, 0, (j * PI) / 2);
      cyl(f, wood, 0, 3.16, 1.09, 0.62, 0.16, 12, 1, PI / 2);
      cyl(f, '#fff5cb', 0, 3.16, 1.19, 0.508, 0.066, 12, 1, PI / 2);
      box(f, '#434342', 0, 3.32, 1.236, 0.065, 0.36, 0.045);
      box(f, '#434342', -0.12, 3.11, 1.24, 0.28, 0.062, 0.044, 0, 0, 0.46);
      windows(f, 0, 1.39, 1.08, 0.72, 1.12);
    }
    roof(tower, 0, 4.12, 0, 2.88, 2.8, 1.29, [tint('#266361'), tint('#387a76')]);
    cyl(tower, '#926243', 0, 5.75, 0, 0.042, 1.3);
    box(tower, '#f05f42', 0.31, 6.12, 0, 0.61, 0.36, 0.057);
  }
  return { parts, joints: { head, tail, limbs, ears }, canopy: kind === 'tree' ? canopy : [] };
}

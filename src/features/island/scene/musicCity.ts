import type { Palette } from './landmark';

const cream = '#fff3d4';
const brass = '#ffbf55';
const ink = '#2e2941';
const front = Math.PI / 2;

export function recordPlayer(p: Palette): void {
  // 木质机座，两侧音箱各有一大一小两个单元。
  p.box('#854455', 0, 0.61, 0.08, 1.46, 0.5, 1.28);
  p.box(p.accent, 0, 0.89, 0.08, 1.46, 0.12, 1.32);
  p.box(ink, 0, 0.61, 0.73, 1.05, 0.24, 0.06);
  p.lit(0, 0.61, 0.77, 0.54, 0.08, 0.04);
  for (const side of [-1, 1]) {
    const x = side * 1.01;
    p.box('#b96751', x, 0.9, 0.23, 0.56, 1.08, 0.84);
    p.box('#4a3046', x, 0.9, 0.66, 0.5, 0.98, 0.06);
    p.cyl(ink, x, 0.73, 0.7, 0.23, 0.08, 12, 1, front);
    p.cyl(p.accent, x, 0.73, 0.75, 0.14, 0.06, 12, 0.65, front);
    p.cyl(brass, x, 1.18, 0.7, 0.11, 0.08, 10, 1, front);
  }

  // 盘面后仰，逐层加厚同心圆，背面也能看见音轨和唱标。
  const tilt = 0.24;
  const cy = 2.16, cz = -0.18;
  const disc = (color: string, radius: number, depth: number) =>
    p.cyl(color, 0, cy, cz, radius, depth, 32, 1, front - tilt);
  disc(ink, 1.32, 0.2);
  disc('#534c69', 1.17, 0.23);
  disc('#252437', 1.08, 0.26);
  disc(cream, 0.56, 0.29);
  disc(p.accent, 0.49, 0.32);
  disc(brass, 0.13, 0.38);

  // 在盘面坐标中放置转轴、黄铜唱臂和唱头。
  function onDisc(y: number, depth: number): [number, number] {
    return [
      cy + y * Math.cos(tilt) + depth * Math.sin(tilt),
      cz - y * Math.sin(tilt) + depth * Math.cos(tilt),
    ];
  }
  p.cyl(brass, 0.94, ...onDisc(0.61, 0.22), 0.19, 0.28, 12, 1, front - tilt);
  p.cyl(ink, 0.94, ...onDisc(0.61, 0.37), 0.1, 0.04, 10, 1, front - tilt);
  p.box(brass, 0.745, ...onDisc(0.065, 0.28), 0.1, 1.16, 0.1, 0, -tilt, -0.34);
  p.box(cream, 0.55, ...onDisc(-0.48, 0.23), 0.21, 0.32, 0.22, 0, -tilt, -0.63);
}

export function skyline(p: Palette): void {
  // 主塔用两道竖肋把视线引向退台、灯室和四棱金顶。
  const blue = '#315477';
  p.box(p.accent, 0, 1.56, -0.24, 0.84, 2.4, 0.82);
  for (const x of [-0.29, 0.29]) p.box(cream, x, 1.85, 0.18, 0.09, 1.98, 0.1);
  p.box(blue, 0, 2.86, -0.24, 0.64, 0.3, 0.64);
  p.box(cream, 0, 3.04, -0.24, 0.55, 0.08, 0.55);
  p.lit(0, 3.21, -0.24, 0.37, 0.26, 0.37);
  p.cyl(brass, 0, 3.53, -0.24, 0.4, 0.38, 4, 0.22, 0, Math.PI / 4);
  p.cyl(blue, 0, 3.85, -0.24, 0.055, 0.3, 6, 0.45);

  // 左边是珊瑚色公寓，右边的圆楼用环形露台分层。
  p.box('#de7965', -0.83, 1.33, -0.05, 0.68, 1.94, 0.78);
  p.box(cream, -0.83, 2.33, -0.05, 0.76, 0.1, 0.86);
  p.box('#a95055', -0.93, 2.47, -0.12, 0.33, 0.18, 0.38);
  for (const y of [1.08, 1.54, 2]) p.box(blue, -0.83, y, 0.35, 0.46, 0.16, 0.06);
  p.lit(-0.96, 1.54, 0.39, 0.19, 0.15, 0.04);
  p.cyl('#4bb6ae', 0.88, 1.09, 0.16, 0.41, 1.46, 12);
  for (const y of [0.86, 1.34, 1.82]) p.cyl(cream, 0.88, y, 0.16, 0.46, 0.1, 12);
  p.cyl(blue, 0.88, 1.92, 0.16, 0.28, 0.12, 12);

  // 前排街铺和后排窄楼错开，绕岛时也能看出街区纵深。
  p.box('#8c87bc', 0.73, 1.25, -0.68, 0.54, 1.78, 0.54);
  p.box(blue, 0.73, 2.17, -0.68, 0.6, 0.1, 0.6);
  p.box(brass, -0.16, 0.81, 0.72, 1.12, 0.9, 0.68);
  p.box('#c45c50', -0.16, 1.26, 0.74, 1.22, 0.14, 0.8);
  p.box(blue, -0.16, 0.67, 1.07, 0.84, 0.62, 0.06);
  for (const x of [-0.42, 0.1]) p.lit(x, 0.73, 1.11, 0.24, 0.34, 0.04);
  p.box(cream, -0.16, 1.06, 1.13, 1.04, 0.09, 0.32, 0, 0.22);
}

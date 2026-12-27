import type { Palette } from './landmark';

export function lighthouse(p: Palette): void {
  const ivory = '#fff3d4', coral = '#e55040', navy = '#24465a', brass = '#ffbb54';

  // 色带共用交界半径，让十二棱塔身从石台向上连续收窄。
  p.cyl(navy, 0, 0.43, 0, 0.95, 0.14, 12, 0.96);
  p.cyl(ivory, 0, 0.93, 0, 0.88, 0.86, 12, 0.77 / 0.88);
  p.cyl(coral, 0, 1.64, 0, 0.77, 0.56, 12, 0.7 / 0.77);
  p.cyl(ivory, 0, 2.2, 0, 0.7, 0.56, 12, 0.63 / 0.7);
  p.cyl(coral, 0, 2.6, 0, 0.63, 0.24, 12, 0.6 / 0.63);

  // 海蓝门、两级踏步和黄铜包边的圆舷窗，朝向小径。
  p.box(navy, 0, 0.92, 0.8, 0.56, 0.86, 0.2);
  p.box('#238993', 0, 0.91, 0.91, 0.43, 0.75, 0.04);
  p.lit(0, 1.12, 0.934, 0.28, 0.17, 0.02);
  p.rock(brass, 0.13, 0.85, 0.95, 0.05, 0.05, 0.05);
  p.box('#c78c66', 0, 0.41, 1.1, 0.84, 0.1, 0.48);
  p.box('#f4c692', 0, 0.51, 0.99, 0.72, 0.1, 0.3);
  p.cyl(brass, 0, 2.18, 0.65, 0.2, 0.16, 10, 1, Math.PI / 2);
  p.cyl(navy, 0, 2.18, 0.735, 0.145, 0.03, 10, 1, Math.PI / 2);

  // 外挑的回廊。立柱错开正面，横杆沿八边形各边相接。
  p.cyl(navy, 0, 2.79, 0, 0.64, 0.14, 8, 1.5, 0, Math.PI / 8);
  p.cyl(ivory, 0, 2.91, 0, 1.04, 0.1, 8, 1, 0, Math.PI / 8);
  const half = Math.PI / 8, radius = 0.96;
  const inset = radius * Math.cos(half), width = 2 * radius * Math.sin(half);
  for (let i = 0; i < 8; i++) {
    const a = i * 2 * half;
    p.box(navy, radius * Math.sin(a + half), 3.1, radius * Math.cos(a + half), 0.05, 0.3, 0.05, a);
    p.box(navy, inset * Math.sin(a), 3.25, inset * Math.cos(a), width, 0.055, 0.055, a);
  }

  // 灯室与场景光晕同心，四角压条留出整面暖光。
  p.lit(0, 3.25, 0, 0.86, 0.6, 0.86);
  for (const x of [-0.42, 0.42]) {
    for (const z of [-0.42, 0.42]) p.box(navy, x, 3.25, z, 0.1, 0.62, 0.1);
  }
  p.cyl(navy, 0, 3.58, 0, 0.78, 0.08, 12);
  p.cyl(coral, 0, 3.86, 0, 0.85, 0.48, 12, 0.2);
  p.cyl(navy, 0, 4.16, 0, 0.17, 0.12, 8, 0.72);
  p.rock(brass, 0, 4.31, 0, 0.14, 0.14, 0.14);
}

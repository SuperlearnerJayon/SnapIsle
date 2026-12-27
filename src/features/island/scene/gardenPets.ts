import type { Palette } from './landmark';

export function petHouse(p: Palette): void {
  const honey = '#efb469';
  const cocoa = '#754138';
  const ivory = '#fff3cf';
  const slope = Math.PI / 4;

  // 菱形山墙的下半部藏进屋身，两翼屋檐之间露出一对尖耳。
  p.box(honey, 0, 1.06, 0, 1.88, 1.4, 1.48);
  p.box(honey, 0, 1.76, 0, 1.33, 1.33, 1.46, 0, 0, slope);
  for (const side of [-1, 1]) {
    p.box(p.accent, side * 0.5, 2.23, 0, 1.53, 0.2, 1.76, 0, 0, -side * slope);
    p.cyl(cocoa, side * 0.7, 2.55, -0.14, 0.49, 1.22, 4, 0.16, 0, slope);
    p.cyl('#ffac91', side * 0.7, 2.64, -0.01, 0.25, 0.66, 4, 0.06, -0.08, slope);
    p.lit(side * 0.94, 1.1, 0, 0.05, 0.44, 0.5);
  }

  // 骨头招牌略突出山墙，避开屋檐投影。
  p.box(ivory, 0, 2, 0.82, 0.64, 0.14, 0.2);
  for (const x of [-0.32, 0.32]) {
    p.rock(ivory, x, 1.93, 0.83, 0.13, 0.12, 0.12);
    p.rock(ivory, x, 2.07, 0.83, 0.13, 0.12, 0.12);
  }

  // 深色拱门衬出蜜糖色的肉垫和三枚趾印。
  p.box(cocoa, 0, 0.82, 0.77, 1, 0.72, 0.1);
  p.cyl(cocoa, 0, 1.18, 0.77, 0.5, 0.12, 12, 1, Math.PI / 2);
  p.rock(honey, 0, 1, 0.84, 0.24, 0.19, 0.07);
  for (const x of [-0.22, 0, 0.22]) {
    p.rock(honey, x, x === 0 ? 1.35 : 1.27, 0.84, 0.1, 0.12, 0.07);
  }
  p.box('#b87045', 0, 0.42, 1.03, 1.32, 0.12, 0.52);
  p.box('#ffd394', 0, 0.55, 0.91, 1.14, 0.14, 0.38);
}

export function flowerGarden(p: Palette): void {
  const stem = '#438655';
  const tilt = 0.62;
  const up = Math.sin(tilt);
  const front = Math.cos(tilt);
  p.cyl(stem, -0.16, 1.43, -0.1, 0.15, 2.14, 7, 0.72);

  // 花盘朝前上方倾斜，上缘后退，俯视时仍能看清花心和下缘的花瓣。
  p.rock('#599d57', -0.16, 2.37, -0.31, 0.53, 0.4, 0.39);
  for (let i = 0; i < 7; i++) {
    const angle = (i * 2 * Math.PI) / 7;
    const x = -0.16 + 0.74 * Math.sin(angle);
    const rise = 0.74 * Math.cos(angle);
    const pink = i === 0 ? '#ffc1bc' : i % 2 ? p.accent : '#ffabb5';
    p.rock(pink, x, 2.51 + rise * front, -0.1 - rise * up, 0.49, 0.48, 0.39, angle);
  }
  p.rock('#ffbd3e', -0.16, 2.51 + 0.3 * up, -0.1 + 0.3 * front, 0.57, 0.53, 0.48);
  p.rock('#fff29c', -0.31, 2.91, 0.49, 0.15, 0.13, 0.1);

  // 两层叶片围住茎脚，右前方一枝含苞的小花平衡偏左的主花。
  p.rock('#367d56', -0.61, 0.54, -0.37, 0.75, 0.23, 0.4, -0.42);
  p.rock('#559f58', 0.45, 0.55, -0.43, 0.8, 0.26, 0.42, 0.52);
  p.rock('#86c75a', -0.55, 0.66, 0.48, 0.8, 0.3, 0.43, 0.84);
  p.rock('#70b749', 0.4, 0.69, 0.53, 0.79, 0.29, 0.37, -0.76);
  p.rock('#95cf5e', -0.65, 1.16, 0.02, 0.66, 0.24, 0.36, 0.23);
  p.box(stem, 0.68, 0.99, 0.38, 0.13, 1.18, 0.13, 0, 0, -0.46);
  p.cyl('#6bae4e', 0.94, 1.48, 0.38, 0.09, 0.32, 6, 3);
  p.rock('#ff826d', 0.94, 1.75, 0.38, 0.31, 0.41, 0.3);
  p.rock('#ffbc91', 1.03, 1.79, 0.48, 0.21, 0.32, 0.22);
}

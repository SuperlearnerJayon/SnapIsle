import { z } from 'zod';
import type { SubjectOutline } from '@/contracts/types';

const coordinate = z.number().finite().min(0).max(1000);
const polygon = z.array(z.tuple([coordinate, coordinate])).min(3);
export const outline: z.ZodType<SubjectOutline> = polygon.max(96)
  .refine(points => Math.abs(points.reduce((sum, [x, y], i) => {
    const [nextX, nextY] = points[(i + 1) % points.length];
    return sum + x * nextY - y * nextX;
  }, 0)) > 1, '请圈出主体轮廓');

/** 模型会在弧线上密集采点。按相邻三角形面积简化闭合轮廓，留出手动补点的空间。 */
export const predictedOutline = polygon.max(512).transform(points => {
  while (points.length > 64) {
    let smallest = Infinity, remove = 0;
    for (let i = 0; i < points.length; i++) {
      const [x, y] = points[i];
      const [ax, ay] = points[(i + points.length - 1) % points.length];
      const [bx, by] = points[(i + 1) % points.length];
      const area = Math.abs((ax - x) * (by - y) - (ay - y) * (bx - x));
      if (area < smallest) { smallest = area; remove = i; }
    }
    points.splice(remove, 1);
  }
  return points;
}).pipe(outline);

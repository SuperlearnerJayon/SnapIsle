import { z } from 'zod';
import type { SubjectOutline } from '@/contracts/types';

const coordinate = z.number().finite().min(0).max(1000);
export const outline: z.ZodType<SubjectOutline> = z.array(z.tuple([coordinate, coordinate])).min(3).max(96)
  .refine(points => Math.abs(points.reduce((sum, [x, y], i) => {
    const [nextX, nextY] = points[(i + 1) % points.length];
    return sum + x * nextY - y * nextX;
  }, 0)) > 1, '请圈出主体轮廓');

import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { body, withUser } from '@/server/http';
import { imageDataUrl } from '@/server/media';
import { traceOutline } from '@/server/recognition/model';

const crop = z.object({ cropImageDataUrl: z.string().max(2_500_000).regex(imageDataUrl) }).strict();

// 仅处理用户确认的选区；不落盘，不创建实体，也不进入公开识别池。
export function POST(request: NextRequest) {
  return withUser(request, async () => {
    const input = await body(request, crop);
    return traceOutline(input.cropImageDataUrl);
  });
}

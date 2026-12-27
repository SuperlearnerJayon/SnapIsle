import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { body, withUser } from '@/server/http';
import { imageDataUrl, prepareImage } from '@/server/media';
import { vision } from '@/server/recognition/model';

const preview = z.object({ thumbnail: z.string().max(1_500_000).regex(imageDataUrl) }).strict();

// 只接受一张图，不把爱称、手记或档案标识交给模型；不落盘、不查公共候选。
export function POST(request: NextRequest) {
  return withUser(request, async () => {
    const input = await body(request, preview);
    const { thumbnail } = await prepareImage(input.thumbnail);
    return vision('data:image/webp;base64,' + thumbnail.toString('base64')).names();
  });
}

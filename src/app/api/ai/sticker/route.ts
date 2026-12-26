import type { NextRequest } from 'next/server';
import { body, withUser } from '@/server/http';
import { stickerRequest } from '@/server/http/requests';
import { createSticker } from '@/server/stickers';

export function POST(request: NextRequest) {
  return withUser(request, async (store, userId) => {
    return createSticker(store, userId, await body(request, stickerRequest));
  });
}

import type { NextRequest } from 'next/server';
import { withUser } from '@/server/http';
import { DomainError } from '@/server/errors';
import { readMedia } from '@/server/media';

export function GET(request: NextRequest, { params }: { params: Promise<{ mediaId: string }> }) {
  return withUser(request, async (store, userId) => {
    const { mediaId } = await params;
    const variant = request.nextUrl.searchParams.get('variant') ?? 'original';
    if (variant !== 'thumb' && variant !== 'original') {
      throw new DomainError('VALIDATION_ERROR', 'variant 必须为 thumb 或 original');
    }
    const { bytes, mime } = readMedia(store, userId, mediaId, variant);
    return new Response(new Uint8Array(bytes), { headers: { 'Content-Type': mime } });
  });
}

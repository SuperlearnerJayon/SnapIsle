import type { NextRequest } from 'next/server';
import { DomainError } from '@/server/errors';
import { withUser } from '@/server/http';
import { sculptPublic, surface, withPublicPhoto } from '@/server/keepsake';

export function GET(request: NextRequest, { params }: { params: Promise<{ contributionId: string }> }) {
  return withUser(request, async (store) => {
    const { contributionId } = await params;
    const part = request.nextUrl.searchParams.get('part');
    if (part === 'surface') {
      const bytes = await withPublicPhoto(store, contributionId, surface);
      return new Response(new Uint8Array(bytes), { headers: { 'Content-Type': 'image/webp' } });
    }
    if (part !== null) throw new DomainError('VALIDATION_ERROR', '未知的公开照片部件');
    return withPublicPhoto(store, contributionId, (photo, kind) => sculptPublic(contributionId, photo, kind));
  });
}

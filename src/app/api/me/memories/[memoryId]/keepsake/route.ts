import type { NextRequest } from 'next/server';
import { withUser } from '@/server/http';
import { buildModel } from '@/shared/island-model';
import { source, sculpt, surface, palette } from '@/server/keepsake';
export function GET(req: NextRequest, { params }: { params: Promise<{ memoryId: string }> }) {
  return withUser(req, async (store, userId) => {
    const { memoryId } = await params;
    const { photo, kind } = source(store, userId, memoryId);
    if (req.nextUrl.searchParams.get('part') === 'model') return buildModel(kind, await palette(photo));
    if (req.nextUrl.searchParams.get('part') === 'surface') {
      const bytes = await surface(photo);
      return new Response(new Uint8Array(bytes), { headers: { 'Content-Type': 'image/webp' } });
    }
    return sculpt(memoryId, photo, kind);
  });
}

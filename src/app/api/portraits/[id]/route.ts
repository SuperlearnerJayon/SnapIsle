import type { NextRequest } from 'next/server';
import { withUser } from '@/server/http';
import { DomainError } from '@/server/errors';

export async function GET(request: NextRequest, { params }: { params: Promise<{id: string}> }) {
  const { id } = await params;
  return withUser(request, ({ db }) => {
    const row = db.prepare<[string], { image: Buffer }>('SELECT image FROM portraits WHERE portraitId = ?').get(id);
    if (!row) throw new DomainError('NOT_FOUND', '头像已更换');
    return new Response(new Uint8Array(row.image), { headers: { 'Content-Type': 'image/webp' } });
  });
}

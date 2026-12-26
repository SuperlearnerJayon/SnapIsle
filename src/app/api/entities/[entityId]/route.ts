import type { NextRequest } from 'next/server';
import { withUser } from '@/server/http';
import { entityDetail } from '@/server/archive';

export function GET(request: NextRequest, { params }: { params: Promise<{ entityId: string }> }) {
  return withUser(request, async (store, userId) => {
    const { entityId } = await params;
    return entityDetail(store, userId, entityId);
  });
}

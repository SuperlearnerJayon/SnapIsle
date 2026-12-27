import type { NextRequest } from 'next/server';
import { withUser } from '@/server/http';
import { keepPublic } from '@/server/island';

export function PUT(request: NextRequest, { params }: { params: Promise<{ entityId: string }> }) {
  return withUser(request, async (store, userId) => keepPublic(store, userId, (await params).entityId));
}

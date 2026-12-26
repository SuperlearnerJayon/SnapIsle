import type { NextRequest } from 'next/server';
import { withUser } from '@/server/http';
import { getMemory } from '@/server/island';

export function GET(request: NextRequest, { params }: { params: Promise<{ memoryId: string }> }) {
  return withUser(request, async (store, userId) => {
    const { memoryId } = await params;
    return getMemory(store, userId, memoryId);
  });
}

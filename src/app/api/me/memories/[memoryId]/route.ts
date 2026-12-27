import type { NextRequest } from 'next/server';
import { body, withUser } from '@/server/http';
import { editPrivatePhoto } from '@/server/http/requests';
import { memoryDetail, updatePrivatePhoto } from '@/server/island';

export function GET(request: NextRequest, { params }: { params: Promise<{ memoryId: string }> }) {
  return withUser(request, async (store, userId) => {
    const { memoryId } = await params;
    return memoryDetail(store, userId, memoryId);
  });
}

export function PATCH(request: NextRequest, { params }: { params: Promise<{ memoryId: string }> }) {
  return withUser(request, async (store, userId) => {
    const { memoryId } = await params;
    return updatePrivatePhoto(store, userId, memoryId, await body(request, editPrivatePhoto));
  });
}

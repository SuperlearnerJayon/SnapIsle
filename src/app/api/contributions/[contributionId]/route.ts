import type { NextRequest } from 'next/server';
import { withUser } from '@/server/http';
import { revoke } from '@/server/archive';

export function DELETE(request: NextRequest, { params }: { params: Promise<{ contributionId: string }> }) {
  return withUser(request, async (store, userId) => {
    const { contributionId } = await params;
    return revoke(store, userId, contributionId);
  });
}

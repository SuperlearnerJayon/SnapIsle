import type { NextRequest } from 'next/server';
import { withUser } from '@/server/http';
import { revokeMapShare } from '@/server/map/shares';

export function DELETE(request: NextRequest) {
  return withUser(request, (store, userId) => {
    revokeMapShare(store, userId);
    return new Response(null, { status: 204 });
  });
}

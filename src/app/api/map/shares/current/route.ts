import type { NextRequest } from 'next/server';
import { withUser } from '@/server/http';
import { mapShareExpiry, revokeMapShare } from '@/server/map/shares';

export function GET(request: NextRequest) {
  return withUser(request, (store, userId) => ({ expiresAt: mapShareExpiry(store, userId) }));
}

export function DELETE(request: NextRequest) {
  return withUser(request, (store, userId) => {
    revokeMapShare(store, userId);
    return new Response(null, { status: 204 });
  });
}

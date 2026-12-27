import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import type { AccountRequest, ApiError, ApiErrorCode, SessionResponse } from '@/contracts/types';
import { getStore, type Store } from '@/server/db';
import { DomainError } from '@/server/errors';
import { requireUser, sessionCookie } from '@/server/session';
import { logout, signIn } from '@/server/session/account';

const statusCode: Record<ApiErrorCode, number> = {
  UNAUTHORIZED: 401, FORBIDDEN: 403, NOT_FOUND: 404, VALIDATION_ERROR: 400,
  NON_PHYSICAL_ENTITY: 422, IDENTIFY_TIMEOUT: 504, IDENTIFY_PARSE_FAILED: 502, IDENTIFY_INCONCLUSIVE: 409,
  INSUFFICIENT_COINS: 409, ALREADY_SETTLED: 409, INVALID_STATE_TRANSITION: 409,
  VOTE_COOLDOWN: 429, CONFLICT: 409, INTERNAL_ERROR: 500,
};

export async function body<T>(request: NextRequest, schema: z.ZodType<T>): Promise<T> {
  const value: unknown = await request.json().catch(() => {
    throw new DomainError('VALIDATION_ERROR', '请求正文必须是 JSON');
  });
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    const field = parsed.error.issues[0].path.join('.') || '请求正文';
    throw new DomainError('VALIDATION_ERROR', `${field} 格式不正确`);
  }
  return parsed.data;
}

async function respond<T>(action: () => T | Promise<T>): Promise<Response> {
  let response: Response;
  try {
    const result = await action();
    response = result instanceof Response ? result : NextResponse.json(result);
  } catch (error) {
    const { code, message, details } = error instanceof DomainError
      ? error : new DomainError('INTERNAL_ERROR', '服务暂时不可用，请稍后重试');
    response = NextResponse.json<ApiError>({ code, message, details }, { status: statusCode[code] });
  }
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

export function readSession(request: NextRequest) {
  return respond<SessionResponse>(() => ({ user: requireUser(getStore(), request.cookies.get(sessionCookie)?.value) }));
}

const accountRequest: z.ZodType<AccountRequest> = z.discriminatedUnion('action', [
  z.object({
    action: z.enum(['register', 'login']),
    username: z.string().trim().regex(/^[\p{L}\p{N}_-]{2,32}$/u),
    password: z.string().min(6).max(128).regex(/\S/),
  }).strict(),
  z.object({ action: z.literal('logout') }).strict(),
]);

export function updateAccount(request: NextRequest) {
  return respond(async () => {
    if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
      throw new DomainError('VALIDATION_ERROR', '请使用 JSON 提交账号信息。');
    }
    const command = await body(request, accountRequest);
    const store = getStore();
    const token = request.cookies.get(sessionCookie)?.value;
    if (command.action === 'logout') {
      logout(store, token);
      const response = new NextResponse(null, { status: 204 });
      response.cookies.delete(sessionCookie);
      return response;
    }
    const { user, sessionId } = await signIn(store, token, command);
    const response = NextResponse.json<SessionResponse>({ user });
    response.cookies.set(sessionCookie, sessionId, {
      httpOnly: true, sameSite: 'lax', path: '/', maxAge: 365 * 24 * 3600,
      secure: request.nextUrl.protocol === 'https:',
    });
    return response;
  });
}

export function withUser<T>(request: NextRequest, action: (store: Store, userId: string) => T | Promise<T>) {
  return respond(() => {
    const store = getStore();
    const user = requireUser(store, request.cookies.get(sessionCookie)?.value);
    return action(store, user.userId);
  });
}

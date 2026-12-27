import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { ApiError, SessionResponse } from '../../../src/contracts/types';

/** 一个实例模拟一个浏览器上下文；重启服务后沿用该用户的 Cookie。 */
export class Browser {
  private cookie = '';

  constructor(private readonly origin: () => string) {}

  async send(path: string, method: string, body?: unknown, extraHeaders?: Record<string, string>) {
    const headers = new Headers(extraHeaders);
    if (this.cookie) headers.set('Cookie', this.cookie);
    if (body !== undefined) headers.set('Content-Type', 'application/json');
    const url = new URL(path, this.origin());
    assert.equal(url.origin, this.origin(), '媒体必须经本站受控接口读取');
    const response = await fetch(url, {
      method, headers, redirect: 'error', signal: AbortSignal.timeout(10_000),
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const cookies = response.headers.getSetCookie();
    if (cookies.length) this.cookie = cookies.map(value => value.split(';')[0]).join('; ');
    return response;
  }

  async json<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
    const response = await this.send(path, method, body);
    assert.ok(response.ok, `${method} ${path} 返回 ${response.status}`);
    return response.json();
  }

  async session() {
    const { user } = this.cookie
      ? await this.json<SessionResponse>('/api/session', 'POST')
      : await this.json<SessionResponse>('/api/session/account', 'POST', {
        action: 'register', username: randomUUID().slice(0, 24), password: randomUUID(),
      });
    assert.ok(this.cookie && user.userId, '会话应设置 Cookie 并返回用户');
    return user;
  }

  async error(path: string, status: number, code: ApiError['code'], method = 'GET', body?: unknown) {
    const response = await this.send(path, method, body);
    assert.equal(response.status, status, `${method} ${path}`);
    const error: ApiError = await response.json();
    assert.equal(error.code, code);
  }

  async image(path: string) {
    const response = await this.send(path, 'GET');
    assert.equal(response.status, 200, path);
    assert.match(response.headers.get('content-type') ?? '', /^image\//);
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.ok(bytes.length, '图片不能为空');
    return bytes;
  }
}

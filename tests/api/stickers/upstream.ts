import { once } from 'node:events';
import { createServer } from 'node:http';
import { blue } from '../support/photos';

type Reply = 'success' | 'failure' | 'quota' | 'timeout' | 'rate' | 'unavailable';

export async function startImageStub() {
  const requests: string[] = [];
  let reply: Reply = 'success';
  let gate: { enter: () => void; released: Promise<void> } | undefined;
  const server = createServer(async (req, res) => {
    if (req.method !== 'POST' || req.url !== '/v1/images/generations') {
      res.writeHead(404).end();
      return;
    }
    let body = '';
    for await (const chunk of req) body += chunk;
    requests.push(body);
    const input = JSON.parse(body);
    if (req.headers.authorization !== 'Bearer local-image-test' || input.model !== 'stub-image'
      || typeof input.prompt !== 'string') {
      res.writeHead(400).end();
      return;
    }
    const next = reply;
    const pending = gate;
    gate = undefined;
    if (pending) {
      pending.enter();
      await pending.released;
    }
    if (next === 'timeout') return;
    res.setHeader('Content-Type', 'application/json');
    if (next === 'quota') {
      res.writeHead(429).end(JSON.stringify({ error: { code: 'insufficient_quota' } }));
    } else if (next === 'rate') {
      res.writeHead(429).end(JSON.stringify({ error: { code: 'rate_limit_exceeded' } }));
    } else if (next === 'unavailable') {
      res.writeHead(503).end(JSON.stringify({ error: { code: 'server_error' } }));
    } else if (next === 'failure') {
      res.writeHead(500).end(JSON.stringify({ error: { code: 'server_error' } }));
    } else {
      res.end(JSON.stringify({ data: [{ b64_json: blue.split(',')[1] }] }));
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('生图桩未取得端口');
  const origin = `http://127.0.0.1:${address.port}`;
  return {
    url: `${origin}/v1`, otherUrl: `${origin}/unused`, requests,
    use(next: Reply) { reply = next; },
    holdNext() {
      const entered = Promise.withResolvers<void>();
      const release = Promise.withResolvers<void>();
      gate = { enter: entered.resolve, released: release.promise };
      return { entered: entered.promise, release: release.resolve };
    },
    close() { server.close(); server.closeAllConnections(); },
  };
}

export type ImageStub = Awaited<ReturnType<typeof startImageStub>>;

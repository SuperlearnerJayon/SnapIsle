import { EventEmitter, once } from 'node:events';
import { createServer } from 'node:http';

/** 由用例决定何时放行；连接断开也释放并发计数。 */
export async function startSlowModel() {
  const arrivals = new EventEmitter();
  const calls: { body: string; reply: (draft: unknown) => void }[] = [];
  let cursor = 0;
  let active = 0;
  let peak = 0;
  const server = createServer(async (req, res) => {
    if (req.method !== 'POST' || req.url !== '/v1/chat/completions') {
      res.writeHead(404).end();
      return;
    }
    let body = '';
    for await (const chunk of req) body += chunk;
    // 建档可能触发快速特征提取；不提供识别结果。
    const { model, stream, messages } = JSON.parse(body);
    if (model !== 'gpt-6.3-astra' || stream !== true || !messages[0].content.startsWith('SNAPISLE_MODEL3D')) {
      res.writeHead(503).end();
      return;
    }
    peak = Math.max(peak, ++active);
    res.once('close', () => { active--; });
    calls.push({ body, reply(draft) {
      const message = { role: 'assistant', content: typeof draft === 'string' ? draft : JSON.stringify(draft) };
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ index: 0, message, finish_reason: 'stop' }] }));
    } });
    arrivals.emit('request');
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('慢模型桩未取得端口');
  return {
    url: `http://127.0.0.1:${address.port}/v1`,
    get count() { return calls.length; },
    get peak() { return peak; },
    async next() {
      if (cursor === calls.length) await once(arrivals, 'request', { signal: AbortSignal.timeout(15_000) });
      return calls[cursor++];
    },
    close() { server.close(); server.closeAllConnections(); },
  };
}

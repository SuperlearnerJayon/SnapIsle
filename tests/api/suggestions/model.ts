import { once } from 'node:events';
import { createServer } from 'node:http';

/** 只模拟本机文本模型，保留真实的 HTTP 请求、超时与响应解析。 */
export async function startSuggestionStub() {
  let reply: string[] | 'BROKEN' | 'TIMEOUT' = 'BROKEN';
  const prompts: string[] = [];
  const server = createServer(async (req, res) => {
    if (req.method !== 'POST' || req.url !== '/v1/chat/completions') {
      res.writeHead(404).end();
      return;
    }
    let body = '';
    for await (const chunk of req) body += chunk;
    const { model, stream, messages } = JSON.parse(body);
    if (model !== 'stub-text' || (stream !== undefined && stream !== false) || !Array.isArray(messages)) {
      res.writeHead(400).end();
      return;
    }
    prompts.push(JSON.stringify(messages));
    if (reply === 'TIMEOUT') return; // 故意不回包，等待应用自行超时。
    const content = reply === 'BROKEN' ? '暂时想不出来' : JSON.stringify({ suggestions: reply });
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content } }] }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('建议模型桩未取得端口');
  return {
    url: `http://127.0.0.1:${address.port}/v1`, prompts,
    use(next: typeof reply) { reply = next; },
    close() { server.close(); server.closeAllConnections(); },
  };
}

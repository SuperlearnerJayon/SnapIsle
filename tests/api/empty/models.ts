import { once } from 'node:events';
import { createServer } from 'node:http';
import { draft } from '../models/geometry';

// 识图、公开图特征提取和独立 worker 共用一个图像模型接口。
const vision = {
  status: 'NO_MATCH', candidates: [], visualSummary: '北门的红砖钟楼', suggestedModelHint: 'building',
  features: { category: '钟楼', colors: ['红色'], patterns: [], marks: ['圆形表盘'], context: ['北门'], mobility: 'FIXED' },
};

export async function startModels() {
  const server = createServer(async (req, res) => {
    if (req.method !== 'POST' || req.url !== '/v1/chat/completions') return void res.writeHead(404).end();
    let body = '';
    for await (const chunk of req) body += chunk;
    const { model, stream, messages } = JSON.parse(body);
    if (model !== 'gpt-6.3-astra' || stream !== true) return void res.writeHead(400).end();
    const message = { role: 'assistant', content: JSON.stringify(messages[0].content.startsWith('SNAPISLE_MODEL3D') ? draft : vision) };
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ index: 0, message, finish_reason: 'stop' }] }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('模型桩未取得端口');
  return {
    url: 'http://127.0.0.1:' + address.port + '/v1',
    close() { server.close(); server.closeAllConnections(); },
  };
}

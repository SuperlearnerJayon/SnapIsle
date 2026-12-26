import { once } from 'node:events';
import { createServer } from 'node:http';

/** 只替换外部的模型服务；候选召回、解析、授权和写入都走真实后端。 */
export async function startVisionStub() {
  let scenario: 'AMBIGUOUS' | 'MATCHED' | 'NO_MATCH' | 'REJECTED_NON_PHYSICAL' | 'BROKEN' | 'TIMEOUT' = 'AMBIGUOUS';
  const requests: string[] = [];
  const server = createServer(async (req, res) => {
    if (req.url !== '/v1/chat/completions' || req.method !== 'POST') {
      res.writeHead(404).end();
      return;
    }
    let body = '';
    for await (const chunk of req) body += chunk;
    requests.push(body);
    if (scenario === 'TIMEOUT') return; // 让调用方的超时机制中止请求。
    const { messages } = JSON.parse(body) as { messages: { content: string }[] };
    const task = messages[0].content;
    const cats = [
      { entityId: 'E17', confidence: 0.64, reason: '左耳缺口' },
      { entityId: 'E18', confidence: 0.59, reason: '前爪白袜' },
    ];
    let content: string;
    if (scenario === 'BROKEN') {
      content = '这不是结构化识别结果';
    } else if (task.startsWith('SNAPISLE_FINGERPRINT')) {
      content = JSON.stringify({ visualSummary: '橘白猫', suggestedModelHint: 'cat', keywords: ['橘白猫', '白袜', '左耳'] });
    } else if (task.startsWith('SNAPISLE_RANK') && scenario === 'REJECTED_NON_PHYSICAL') {
      content = JSON.stringify({ status: scenario, candidates: [], rejectionReason: '这是一个聊天软件界面' });
    } else if (task.startsWith('SNAPISLE_RANK')) {
      const candidates = scenario === 'MATCHED' ? [{ ...cats[1], confidence: 0.98 }] : cats;
      content = JSON.stringify({ status: scenario, candidates: scenario === 'NO_MATCH' ? [] : candidates });
    } else {
      res.writeHead(400).end();
      return;
    }
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ choices: [{ message: { content } }] }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('测试模型未取得端口');
  return {
    url: `http://127.0.0.1:${address.port}/v1`, requests,
    use(next: typeof scenario) { scenario = next; },
    close() { server.close(); server.closeAllConnections(); },
  };
}

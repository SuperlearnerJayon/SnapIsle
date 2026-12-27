import { once } from 'node:events';
import { createServer, type ServerResponse } from 'node:http';
import { setImmediate } from 'node:timers/promises';

async function streamReply(res: ServerResponse, content: string, truncated: boolean) {
  const event = (delta: object, finish_reason: string | null = null) =>
    `data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason }] })}\r\n\r\n`;
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.write(event({ role: 'assistant' }));
  const bytes = Buffer.from(event({ content: content.slice(0, 10) }) + event({ content: content.slice(10) }));
  // 故意把中文字符切在两次写入之间，模型的事件边界与网络分块无关。
  const cut = bytes.findIndex(byte => byte >= 0x80) + 1;
  res.write(bytes.subarray(0, cut));
  await setImmediate();
  res.write(bytes.subarray(cut));
  // 即使已收到能解析的 JSON，缺失结束信号也不能当成成功。
  res.end(truncated ? '' : event({}, 'stop') + 'data: [DONE]\r\n\r\n');
}

/** 只替换外部的模型服务；候选召回、解析、授权和写入都走真实后端。 */
export async function startVisionStub(transport: 'json' | 'stream' = 'json') {
  let scenario: 'AMBIGUOUS' | 'MATCHED' | 'NO_MATCH' | 'REJECTED_NON_PHYSICAL' | 'INCONCLUSIVE' | 'BROKEN' | 'TIMEOUT' | 'TRUNCATED' | 'JSON_REPLY' = 'AMBIGUOUS';
  const requests: string[] = [];
  let catPhotos: string[] = [];
  const server = createServer(async (req, res) => {
    if (req.url !== '/v1/chat/completions' || req.method !== 'POST') {
      res.writeHead(404).end();
      return;
    }
    let body = '';
    for await (const chunk of req) body += chunk;
    requests.push(body);
    const { model, messages, stream } = JSON.parse(body) as { model: string; messages: { content: string }[]; stream?: boolean };
    const task = messages[0].content;
    const tracing = task.startsWith('SNAPISLE_SUBJECT_OUTLINE');
    if (model !== 'gpt-6.3-astra' || stream !== true) {
      res.writeHead(400).end();
      return;
    }
    if (scenario === 'TIMEOUT') {
      if (stream) res.writeHead(200, { 'Content-Type': 'text/event-stream' }).write(': waiting\n\n');
      return;
    }
    const small = task.startsWith('SNAPISLE_IDENTIFY_SMALL');
    const rank = task.startsWith('SNAPISLE_RANK');
    const fingerprint = {
      visualSummary: '橘白猫', suggestedModelHint: 'cat',
      features: { category: '猫', colors: ['橘色', '白色'], patterns: [], marks: ['白前爪'],
        context: [], mobility: 'MOVABLE' },
    };
    let content: string;
    if (scenario === 'BROKEN') {
      content = '这不是结构化识别结果';
    } else if (tracing) {
      content = JSON.stringify({ outline: [[50, 50], [940, 60], [510, 950]] });
    } else if (task.startsWith('SNAPISLE_SUBJECT\n')) {
      const kind = scenario === 'REJECTED_NON_PHYSICAL' ? 'VIRTUAL' : scenario === 'INCONCLUSIVE' ? 'UNCLEAR' : 'PERSONAL';
      content = JSON.stringify({ kind, title: '卡通摆件', reason: '物件有清晰的立体边缘' });
    } else if (task.startsWith('SNAPISLE_PRIVATE_NAMES')) {
      content = JSON.stringify({ suggestions: ['小海', '蓝团子', '一滴墨'] });
    } else if (task.startsWith('SNAPISLE_FINGERPRINT')) {
      content = JSON.stringify(fingerprint);
    } else if (small || rank) {
      // 根据实际发来的公开图选择本轮编号，不能依赖数据库或召回的排序。
      const references = Array.from(body.matchAll(/data:image\/webp;base64,([\w+/=]+)/g), m => m[1]);
      const cats = catPhotos.map((photo, i) => ({
        number: references.indexOf(photo) + 1, confidence: i ? 0.59 : 0.64, reason: i ? '前爪白袜' : '环纹尾巴',
      }));
      const status = scenario === 'JSON_REPLY' || scenario === 'TRUNCATED' ? 'MATCHED' : scenario;
      const candidates = status === 'MATCHED' ? [{ ...cats[1], confidence: 0.98 }]
        : status === 'AMBIGUOUS' ? cats : [];
      content = JSON.stringify({ ...(small ? fingerprint : {}), status, candidates,
        ...(status === 'REJECTED_NON_PHYSICAL' ? { rejectionReason: '这是一个聊天软件界面' } : {}),
      });
    } else {
      res.writeHead(400).end();
      return;
    }
    if (transport === 'stream' && scenario !== 'JSON_REPLY') {
      await streamReply(res, content, scenario === 'TRUNCATED');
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
    setCats(photos: string[]) { catPhotos = photos; },
    use(next: typeof scenario) { scenario = next; },
    close() { server.close(); server.closeAllConnections(); },
  };
}

// Loopback-only upstream to exercise real recognition HTTP and the model worker.
const { createServer } = require('node:http');
const vision = {
  status: 'MATCHED',
  candidates: [{ number: 2, confidence: 0.92, reason: '白爪与鼻尖的花纹一致' }],
  visualSummary: '白爪橘猫',
  suggestedModelHint: 'cat',
  features: {
    category: '猫',
    colors: ['橘色'],
    patterns: [],
    marks: ['白爪'],
    context: [],
    mobility: 'MOVABLE',
  },
};
const model = {
  version: 1,
  animation: 'BREATHE',
  primitives: [
    { kind: 'box', position: [0, 0.4, 0], size: [1, 0.8, 0.82], rotation: [0, 0, 0], color: '#e66c29' },
    {
      kind: 'cyl',
      radius: 0.27,
      height: 0.5,
      segments: 6,
      topRatio: 0.1,
      position: [0.26, 1, 0],
      rotation: [0, 0, 0],
      color: '#feb12e',
    },
    {
      kind: 'rock',
      low: true,
      radii: [0.25, 0.25, 0.25],
      position: [-0.27, 1, 0],
      rotation: [0, 0, 0],
      color: '#feb12e',
    },
    { kind: 'lit', position: [0, 0.48, 0.43], size: [0.4, 0.15, 0.1], rotation: [0, 0, 0], color: '#ffe3ab' },
  ],
};
createServer(async (req, res) => {
  if (req.url !== '/v1/chat/completions' || req.method !== 'POST') return res.writeHead(404).end();
  let body = '';
  for await (const chunk of req) body += chunk;
  const request = JSON.parse(body);
  if (request.model !== 'gpt-6.3-astra' || request.stream !== true) return res.writeHead(400).end();
  const task = request.messages[0].content;
  const value = task.startsWith('SNAPISLE_MODEL3D') ? model : task.startsWith('SNAPISLE_SUBJECT')
    ? { kind: 'PLACE', title: '门前的动物', reason: '在固定地点活动' } : vision;
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(value) } }] }));
}).listen(3251, '127.0.0.1');

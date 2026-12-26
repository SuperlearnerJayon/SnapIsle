import type { CreatePublicEntityRequest } from '@/contracts/types';
import { DomainError } from '@/server/errors';

/** 建档只检查公开文字和位置；用户没有授权将私人原片送去二次识图。 */
export function checkSubject({ initialPublicName, summary }: CreatePublicEntityRequest) {
  const name = initialPublicName.normalize('NFKC').replace(/\s+/g, '');
  const virtualName = /^(chatgpt|deepseek|claude|gemini|微信|抖音|微博|软件|爱情|自由)$/i;
  const virtualDescription = /网页截图|聊天软件|聊天机器人|纯软件|虚拟人物|抽象概念|应用程序|对话界面|小程序|软件界面|大语言模型|\b(?:app|website|chatbot)\b/i;
  if (virtualName.test(name) || virtualDescription.test(summary)) {
    throw new DomainError('NON_PHYSICAL_ENTITY', '请选择现实中可以到访的地方，或能在那里遇见的具体事物');
  }
}

/** FTS5 默认分词不会拆开连续汉字，按词保留外观和位置线索。 */
export function searchKeywords(input: CreatePublicEntityRequest) {
  const text = [input.initialPublicName, input.summary, input.location.zoneLabel, input.modelHint].join(' ');
  const words = new Intl.Segmenter('zh', { granularity: 'word' }).segment(text);
  const tokens = new Set<string>();
  for (const { segment, isWordLike } of words) {
    if (isWordLike) tokens.add(segment);
  }
  // 分词器可能把「白袜」「橘白猫」拆开，保留短的连续特征供模型关键词精确命中。
  for (const [phrase] of text.matchAll(/\p{Script=Han}+/gu)) {
    for (let i = 0; i < phrase.length - 1; i++) {
      tokens.add(phrase.slice(i, i + 2));
      tokens.add(phrase.slice(i, i + 3));
    }
  }
  return [...tokens].join(' ');
}

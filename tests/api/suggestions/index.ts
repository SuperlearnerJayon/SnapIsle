import assert from 'node:assert/strict';
import type {
  AiSuggestRequest, AiSuggestResponse, CreateCommentRequest, CreateCommentResponse,
  EntityDetailResponse, ListActionsResponse,
} from '../../../src/contracts/types';
import type { DemoServer } from '../support/server';
import { startSuggestionStub } from './model';

export { startSuggestionStub };

export async function verifyComments(server: DemoServer) {
  const author = server.browser();
  const reader = server.browser();
  const user = await author.session();
  assert.notEqual((await reader.session()).userId, user.userId);
  const entity = '/api/entities/E17';
  const path = `${entity}/comments`;
  const detail = () => reader.json<EntityDetailResponse>(entity);

  const { comments } = await detail();
  assert.equal(comments.length, 1, '重复播种后 E17 应恰有一条评论');
  assert.equal(comments[0].authorUserId, 'demo-keeper');
  assert.equal(comments[0].entityId, 'E17');
  assert.equal(comments[0].body, '它今天又把纸箱当枕头了');
  const { items } = await reader.json<ListActionsResponse>(`${entity}/actions`);
  assert.equal(items.length, 1, '重复播种后 E17 应恰有一条示例心愿');
  const { action } = items[0];
  assert.equal(action.entityId, 'E17');
  assert.equal(action.creatorUserId, 'demo-keeper');
  assert.equal(action.kind, 'WISH');
  assert.equal(action.status, 'OPEN');
  assert.equal(action.coinAmount, 0);
  assert.match(`${action.title} ${action.description}`, /示例/);

  const request: CreateCommentRequest = { body: '  纸箱已经换成新的了！  ' };
  await server.browser().error(path, 401, 'UNAUTHORIZED', 'POST', request);
  await author.error(path, 400, 'VALIDATION_ERROR', 'POST', { body: ' \n\t ' });
  await author.error('/api/entities/E99999/comments', 404, 'NOT_FOUND', 'POST', request);
  const { comment } = await author.json<CreateCommentResponse>(path, 'POST', request);
  assert.ok(comment.commentId && comment.commentId !== comments[0].commentId);
  assert.equal(comment.entityId, 'E17');
  assert.equal(comment.body, request.body.trim());
  assert.equal(comment.authorUserId, user.userId);
  assert.equal(comment.authorNickname, user.nickname);
  assert.ok(Number.isFinite(Date.parse(comment.createdAt)));
  const after = (await detail()).comments;
  assert.equal(after.length, 2, '被拒绝的评论不能落库');
  assert.deepEqual(after.find(c => c.commentId === comment.commentId), comment, '其他会话能读到新评论');
  assert.deepEqual(after.find(c => c.commentId === comments[0].commentId), comments[0]);
  const other = await reader.json<EntityDetailResponse>('/api/entities/E18');
  assert.ok(!other.comments.some(c => c.commentId === comment.commentId), '评论仅归属指定实体');
}

export async function verifySuggestions(server: DemoServer, stub: Awaited<ReturnType<typeof startSuggestionStub>>) {
  const user = server.browser();
  await user.session();
  const path = '/api/ai/suggest';
  const visualSummary = '南门纸箱里睡觉的橘白猫';
  const request: AiSuggestRequest = { kind: 'NAME', visualSummary };
  await server.browser().error(path, 401, 'UNAUTHORIZED', 'POST', request);
  await user.error(path, 400, 'VALIDATION_ERROR', 'POST', { kind: 'OTHER', visualSummary });
  await user.error(path, 400, 'VALIDATION_ERROR', 'POST', { kind: 'WISH', visualSummary: '  ' });
  assert.equal(stub.prompts.length, 0, '未点击帮我想、无会话或参数错误时不得调用模型');

  const suggest = async (input: AiSuggestRequest) => {
    const before = stub.prompts.length;
    const result = await user.json<AiSuggestResponse>(path, 'POST', input);
    assert.ok(stub.prompts.length > before, '应向配置的文本模型发起非流式请求');
    const prompt = stub.prompts[before];
    assert.ok(prompt.includes(input.visualSummary), '模型应收到画面摘要');
    return { suggestions: result.suggestions, prompt };
  };
  const names = ['纸箱团子', '南门小橘', '打盹大王'];
  const wishes = ['想看看它醒了没', '能拍张正脸吗', '下雨后纸箱还干吗'];
  stub.use(names);
  const name = await suggest(request);
  assert.deepEqual(name.suggestions, names);
  stub.use(wishes);
  const wish = await suggest({ kind: 'WISH', visualSummary });
  assert.deepEqual(wish.suggestions, wishes);
  assert.notEqual(name.prompt, wish.prompt, '同一画面下取名和许愿必须向模型说明不同任务');

  stub.use('BROKEN');
  assert.deepEqual((await suggest({ kind: 'NAME', visualSummary: '钟楼旁的银杏树' })).suggestions, []);
  stub.use('TIMEOUT');
  assert.deepEqual((await suggest({ kind: 'WISH', visualSummary: '草坪上奔跑的小狗' })).suggestions, []);
}

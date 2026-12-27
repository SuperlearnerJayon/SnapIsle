import { randomUUID } from 'node:crypto';
import type { CreateCommentRequest, CreateCommentResponse, EntityComment } from '@/contracts/types';
import type { Store } from '@/server/db';
import { DomainError } from '@/server/errors';

export const commentSchema = `
  CREATE TABLE IF NOT EXISTS entityComments (
    commentId TEXT PRIMARY KEY, entityId TEXT NOT NULL REFERENCES entities(entityId),
    authorUserId TEXT NOT NULL REFERENCES users(userId), body TEXT NOT NULL, createdAt TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS entityCommentHistory ON entityComments(entityId, createdAt);
`;

const select = `SELECT c.commentId, c.entityId, c.authorUserId, u.nickname AS authorNickname, c.body, c.createdAt,
    (SELECT '/api/portraits/' || portraitId FROM portraits WHERE owner = c.authorUserId) AS avatarUrl
  FROM entityComments c JOIN users u ON u.userId = c.authorUserId`;

export function listComments({ db }: Store, entityId: string): EntityComment[] {
  return db.prepare<[string], EntityComment>(`${select} WHERE c.entityId = ?
    ORDER BY c.createdAt DESC, c.rowid DESC`).all(entityId);
}

/** 种子可传固定 ID；再次写入时保留原评论。 */
export function createComment(
  { db }: Store, authorUserId: string, entityId: string, input: CreateCommentRequest,
  commentId: string = randomUUID(),
): CreateCommentResponse {
  return db.transaction(() => {
    if (!db.prepare('SELECT 1 FROM entities WHERE entityId = ?').get(entityId)) {
      throw new DomainError('NOT_FOUND', '找不到这个公共档案');
    }
    db.prepare(`INSERT INTO entityComments (commentId, entityId, authorUserId, body, createdAt)
      VALUES (?, ?, ?, ?, ?) ON CONFLICT(commentId) DO NOTHING`).run(
      commentId, entityId, authorUserId, input.body, new Date().toISOString(),
    );
    const comment = db.prepare<[string, string, string], EntityComment>(`${select}
      WHERE c.commentId = ? AND c.entityId = ? AND c.authorUserId = ?`).get(commentId, entityId, authorUserId);
    if (!comment) throw new DomainError('CONFLICT', '评论 ID 已被使用');
    return { comment };
  }).immediate();
}

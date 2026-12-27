import { randomUUID } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { body, withUser } from '@/server/http';
import { getSharp } from '@/server/media';
import { DomainError } from '@/server/errors';

const profile = z.object({
  nickname: z.string().trim().min(1).max(24).regex(/^[^\x00-\x1f\x7f]+$/),
  avatar: z.string().max(1400000).nullable().optional(),
}).strict();

async function portrait(src: string) {
  const data = /^data:image\/jpeg;base64,([\w+/]+=*)$/.exec(src);
  try {
    if (data) {
      const img = getSharp(1)(Buffer.from(data[1], 'base64'), { limitInputPixels: 1024 ** 2 });
      if ((await img.metadata()).format === 'jpeg')
        return await img.rotate().resize(256, 256).webp({ quality: 86 }).toBuffer();
    }
  } catch { /* Reject corrupt or oversized images before changing the profile. */ }
  throw new DomainError('VALIDATION_ERROR', '头像无法读取，请重新选一张照片');
}

export function PATCH(request: NextRequest) {
  return withUser(request, async ({ db }, userId) => {
    const { nickname, avatar } = await body(request, profile);
    const image = typeof avatar === 'string' ? await portrait(avatar) : avatar;
    db.transaction(() => {
      db.prepare('UPDATE users SET nickname = ? WHERE userId = ?').run(nickname, userId);
      if (image === null) db.prepare('DELETE FROM portraits WHERE owner = ?').run(userId);
      if (image) db.prepare(`INSERT INTO portraits(owner, portraitId, image) VALUES (?, ?, ?)
        ON CONFLICT(owner) DO UPDATE SET portraitId=excluded.portraitId, image=excluded.image`)
        .run(userId, randomUUID(), image);
    }).immediate();
    return { ok: true };
  });
}

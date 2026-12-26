import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import NodeModule from 'node:module';
import type { MediaUrls } from '@/contracts/types';
import type { Store } from '@/server/db';
import { DomainError } from '@/server/errors';

// 复用 Next 随附的图片处理器，在 Node 中加载，避免 webpack 打包原生 libvips。
const load = NodeModule.createRequire(join(process.cwd(), 'package.json'));
const { getSharp } = load('next/dist/server/image-optimizer') as typeof import('next/dist/server/image-optimizer');

export const imageDataUrl = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/;

export interface PreparedImage {
  original: Buffer;
  thumbnail: Buffer;
  mime: string;
}

export async function prepareImage(dataUrl: string): Promise<PreparedImage> {
  const match = imageDataUrl.exec(dataUrl);
  if (!match) throw new DomainError('VALIDATION_ERROR', '需要 PNG、JPEG 或 WebP 图片');
  const original = Buffer.from(match[2], 'base64');
  const image = getSharp(1)(original);
  try {
    const { format } = await image.metadata();
    if (format !== match[1]) throw new Error('图片格式与声明不符');
    const thumbnail = await image.rotate().resize({ width: 384, height: 384, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 }).toBuffer();
    return { original, thumbnail, mime: `image/${format}` };
  } catch {
    throw new DomainError('VALIDATION_ERROR', '无法读取图片，请换一张照片');
  }
}

/** 公开前去除原片可能包含的 EXIF 定位等元数据，保留照片方向。 */
export async function publicCopy(photo: PreparedImage): Promise<PreparedImage> {
  const image = getSharp(1)(photo.original);
  const metadata = await image.metadata();
  if (!metadata.exif && !metadata.xmp && !metadata.iptc && !metadata.comments?.length) return photo;
  return { ...photo, original: await image.rotate().toBuffer() };
}

export function mediaUrls(mediaId: string): MediaUrls {
  const url = `/api/media/${mediaId}`;
  return { mediaId, originalUrl: `${url}?variant=original`, thumbUrl: `${url}?variant=thumb` };
}

export function saveMedia(store: Store, photo: PreparedImage): MediaUrls {
  const mediaId = randomUUID();
  const options = { flag: 'wx', mode: 0o600 };
  writeFileSync(join(store.uploadDir, `${mediaId}.original`), photo.original, options);
  writeFileSync(join(store.uploadDir, `${mediaId}.thumb.webp`), photo.thumbnail, options);
  store.db.prepare('INSERT INTO media(mediaId, mime) VALUES (?, ?)').run(mediaId, photo.mime);
  return mediaUrls(mediaId);
}

export function readThumbnail(store: Store, mediaId: string): Buffer {
  return readFileSync(join(store.uploadDir, `${mediaId}.thumb.webp`));
}

export function readMedia(store: Store, userId: string, mediaId: string, variant: 'original' | 'thumb') {
  const row = store.db.prepare<[string, string], { mime: string }>(`
    SELECT mime FROM media m WHERE m.mediaId = ? AND (
      EXISTS (SELECT 1 FROM memories WHERE mediaId = m.mediaId AND ownerUserId = ?)
      OR EXISTS (SELECT 1 FROM contributions WHERE mediaId = m.mediaId AND status = 'ACTIVE')
    )`).get(mediaId, userId);
  if (!row) throw new DomainError('NOT_FOUND', '找不到这张照片');
  if (variant === 'thumb') return { mime: 'image/webp', bytes: readThumbnail(store, mediaId) };
  return { mime: row.mime, bytes: readFileSync(join(store.uploadDir, `${mediaId}.original`)) };
}

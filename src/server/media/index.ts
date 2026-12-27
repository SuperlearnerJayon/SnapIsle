import { randomUUID } from 'node:crypto';
import { closeSync, openSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import NodeModule from 'node:module';
import type { MediaUrls, SubjectOutline } from '@/contracts/types';
import type { Store } from '@/server/db';
import { DomainError } from '@/server/errors';

// 复用 Next 随附的图片处理器，在 Node 中加载，避免 webpack 打包原生 libvips。
const load = NodeModule.createRequire(join(process.cwd(), 'package.json'));
const { getSharp } = load('next/dist/server/image-optimizer') as typeof import('next/dist/server/image-optimizer');
export { getSharp };

export const imageDataUrl = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/;

export interface PreparedImage {
  original: Buffer;
  thumbnail: Buffer;
  mime: string;
}

/** 只重建受控缩略图。按照片方向归一化，再用实拍像素和轮廓生成透明底 WebP。 */
export async function subjectThumbnail(original: Buffer, contour: SubjectOutline) {
  const sharp = getSharp(1);
  const { data, info } = await sharp(original).rotate()
    .resize({ width: 2048, height: 2048, fit: 'inside', withoutEnlargement: true })
    .png().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const xs = contour.map(([x]) => x * width / 1000), ys = contour.map(([, y]) => y * height / 1000);
  const left = Math.floor(Math.min(...xs)), top = Math.floor(Math.min(...ys));
  const w = Math.ceil(Math.max(...xs)) - left, h = Math.ceil(Math.max(...ys)) - top;
  const polygon = xs.map((x, i) => `${x - left},${ys[i] - top}`).join(' ');
  const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><polygon points="${polygon}" fill="white"/></svg>`);
  const foreground = await sharp(data).extract({ left, top, width: w, height: h }).ensureAlpha()
    .composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer();
  return sharp(foreground).resize(384, 384, { fit: 'contain', background: '#00000000' }).webp({ quality: 91 }).toBuffer();
}
export async function prepareImage(dataUrl: string, outline?: SubjectOutline): Promise<PreparedImage> {
  const match = imageDataUrl.exec(dataUrl);
  if (!match) throw new DomainError('VALIDATION_ERROR', '需要 PNG、JPEG 或 WebP 图片');
  const photo = await prepareImageBytes(Buffer.from(match[2], 'base64'), match[1]);
  if (!outline) return photo;
  return { ...photo, thumbnail: await subjectThumbnail(photo.original, outline) };
}

export async function prepareImageBytes(original: Buffer, expectedFormat?: string): Promise<PreparedImage> {
  const image = getSharp(1)(original);
  try {
    const { format } = await image.metadata();
    if (!['png', 'jpeg', 'webp'].includes(format) || (expectedFormat && format !== expectedFormat)) {
      throw new Error('图片格式与声明不符');
    }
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

/** 回图总是重新编码，移除图片处理器未报告的元数据，例如 JPEG 注释。 */
export async function prepareReplyImage(dataUrl: string): Promise<PreparedImage> {
  const photo = await prepareImage(dataUrl);
  const original = await getSharp(1)(photo.original).rotate().toBuffer();
  return { ...photo, original };
}

export function mediaUrls(mediaId: string, revision?: number | null): MediaUrls {
  const url = `/api/media/${mediaId}`;
  const version = revision ? '&v=' + revision : '';
  return { mediaId, originalUrl: url + '?variant=original', thumbUrl: url + '?variant=thumb' + version };
}

function writeMediaFile(path: string, bytes: Buffer, createdPaths: string[]) {
  const fd = openSync(path, 'wx', 0o600);
  createdPaths.push(path);
  try {
    writeFileSync(fd, bytes);
  } finally {
    closeSync(fd);
  }
}

function persistMedia(store: Store, photo: PreparedImage, createdPaths: string[]): string {
  const mediaId = randomUUID();
  writeMediaFile(join(store.uploadDir, `${mediaId}.original`), photo.original, createdPaths);
  writeMediaFile(join(store.uploadDir, `${mediaId}.thumb.webp`), photo.thumbnail, createdPaths);
  store.db.prepare('INSERT INTO media(mediaId, mime) VALUES (?, ?)').run(mediaId, photo.mime);
  return mediaId;
}

function withMediaFileRollback<T>(write: (createdPaths: string[]) => T): T {
  const createdPaths: string[] = [];
  try {
    return write(createdPaths);
  } catch (error) {
    const cleanupErrors: unknown[] = [];
    for (const path of createdPaths) {
      try {
        unlinkSync(path);
      } catch (cleanupError) {
        cleanupErrors.push(cleanupError);
      }
    }
    if (cleanupErrors.length) {
      throw new AggregateError([error, ...cleanupErrors], '保存照片失败，且未能清理所有照片文件');
    }
    throw error;
  }
}

export function saveMedia(store: Store, photo: PreparedImage): MediaUrls {
  return withMediaFileRollback(paths => mediaUrls(persistMedia(store, photo, paths)));
}

/** 持有完整的同步写事务。调用方完成幂等和状态检查后，再在回调内保存照片。 */
export function withSavedMedia<T>(
  store: Store, photo: PreparedImage | undefined, write: (save: () => string | null) => T,
): T {
  if (store.db.inTransaction) throw new Error('withSavedMedia 需要独立事务');
  return withMediaFileRollback(paths => store.db.transaction(() => {
    let active = true;
    let mediaId: string | null = null;
    try {
      return write(() => {
        if (!active) throw new Error('只能在事务回调内保存照片');
        if (!photo) return null;
        return mediaId ??= persistMedia(store, photo, paths);
      });
    } finally {
      active = false;
    }
  }).immediate());
}

export function readThumbnail(store: Store, mediaId: string): Buffer {
  const preview = store.db.prepare<[string], { bytes: Buffer | null }>(
    'SELECT bytes FROM privatePreviews WHERE mediaId = ?',
  ).get(mediaId);
  if (preview?.bytes) return preview.bytes;
  return readFileSync(join(store.uploadDir, `${mediaId}.thumb.webp`));
}

export function readMedia(store: Store, userId: string, mediaId: string, variant: 'original' | 'thumb') {
  const row = store.db.prepare<{ mediaId: string; userId: string }, { mime: string }>(`
    SELECT mime FROM media m WHERE m.mediaId = @mediaId AND (
      EXISTS (SELECT 1 FROM memories WHERE mediaId = m.mediaId AND ownerUserId = @userId)
      OR EXISTS (SELECT 1 FROM contributions WHERE mediaId = m.mediaId AND status = 'ACTIVE')
      OR EXISTS (
        SELECT 1 FROM action_replies r JOIN entity_actions a ON a.actionId = r.actionId
        WHERE r.mediaId = m.mediaId AND (r.responderUserId = @userId OR a.creatorUserId = @userId)
      )
    )`).get({ mediaId, userId });
  if (!row) throw new DomainError('NOT_FOUND', '找不到这张照片');
  if (variant === 'thumb') return { mime: 'image/webp', bytes: readThumbnail(store, mediaId) };
  return { mime: row.mime, bytes: readFileSync(join(store.uploadDir, `${mediaId}.original`)) };
}

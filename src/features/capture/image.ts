import type { SubjectOutline } from '@/contracts/types';

export function localDay(when: string) {
  const date = new Date(when);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export type Crop = { x: number; y: number; scale: number };
type Region = { x: number; y: number; width: number; height: number };

function region(width: number, height: number, crop: Crop, side: number): Region {
  const w = Math.min(width, side), h = Math.min(height, side);
  const origin = (center: number, size: number, length: number) =>
    Math.max(0, Math.min(center * size - length / 2, size - length));
  return { x: origin(crop.x, width, w), y: origin(crop.y, height, h), width: w, height: h };
}

/** 附近比对取方形区域，保持与本地检索的取样方式一致。 */
export function bounds(width: number, height: number, crop: Crop) {
  const side = Math.min(width, height) * crop.scale;
  const { x, y } = region(width, height, crop, side);
  return { x, y, side };
}

/** 描边可扩大到长边，避免竖图的头脚或横图的两侧被切掉。 */
export function outlineBounds(width: number, height: number, crop: Crop) {
  return region(width, height, crop, Math.max(width, height) * crop.scale);
}

export function cropForIdentification(el: HTMLImageElement, crop: Crop) {
  const { x, y, side } = bounds(el.naturalWidth, el.naturalHeight, crop);
  return cropImage(el, { x, y, width: side, height: side });
}

export function cropImage(el: HTMLImageElement, { x, y, width, height }: Region) {
  if (!width || !height) throw new Error('图片还没有解码完成');
  const scale = Math.min(1, 896 / Math.max(width, height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(width * scale));
  c.height = Math.max(1, Math.round(height * scale));
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('暂时无法选取画面');
  ctx.drawImage(el, x, y, width, height, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.83);
}

/** 预览与起名共用透明底缩略图。仅绘制选区中的原始像素，画布不含 EXIF。 */
export async function photoPreview(src: string, outline?: SubjectOutline) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const w = img.naturalWidth, h = img.naturalHeight;
  const points = outline?.map(([x, y]) => [x * w / 1000, y * h / 1000]);
  const xs = points?.map(p => p[0]) ?? [0, w], ys = points?.map(p => p[1]) ?? [0, h];
  const left = Math.min(...xs), top = Math.min(...ys);
  const width = Math.max(...xs) - left, height = Math.max(...ys) - top;
  if (!width || !height) throw new Error('请沿物体边缘圈出一块区域。');
  const scale = Math.min(384 / Math.max(width, height), 1);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('暂时无法生成预览');
  ctx.scale(scale, scale);
  ctx.translate(-left, -top);
  if (points) {
    ctx.beginPath();
    for (const [x, y] of points) ctx.lineTo(x, y);
    ctx.closePath();
    ctx.clip();
  }
  ctx.drawImage(img, 0, 0);
  return canvas.toDataURL('image/png');
}
export async function original(file: File): Promise<string> {
  if (file.size > 18 * 1024 * 1024) throw new Error('请选一张小于 18 MB 的照片');
  if (!/^image\/(jpeg|png|webp|avif|heic|heif)$/i.test(file.type))
    throw new Error('请选择相机照片或 JPG、PNG、WebP 图片');
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('照片读取失败'));
    reader.onload = async () => {
      const src = String(reader.result);
      const img = new Image();
      img.src = src;
      try {
        await img.decode();
        if (/^image\/(jpeg|png|webp)$/i.test(file.type)) {
          resolve(src);
          return;
        }
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const ctx = c.getContext('2d');
        if (!ctx) throw new Error();
        ctx.drawImage(img, 0, 0);
        resolve(c.toDataURL('image/jpeg', 0.94));
      } catch {
        reject(new Error('浏览器无法打开这张照片，请换一张 JPG 或 PNG。'));
      }
    };
    reader.readAsDataURL(file);
  });
}

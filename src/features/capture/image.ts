export type Crop = { x: number; y: number; scale: number };
export function bounds(width: number, height: number, crop: Crop) {
  const side = Math.min(width, height) * crop.scale;
  const origin = (center: number, size: number) =>
    Math.max(0, Math.min(center * size - side / 2, size - side));
  return { x: origin(crop.x, width), y: origin(crop.y, height), side };
}
export function cropForIdentification(el: HTMLImageElement, crop: Crop) {
  const { x, y, side } = bounds(el.naturalWidth, el.naturalHeight, crop);
  if (!side) throw new Error('图片还没有解码完成');
  const c = document.createElement('canvas');
  c.width = c.height = Math.min(896, Math.round(side));
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('暂时无法选取画面');
  ctx.drawImage(el, x, y, side, side, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.83);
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

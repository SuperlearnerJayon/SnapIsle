import assert from 'node:assert/strict';
import { getSharp } from 'next/dist/server/image-optimizer';

const sharp = getSharp(1);
// 编码的是照片身份，不是检索词。避开灰阶，防止空格或编号被当成猫。
const palette = Array.from({ length: 125 }, (_, i) => ({
  r: 24 + (i % 5) * 50, g: 24 + (Math.floor(i / 5) % 5) * 50, b: 24 + Math.floor(i / 25) * 50,
})).filter(({ r, g, b }) => r !== g || g !== b);
export const crop = 110;

export async function photo(id: number) {
  const bytes = await sharp({ create: { width: 640, height: 640, channels: 3, background: palette[id] } })
    .png().toBuffer();
  return `data:image/png;base64,${bytes.toString('base64')}`;
}

export async function inspect(bytes: Buffer) {
  const image = sharp(bytes);
  const { width, height } = await image.metadata();
  const pixels = await image.removeAlpha().toColourspace('srgb').resize(80, 80, { fit: 'fill', kernel: 'nearest' })
    .raw().toBuffer();
  function sample(x: number, y: number) {
    const i = 3 * (80 * y + x);
    return palette.findIndex(({ r, g, b }) => Math.max(
      Math.abs(pixels[i] - r), Math.abs(pixels[i + 1] - g), Math.abs(pixels[i + 2] - b),
    ) < 20);
  }
  const cells = Array.from({ length: 16 }, (_, i) => sample(10 + 20 * (i % 4), 10 + 20 * Math.floor(i / 4)));
  const id = cells.every(c => c === cells[0]) ? cells[0] : -1;
  return { id, cells, width, height };
}

export type Picture = Awaited<ReturnType<typeof inspect>>;
export function checkThumb(image: Picture, thumbs: Map<number, Picture>) {
  const thumb = thumbs.get(image.id);
  assert.ok(thumb, `独立参照图 ${image.id} 必须对应已公开照片`);
  assert.deepEqual(image, thumb, '应发送完整公开缩略图，不能用原片、拼图或格子裁片');
}

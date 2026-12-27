import type { MapMarker } from '@/contracts/types';
import { bounds, type Crop } from './image';

// Private fallback for same-photo lookup. Compare low-resolution colour and contour
// on device. It cannot identify an individual across different camera angles.
function fingerprint(image: HTMLImageElement, crop: Crop) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 12;
  const context = canvas.getContext('2d')!;
  const { x, y, side } = bounds(image.naturalWidth, image.naturalHeight, crop);
  context.drawImage(image, x, y, side, side, 0, 0, 12, 12);
  return context.getImageData(0, 0, 12, 12).data;
}
export async function compareLocal<T extends MapMarker>(
  image: HTMLImageElement, crop: Crop, markers: T[], signal: AbortSignal,
) {
  const query = fingerprint(image, crop);
  const hits: { score: number; row: T }[] = [];
  const rest = markers.slice(0, 32);
  async function worker() {
    while (rest.length && !signal.aborted) {
      const row = rest.shift()!;
      const img = new Image();
      img.src = row.photoMedia.thumbUrl;
      try {
        await img.decode();
        const pixels = fingerprint(img, crop);
        let diff = 0;
        for (let i = 0; i < pixels.length; i++) diff += (query[i] - pixels[i]) ** 2;
        const score = Math.sqrt(diff / (12 * 12 * 3));
        if (score < 34) hits.push({ score, row });
      } catch {
        /* A photo can be withdrawn during this comparison. */
      }
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()]);
  if (signal.aborted) return [];
  return hits
    .sort((a, b) => a.score - b.score)
    .filter((hit, index, all) => all.findIndex(h => h.row.entityId === hit.row.entityId) === index)
    .slice(0, 3)
    .map((h) => h.row);
}

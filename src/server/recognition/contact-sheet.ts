import { getSharp } from '@/server/media';

const GRID_SIZE = 4;
const CELLS_PER_SHEET = GRID_SIZE * GRID_SIZE;
const MAX_THUMBNAILS = 2 * CELLS_PER_SHEET;
const PHOTO_SIZE = 256;
const LABEL_HEIGHT = 40;
const GUTTER = 8;
const SHEET_WIDTH = GRID_SIZE * PHOTO_SIZE + (GRID_SIZE + 1) * GUTTER;
const SHEET_HEIGHT = SHEET_WIDTH + GRID_SIZE * LABEL_HEIGHT;

// Hand-drawn digits on a 12 × 20 grid; SVG rendering needs no system font.
const DIGITS = [
  'M6 0 Q12 0 12 10 Q12 20 6 20 Q0 20 0 10 Q0 0 6 0 Z',
  'M1 5 L6 0 V20 M1 20 H11',
  'M0 5 Q0 0 6 0 Q12 0 12 5 Q12 8 8 12 L0 20 H12',
  'M0 0 H11 L6 9 Q12 9 12 14 Q12 20 6 20 Q2 20 0 17',
  'M9 20 V0 L0 13 H12',
  'M12 0 H1 V9 H6 Q12 9 12 14 Q12 20 6 20 Q2 20 0 17',
  'M11 1 Q1 -3 0 12 Q0 20 6 20 Q12 20 12 14 Q12 8 6 8 Q2 8 0 12',
  'M0 0 H12 L3 20',
  'M6 9 Q0 8 0 4 Q0 0 6 0 Q12 0 12 4 Q12 8 6 9 Q0 10 0 15 Q0 20 6 20 Q12 20 12 15 Q12 10 6 9 Z',
  'M1 19 Q11 23 12 8 Q12 0 6 0 Q0 0 0 6 Q0 12 6 12 Q10 12 12 8',
] as const;

function numberStrip(number: number): Buffer {
  const digits = [...String(number)];
  const digitWidth = 12;
  const digitGap = 6;
  const width = digits.length * digitWidth + (digits.length - 1) * digitGap;
  const paths = digits.map((digit, index) => (
    `<path d="${DIGITS[Number(digit)]}" transform="translate(${index * (digitWidth + digitGap)} 0)"/>`
  ));

  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${PHOTO_SIZE}" height="${LABEL_HEIGHT}">
    <rect width="${PHOTO_SIZE}" height="${LABEL_HEIGHT}" fill="#202832"/>
    <g transform="translate(${(PHOTO_SIZE - width) / 2} 10)" fill="none" stroke="#fff" stroke-width="3"
      stroke-linecap="round" stroke-linejoin="round">${paths.join('')}</g>
  </svg>`);
}

/** Render 0–32 thumbnails in input order, numbered row by row across full 4×4 WebP sheets. */
export async function contactSheets(thumbnails: readonly Buffer[]): Promise<Buffer[]> {
  if (thumbnails.length > MAX_THUMBNAILS) {
    throw new RangeError(`thumbnails must contain at most ${MAX_THUMBNAILS} images`);
  }
  if (thumbnails.length === 0) return [];

  const sharp = getSharp(1);
  const sheets: Buffer[] = [];
  for (let offset = 0; offset < thumbnails.length; offset += CELLS_PER_SHEET) {
    const batch = thumbnails.slice(offset, offset + CELLS_PER_SHEET);
    const tiles = await Promise.all(batch.map(async (thumbnail, index) => {
      const column = index % GRID_SIZE;
      const row = Math.floor(index / GRID_SIZE);
      const left = GUTTER + column * (PHOTO_SIZE + GUTTER);
      const top = GUTTER + row * (PHOTO_SIZE + LABEL_HEIGHT + GUTTER);
      const photo = await sharp(thumbnail).resize({
        width: PHOTO_SIZE,
        height: PHOTO_SIZE,
        fit: 'contain',
        background: '#e8ebef',
      }).png().toBuffer();

      return [
        { input: photo, left, top },
        { input: numberStrip(offset + index + 1), left, top: top + PHOTO_SIZE },
      ];
    }));

    const sheet = await sharp({
      create: { width: SHEET_WIDTH, height: SHEET_HEIGHT, channels: 3, background: '#b6bec8' },
    }).composite(tiles.flat()).webp({ quality: 85 }).toBuffer();
    sheets.push(sheet);
  }

  return sheets;
}

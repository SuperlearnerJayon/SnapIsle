import { join } from 'node:path';
import { getSharp } from '../../src/server/media';

const pictures: Record<string, string> = { E17: 'gate', E18: 'library', E19: 'autumn', E20: 'cafe', E21: 'puppy', cafeNight: 'cafe-night' };

export async function illustration(id: string) {
  const file = join(__dirname, 'illustrations', pictures[id] + '.svg');
  return getSharp(1)(file).webp().toBuffer();
}

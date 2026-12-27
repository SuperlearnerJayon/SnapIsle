import { DomainError } from '@/server/errors';
import { vision, visionEnabled } from './model';

export function subjectCheckEnabled() {
  return visionEnabled() && process.env.SNAPISLE_SUBJECT_CHECK !== 'off';
}

/** 私人分支只带去元数据缩略图，不调用公共检索，也不把结果写入公共索引。 */
export async function checkPhoto(thumbnail: Buffer, destination: 'private' | 'public', cutout: boolean) {
  if (!subjectCheckEnabled()) return;
  const target = await vision('data:image/webp;base64,' + thumbnail.toString('base64')).assess(cutout);
  if (target.kind === 'VIRTUAL') throw new DomainError('NON_PHYSICAL_ENTITY', target.reason + ' 请拍一件真实物品。');
  if (target.kind === 'UNCLEAR') throw new DomainError('IDENTIFY_INCONCLUSIVE', target.reason + ' 可以圈出主角再试。');
  if (destination === 'public' && target.kind === 'PERSONAL') {
    throw new DomainError('NON_PHYSICAL_ENTITY', target.reason + ' 这件更适合「只留给自己」。');
  }
  return target.title || undefined;
}

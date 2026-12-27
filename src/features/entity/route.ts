import type { PersonalEntity } from '@/contracts/types';

export function archiveUrl(item: PersonalEntity, memory = item.primaryMemoryId, from = 'archive') {
  if (!item.entityId && !memory) throw new Error('私人档案缺少原片');
  if (!item.entityId && memory) return '/memory/' + encodeURIComponent(memory);
  return '/e/' + encodeURIComponent(item.entityId!) + '?' + new URLSearchParams(memory ? { from, memory } : { from });
}

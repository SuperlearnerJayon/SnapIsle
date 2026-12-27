import { api, server } from '@/client/api';
import { islandOf } from './Archipelago';
import { slotsFor, type IslandPiece } from './scene/model';

export async function myIsland() {
  const data = await (await api()).island();
  const world = await server.world();
  const source = new Map(data.items.map(item => [item.personalEntityId,item]));
  const items: IslandPiece[] = slotsFor(data.items).map(({ id, kind, entityId }) => {
    const p = source.get(id)!;
    if (!p.coverMedia) throw new Error('岛上的造型缺少来源照片');
    const shared = { id, kind, title: p.privateName, cover: p.coverMedia.thumbUrl };
    if (entityId === null && !p.primaryMemoryId) throw new Error('私人档案缺少原片');
    return entityId === null ? { ...shared, entityId, memory: p.primaryMemoryId! } : { ...shared, entityId };
  });
  if (world.places.some(p => p.id.startsWith('work:'))) {
    const models = await server.studio();
    items.push(...models.filter(m => m.imported));
  }
  const focus = new URLSearchParams(location.search).get('open');
  const target = focus ? islandOf(world, focus) : localStorage.getItem('snap:active');
  return { items, world, target, dates: new Map(data.items.map(p => [p.personalEntityId, p.createdAt])) };
}

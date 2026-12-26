import { buildModel, type IslandModel } from '@/shared/island-model';
import type { PersonalEntity, IslandModelHint } from '@/contracts/types';
export type Slot = {
  id: string;
  entityId: string | null;
  status?: PersonalEntity['modelStatus'];
  photo: string;
  memory: string;
  kind: IslandModelHint;
  model?: IslandModel;
};

export function slotsFor(items: PersonalEntity[]): Slot[] {
  return items.filter(p => p.onIsland)
    .sort((a, b) => a.placement.slotIndex - b.placement.slotIndex || a.personalEntityId.localeCompare(b.personalEntityId))
    .map(p => ({
      kind: p.modelHint,
      entityId: p.entityId,
      status: p.modelStatus,
      id: p.personalEntityId,
      memory: p.primaryMemoryId,
      photo: p.coverMedia.thumbUrl,
    }));
}

// Local parts are immutable. Never wait for the network before showing the island.
export async function readySlots(items: PersonalEntity[], signal: AbortSignal) {
  signal.throwIfAborted();
  const slots = slotsFor(items);
  const models = new Map<IslandModelHint, IslandModel>();
  for (const slot of slots) {
    if (!models.has(slot.kind)) models.set(slot.kind, buildModel(slot.kind));
    slot.model = models.get(slot.kind);
  }
  return slots;
}

export async function tintedModel(memory: string, signal: AbortSignal): Promise<IslandModel> {
  const response = await fetch('/api/me/memories/' + encodeURIComponent(memory) + '/keepsake?part=model', {
    signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]), cache: 'no-store',
  });
  if (!response.ok) throw Error('暂时无法读取照片配色');
  return response.json();
}

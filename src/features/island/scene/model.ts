import { server } from '@/client/api';
import type { EntityThreeModelSpec, PersonalEntity } from '@/contracts/types';

export function slotsFor(items: PersonalEntity[]) {
  return items.filter((p) => p.onIsland && p.modelStatus === 'READY')
    .sort((a, b) => a.placement.slotIndex - b.placement.slotIndex || a.personalEntityId.localeCompare(b.personalEntityId))
    .map(p => ({ kind: p.modelHint, entityId: p.entityId, id: p.personalEntityId, memory: p.primaryMemoryId }));
}

import type { PublicPiece } from '@/contracts/harbor';
export type IslandPiece = PublicPiece | (Omit<PublicPiece, 'entityId'> & { entityId: null; memory: string });
export type Slot = IslandPiece & { model: EntityThreeModelSpec };

export async function readySlots(items: IslandPiece[], signal: AbortSignal): Promise<Slot[]> {
  const slots = await Promise.all(items.map(async slot => {
    signal.throwIfAborted();
    const { status, spec } = slot.entityId === null
      ? await server.privateModel(slot.id, false, signal)
      : await server.model(slot.entityId, false, signal);
    if (status !== 'READY' || !spec || !spec.primitives.length) return null;
    return { ...slot, model: spec };
  }));
  return slots.filter((slot): slot is Slot => slot !== null);
}

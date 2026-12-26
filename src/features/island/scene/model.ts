import { buildModel, type IslandModel } from '@/shared/island-model';
import type { PersonalEntity, IslandModelHint } from '@/contracts/types';
export type Slot = {
  id: string;
  entityId: string | null;
  status?: PersonalEntity['modelStatus'];
  slot: number;
  photo: string;
  memory: string;
  kind: IslandModelHint;
  model?: IslandModel;
};
const presets = ['cat', 'tree', 'cafe', 'dog', 'building'];
export function slotsFor(items: PersonalEntity[]): Slot[] {
  const slots: Slot[] = [],
    used = new Set<number>();
  let extra = 5;
  for (const p of [...items].sort((a, b) => a.placement.slotIndex - b.placement.slotIndex)) {
    const preset = presets.indexOf(p.modelHint);
    const slot = preset < 0 || used.has(preset) ? extra++ : preset;
    if (slot > 23) continue; // More memories remain reachable via the collection.
    used.add(slot);
    slots.push({
      slot,
      kind: p.modelHint,
      entityId: p.entityId,
      status: p.modelStatus,
      id: p.personalEntityId,
      memory: p.primaryMemoryId,
      photo: p.coverMedia.thumbUrl,
    });
  }
  return slots;
}

export async function readySlots(items: PersonalEntity[], signal: AbortSignal) {
  const slots = slotsFor(items);
  await Promise.all(
    slots
      .filter((s) => s.slot < 5)
      .map(async (slot) => {
        if (process.env.NEXT_PUBLIC_SNAPISLE_FIXTURES !== '1') {
          try {
            const response = await fetch(
              '/api/me/memories/' + encodeURIComponent(slot.memory) + '/keepsake?part=model',
              { signal: AbortSignal.any([signal, AbortSignal.timeout(3000)]), cache: 'no-store' },
            );
            if (response.ok) {
              slot.model = await response.json();
              return;
            }
          } catch {
            if (signal.aborted) return;
          }
        }
        slot.model = buildModel(slot.kind);
      }),
  );
  return slots;
}

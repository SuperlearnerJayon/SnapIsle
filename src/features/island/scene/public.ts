import { server } from '@/client/api';
import type { EntityModelResponse, EntityThreeModelSpec } from '@/contracts/types';
import type { Slot } from './model';

// Resolve only public jobs that exist. Only an explicit user action can POST.
export function watchModels(
  slots: Slot[],
  apply: (personalEntityId: string, spec: EntityThreeModelSpec | null) => void,
  signal: AbortSignal,
) {
  const byEntity = new Map(slots.map(s => [s.entityId, s]));
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const seen = new Map<string, string>();
  const revision = new Map<string, number>();
  function update(r: EntityModelResponse) {
    const id = r.entityId,
      slot = byEntity.get(id);
    if (!slot || signal.aborted) return;
    revision.set(id, (revision.get(id) || 0) + 1);
    clearTimeout(timers.get(id));
    const spec = r.status === 'READY' ? r.spec : null;
    if (spec && r.jobId && seen.get(id) !== r.jobId) {
      apply(slot.id, spec);
      seen.set(id, r.jobId);
    } else if (r.status === 'IDLE' && seen.delete(id)) apply(slot.id, null);
    if (r.status === 'PENDING' || r.status === 'GENERATING' || spec)
      timers.set(
        id,
        setTimeout(() => read(id), spec ? 45000 : 4000),
      );
  }
  async function read(id: string) {
    const generation = revision.get(id);
    try {
      const r = await server.model(id);
      if (generation === revision.get(id)) update(r);
    } catch {
      if (!signal.aborted && generation === revision.get(id))
        timers.set(
          id,
          setTimeout(() => read(id), 15000),
        );
    }
  }
  window.addEventListener(
    'isle-model',
    (event) => update((event as CustomEvent<EntityModelResponse>).detail),
    { signal },
  );
  signal.addEventListener('abort', () => timers.forEach((timer) => clearTimeout(timer)), { once: true });
  for (const slot of slots)
    if (slot.entityId && slot.status && slot.status !== 'IDLE' && slot.status !== 'FAILED')
      read(slot.entityId);
}

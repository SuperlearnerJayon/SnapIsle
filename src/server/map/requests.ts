import { z } from 'zod';
import type { CreateMapShareRequest, MapQuery } from '@/contracts/types';
import { DomainError } from '@/server/errors';

const entityIds = z.array(z.string().trim().min(1)).min(1);

export const createMapShareRequest: z.ZodType<CreateMapShareRequest> = z.object({ entityIds });

export function readMapQuery(params: URLSearchParams): MapQuery {
  const modes = params.getAll('mode');
  const mode = modes[0];
  if (modes.length !== 1 || (mode !== 'PERSONAL' && mode !== 'PUBLIC' && mode !== 'OVERLAP')) {
    throw new DomainError('VALIDATION_ERROR', 'mode 必须是 PERSONAL、PUBLIC 或 OVERLAP');
  }

  const boxes = params.getAll('bbox');
  if (boxes.length > 1) throw new DomainError('VALIDATION_ERROR', 'bbox 只能指定一次');
  const bbox = boxes[0];

  const selected = params.getAll('entityId');
  if (mode === 'OVERLAP') {
    const parsed = entityIds.safeParse(selected);
    if (!parsed.success) throw new DomainError('VALIDATION_ERROR', 'entityId 至少要选择一个公共实体');
    return { mode, bbox, entityId: parsed.data };
  }
  if (selected.length) throw new DomainError('VALIDATION_ERROR', 'entityId 仅用于 OVERLAP');
  return { mode, bbox };
}

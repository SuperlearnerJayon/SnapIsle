import { z } from 'zod';
import type {
  AcceptActionRequest, CancelActionRequest, CreateActionRequest, ReplyActionRequest,
} from '@/contracts/types';
import { DomainError } from '@/server/errors';
import { imageDataUrl } from '@/server/media';

const trimmedText = z.string().trim();
const nonemptyText = trimmedText.min(1);
const idempotentRequest = z.object({ idempotencyKey: nonemptyText });
const replyImage = trimmedText.regex(imageDataUrl);

export const createActionRequest: z.ZodType<CreateActionRequest> = idempotentRequest.extend({
  entityId: nonemptyText,
  kind: z.literal('WISH'),
  title: nonemptyText,
  description: nonemptyText,
  coinAmount: z.number().int().nonnegative().safe(),
});

export const replyActionRequest: z.ZodType<ReplyActionRequest> = z.union([
  idempotentRequest.extend({ text: nonemptyText, imageDataUrl: replyImage.optional() }),
  idempotentRequest.extend({ text: trimmedText.optional(), imageDataUrl: replyImage }),
]);

export const acceptActionRequest: z.ZodType<AcceptActionRequest> = idempotentRequest.extend({
  replyId: nonemptyText,
});

export const cancelActionRequest: z.ZodType<CancelActionRequest> = idempotentRequest;

export function parseRouteId(value: string, field: 'entityId' | 'actionId'): string {
  const parsed = nonemptyText.safeParse(value);
  if (!parsed.success) throw new DomainError('VALIDATION_ERROR', `${field} 格式不正确`);
  return parsed.data;
}

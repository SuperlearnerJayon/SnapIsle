import { z } from 'zod';
import type {
  CreatePublicEntityRequest, IdentifyRequest, LinkCollectionRequest, PublishContributionRequest,
  SaveToIslandRequest, VoteEntityNameRequest, UpdateCollectionRequest, UpdateQqGroupRequest, CreateStickerRequest,
} from '@/contracts/types';
import { imageDataUrl } from '@/server/media';

const text = z.string().trim().min(1);
export const collectionPatch: z.ZodType<UpdateCollectionRequest> = z.object({ privateName: text }).strict();
export const collectionLink: z.ZodType<LinkCollectionRequest> = z.object({
  entityId: text, idempotencyKey: text,
}).strict();
export const qqGroupPatch: z.ZodType<UpdateQqGroupRequest> = z.object({
  qqGroupNumber: z.string().regex(/^\d{5,12}$/).nullable(),
}).strict();
export const stickerRequest: z.ZodType<CreateStickerRequest> = z.object({
  entityId: text, caption: z.string().optional(), idempotencyKey: text,
}).strict();

const image = z.string().regex(imageDataUrl);
const point = z.object({
  lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180),
  zoneLabel: z.string().trim(), source: z.enum(['GPS', 'MANUAL_ZONE', 'NONE']),
});
const photo = {
  originalImageDataUrl: image, idempotencyKey: text, privateName: text.optional(),
  modelHint: z.enum(['cat', 'dog', 'tree', 'building', 'cafe', 'object']).optional(),
  takenAt: z.string().datetime({ offset: true }).transform(date => new Date(date).toISOString()).optional(),
};

export const saveRequest: z.ZodType<SaveToIslandRequest> = z.object({
  ...photo, entityId: text.nullable(), note: z.string().optional(), location: point.nullish(),
});
export const identifyRequest: z.ZodType<IdentifyRequest> = z.object({
  cropImageDataUrl: image, location: point.nullish(), areaHint: text.max(120).optional(),
});
export const createRequest: z.ZodType<CreatePublicEntityRequest> = z.object({
  ...photo, initialPublicName: text, summary: text,
  creationReason: z.enum(['NO_MATCH', 'REJECTED_CANDIDATES']),
  location: point.extend({ zoneLabel: text, source: z.enum(['GPS', 'MANUAL_ZONE']) }),
});
export const publishRequest: z.ZodType<PublishContributionRequest> = z.object({
  memoryId: text, caption: z.string().optional(),
});
export const voteRequest: z.ZodType<VoteEntityNameRequest> = z.object({
  nameId: text.nullish(), newName: text.nullish(), nameSource: z.enum(['INDEPENDENT', 'ASSISTED']).optional(),
}).strict().refine(v => !(v.nameId && v.newName) && (!v.nameSource || v.newName), { path: ['newName'] });

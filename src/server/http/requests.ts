import { outline } from '@/server/media/outline';
import { z } from 'zod';
import type {
  CreatePublicEntityRequest, IdentifyRequest, PublishContributionRequest,
  SaveToIslandRequest, VoteEntityNameRequest, UpdateCollectionRequest, UpdateQqGroupRequest, EditPrivatePhoto,
} from '@/contracts/types';
import { imageDataUrl } from '@/server/media';

const text = z.string().trim().min(1);
export const collectionPatch: z.ZodType<UpdateCollectionRequest> = z.object({
  privateName: text.optional(), collected: z.boolean().optional(), onIsland: z.boolean().optional(),
}).strict()
  .refine(input => Object.keys(input).length > 0, '至少提供一个修改字段')
  .refine(input => !(input.collected === false && input.onIsland === true), { path: ['onIsland'] });
export const qqGroupPatch: z.ZodType<UpdateQqGroupRequest> = z.object({
  qqGroupNumber: z.string().regex(/^\d{5,12}$/).nullable(),
}).strict();

const image = z.string().regex(imageDataUrl);
const point = z.object({
  lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180),
  zoneLabel: text, source: z.enum(['GPS', 'MANUAL_ZONE']),
});
const photo = {
  outline: outline.optional(),
  originalImageDataUrl: image, idempotencyKey: text, privateName: text.optional(),
  modelHint: z.enum(['cat', 'dog', 'tree', 'building', 'cafe', 'object']).optional(),
  takenAt: z.string().datetime({ offset: true }).transform(date => new Date(date).toISOString()).optional(),
};

const encounter = z.object({
  ...photo, intent: z.enum(['RECORD', 'BRING_HOME']), note: z.string().optional(),
}).strict();
export const saveRequest: z.ZodType<SaveToIslandRequest> = z.union([
  encounter.extend({ entityId: z.null(), location: z.null().optional(), privateTarget: text.optional() })
    .refine(input => !input.privateTarget || (!input.privateName && !input.modelHint), '续拍沿用原有私人档案'),
  encounter.extend({ entityId: text, location: point }),
]);
export const editPrivatePhoto: z.ZodType<EditPrivatePhoto> = z.object({
  outline: outline.nullable().optional(), note: z.string().optional(), takenAt: photo.takenAt,
}).strict().refine(input => Object.keys(input).length > 0, '请提供修改内容');
export const identifyRequest: z.ZodType<IdentifyRequest> = z.object({
  cropImageDataUrl: image, location: point,
}).strict();
export const createRequest: z.ZodType<CreatePublicEntityRequest> = z.object({
  ...photo, initialPublicName: text, summary: text,
  creationReason: z.enum(['NO_MATCH', 'REJECTED_CANDIDATES']),
  location: point,
}).strict();
export const publishRequest: z.ZodType<PublishContributionRequest> = z.object({
  memoryId: text, caption: z.string().optional(),
});
export const voteRequest: z.ZodType<VoteEntityNameRequest> = z.object({
  nameId: text.nullish(), newName: text.nullish(),
}).strict().refine(v => !(v.nameId && v.newName), { path: ['newName'] });

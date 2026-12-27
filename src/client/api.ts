import type {
  ApiError,
  ArchiveSubscription,
  UpdateQqGroupResponse,
  EntityModelResponse,
  PrivateModelResponse,
  IdentifyRequest,
  IdentifyResult,
  SubjectOutline,
  ListMyCollectionsResponse,
  ListMyMemoriesResponse,
  UpdateCollectionRequest,
  UpdateCollectionResponse,
  SaveToIslandRequest,
  SaveToIslandResponse,
  MemoryDetail, EditPrivatePhoto,
  EntityDetailResponse,
  PublishContributionRequest,
  PublishContributionResponse,
  RevokeContributionResponse,
  VoteEntityNameRequest,
  VoteEntityNameResponse,
  MapMode,
  MapResponse,
  CreatePublicEntityRequest,
  CreatePublicEntityResponse,
  EntityComment,
  AccountRequest,
  SessionResponse,
  MapShareResponse,
  ActionView,
  ListActionsResponse,
  CreateActionRequest,
  ReplyActionRequest,
  AcceptActionRequest,
  CancelActionRequest,
  AiSuggestRequest,
  AiSuggestResponse,
} from '@/contracts/types';

let current: SessionResponse | undefined, starting: Promise<SessionResponse> | undefined;
export function session(refresh = false) {
  if (!starting && current && !refresh) return Promise.resolve(current);
  if (!starting)
    starting = request<SessionResponse>('/session', 'POST')
      .then((res) => (current = res))
      .finally(() => {
        starting = undefined;
      });
  return starting;
}
async function request<T>(
  path: string,
  method = 'GET',
  body?: unknown,
  headers: Record<string, string> = {},
  signal?: AbortSignal,
): Promise<T> {
  signal?.throwIfAborted();
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort);
  const timeout = path === '/ai/outline' ? 95_000 : path === '/ai/identify' ? 22_000 : 45_000;
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const r = await fetch('/api' + path, {
      method,
      cache: 'no-store',
      signal: controller.signal,
      headers: body ? { 'Content-Type': 'application/json', ...headers } : headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    if (r.status === 204) return undefined as T;
    if (r.status === 401 && path !== '/session/account') {
      current = undefined;
      window.location.reload();
    }
    const result = await r.json().catch(() => null);
    if (!r.ok || !result) {
      const error: ApiError | undefined = result?.error ?? result;
      throw Object.assign(
        new Error(
          error?.message ||
            (r.status === 404 ? '未找到这条记录，或服务还未接入。' : '暂时无法读取，请重试。'),
        ),
        { code: error?.code, details: error?.details },
      );
    }
    return result;
  } catch (e) {
    signal?.throwIfAborted();
    if (controller.signal.aborted) throw new Error('等得有点久，请稍后再试。');
    throw e;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}
import type { World } from '@/contracts/world';
import type { FlashCommand, FlashMeet } from '@/contracts/flash';
const remote = {
  island: () => request<ListMyCollectionsResponse>('/me/collections'),
  memories: () => request<ListMyMemoriesResponse>('/me/memories'),
  updateCollection: (id: string, body: UpdateCollectionRequest) =>
    request<UpdateCollectionResponse>('/me/collections/' + encodeURIComponent(id), 'PATCH', body),
  identify: (body: IdentifyRequest, signal?: AbortSignal) =>
    request<IdentifyResult>('/ai/identify', 'POST', body, {}, signal),
  save: (body: SaveToIslandRequest) => request<SaveToIslandResponse>('/me/collections', 'POST', body),
  create: (body: CreatePublicEntityRequest) => request<CreatePublicEntityResponse>('/entities', 'POST', body),
  memory: (id: string) => request<MemoryDetail>('/me/memories/' + encodeURIComponent(id)),
  editPrivatePhoto: (id: string, changes: EditPrivatePhoto) =>
    request<MemoryDetail>('/me/memories/' + encodeURIComponent(id), 'PATCH', changes),
  detail: (id: string, signal?: AbortSignal) =>
    request<EntityDetailResponse>('/entities/' + encodeURIComponent(id), 'GET', undefined, {}, signal),
  publish: (id: string, body: PublishContributionRequest) =>
    request<PublishContributionResponse>(
      '/entities/' + encodeURIComponent(id) + '/contributions',
      'POST',
      body,
    ),
  revoke: (id: string) =>
    request<RevokeContributionResponse>('/contributions/' + encodeURIComponent(id), 'DELETE'),
  vote: (id: string, body: VoteEntityNameRequest) =>
    request<VoteEntityNameResponse>('/entities/' + encodeURIComponent(id) + '/vote', 'PUT', body),
  map: (mode: MapMode, share?: { code: string; ids: string[] }) => {
    const query = new URLSearchParams({ mode });
    if (mode === 'OVERLAP' && share) for (const id of share.ids) query.append('entityId', id);
    return request<MapResponse>(
      '/map?' + query,
      'GET',
      undefined,
      share ? { 'X-Map-Share': share.code } : {},
    );
  },
  comment: (id: string, body: string) =>
    request<{ comment: EntityComment }>('/entities/' + encodeURIComponent(id) + '/comments', 'POST', {
      body,
    }),
};
export type IslandApi = typeof remote;
export async function api(): Promise<IslandApi> {
  return remote;
}
export function message(err: unknown) {
  return err instanceof Error ? err.message : '出了点小问题，请重试。';
}
export function newId() {
  return crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
}

import type { Creation, Harbor, GuestIsland, Sailor } from '@/contracts/harbor';
const visitPath = (host: string) => '/visits/' + encodeURIComponent(host);
export const server = {
  profile: (input: {nickname: string; avatar?: string | null}) =>
    request<{ok: boolean}>('/me/profile', 'PATCH', input),
  account: (command: AccountRequest) => request<SessionResponse | void>('/session/account', 'POST', command),
  harbor: () => request<Harbor>('/me/harbor'),
  setOpen: (open: boolean) => request<{ open: boolean }>('/me/harbor', 'PUT', { open }),
  visit: (host: string) => request<GuestIsland>(visitPath(host)),
  follow: (host: string, following: boolean) => request<Sailor>(visitPath(host), 'PUT', { following }),
  common: (host: string) => request<MapResponse>(visitPath(host) + '?common'),
  keep: (id: string) => request<UpdateCollectionResponse>('/entities/' + encodeURIComponent(id) + '/keep', 'PUT'),
  studio: () => request<Creation[]>('/studio'),
  publish: (entityId: string, published: boolean) => request<Creation[]>('/studio', 'PUT', { entityId, published }),
  subscriptions: () => request<{ items: ArchiveSubscription[] }>('/me/subscriptions'),
  subscribe: (id: string, subscribed: boolean) =>
    request<{ subscribed: boolean }>('/me/subscriptions/' + encodeURIComponent(id), 'PUT', { subscribed }),
  readSubscription: (id: string, contributionId: string) =>
    request<{ unreadCount: number }>('/me/subscriptions/' + encodeURIComponent(id) + '/read', 'POST', { contributionId }),
  updateGroup: (id: string, qqGroupNumber: string | null) =>
    request<UpdateQqGroupResponse>('/entities/' + encodeURIComponent(id) + '/qq-group', 'PATCH', { qqGroupNumber }),
  model: (id: string, start = false, signal?: AbortSignal) =>
    request<EntityModelResponse>('/entities/' + encodeURIComponent(id) + '/model', start ? 'POST' : 'GET', undefined, {}, signal),
  trace: (cropImageDataUrl: string, signal: AbortSignal) =>
    request<{ outline: SubjectOutline }>('/ai/outline', 'POST', { cropImageDataUrl }, {}, signal),
  privateNames: (thumbnail: string, signal: AbortSignal) =>
    request<AiSuggestResponse>('/ai/private-names', 'POST', { thumbnail }, {}, signal),
  privateModel: (id: string, start = false, signal?: AbortSignal) =>
    request<PrivateModelResponse>('/me/collections/' + encodeURIComponent(id) + '/model', start ? 'POST' : 'GET', undefined, {}, signal),
  world: () => request<World>('/me/world'),
  saveWorld: (layout: World) => request<World>('/me/world', 'PUT', layout),
  flash: (entity?: string) =>
    request<FlashMeet[]>('/flash-meets' + (entity ? '?entityId=' + encodeURIComponent(entity) : '')),
  act: (cmd: FlashCommand) => request<FlashMeet>('/flash-meets', 'POST', cmd),
  share: (entityIds: string[]) => request<MapShareResponse>('/map/shares', 'POST', { entityIds }),
  shareExpiry: () => request<{ expiresAt: string | null }>('/map/shares/current'),
  unshare: () => request<void>('/map/shares/current', 'DELETE'),
  suggest: (body: AiSuggestRequest) => request<AiSuggestResponse>('/ai/suggest', 'POST', body),
  wishes: (id?: string) =>
    request<ListActionsResponse>(id ? '/entities/' + encodeURIComponent(id) + '/actions' : '/me/actions'),
  post: (body: CreateActionRequest) => request<ActionView>('/actions', 'POST', body),
  reply: (id: string, body: ReplyActionRequest) =>
    request<ActionView>('/actions/' + encodeURIComponent(id) + '/replies', 'POST', body),
  accept: (id: string, body: AcceptActionRequest) =>
    request<ActionView>('/actions/' + encodeURIComponent(id) + '/accept', 'POST', body),
  cancel: (id: string, body: CancelActionRequest) =>
    request<ActionView>('/actions/' + encodeURIComponent(id) + '/cancel', 'POST', body),
};

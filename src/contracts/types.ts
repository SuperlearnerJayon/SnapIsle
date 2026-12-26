/**
 * 拍拍岛 SnapIsle — 唯一跨端共享契约 (Single Source of Truth)
 *
 * 约束：
 * 1. 本文件严禁导入 React、Three.js、SQLite 或任何大模型 SDK。
 * 2. 四个核心 ID 严格区分：
 *    - entityId: 公共实体 ID（如 "E17"），未关联公共档案时为 null。
 *    - personalEntityId: 个人小岛主收藏 ID（如 "PA"），小岛点击永远先回传此 ID。
 *    - memoryId: 单次遇见与原片记录 ID（如 "M1"），同一实体可有多次遇见。
 *    - contributionId: 用户主动公开到公共档案的记录 ID（如 "C2"），撤回时按此 ID 失效。
 * 3. 拍照上传策略（首版约定）：
 *    - 识图阶段 (`POST /api/ai/identify`) 仅传压缩后的选定裁片 dataUrl，服务端不落盘。
 *    - 私存带回 (`POST /api/me/collections`) 时上传原图，服务端落 `.local/uploads/` 并颁发受控 URL `/api/media/[mediaId]`。
 */

/* =========================
 * 1. 基础枚举与错误契约
 * ========================= */

export type ApiErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'VALIDATION_ERROR'
  | 'NON_PHYSICAL_ENTITY'
  | 'IDENTIFY_INCONCLUSIVE'
  | 'IDENTIFY_TIMEOUT'
  | 'IDENTIFY_PARSE_FAILED'
  | 'IDENTIFY_UNAVAILABLE'
  | 'MODEL_UNAVAILABLE'
  | 'STICKER_FAILED'
  | 'STICKER_UNAVAILABLE'
  | 'STICKER_TIMEOUT'
  | 'INSUFFICIENT_COINS'
  | 'ALREADY_SETTLED'
  | 'INVALID_STATE_TRANSITION'
  | 'CONFLICT'
  | 'INTERNAL_ERROR';

export interface ApiError {
  code: ApiErrorCode;
  message: string;
  details?: Record<string, unknown>;
}

export type LocationSource = 'GPS' | 'MANUAL_ZONE' | 'NONE';

export interface GeoPoint {
  lat: number;
  lng: number;
  zoneLabel: string;
  source: LocationSource;
}

/** 受控媒体访问地址：统一走 `/api/media/[mediaId]`，按当前会话权限校验 */
export interface MediaUrls {
  mediaId: string;
  /** 缩略图访问地址（如 `/api/media/med_1?variant=thumb`） */
  thumbUrl: string;
  /** 原图访问地址（如 `/api/media/med_1?variant=original`） */
  originalUrl: string;
}

/* =========================
 * 2. 用户与会话
 * ========================= */

export interface User {
  userId: string;
  nickname: string;
  avatarColor: string;
  coinsAvailable: number;
  coinsFrozen: number;
  createdAt: string;
}

/** POST /api/session（无请求体，建立或复用匿名会话） */
export interface SessionResponse {
  user: User;
}

/* =========================
 * 3. 公共实体与 AUR 命名
 * ========================= */

export interface EntityName {
  nameId: string;
  entityId: string;
  name: string;
  /** 历史累计获得爱心数（不随时间减少） */
  totalLikes: number;
  /** 当前有效票，换票和撤票会减少。 */
  activeLikes?: number;
  /** 按 AUR 半衰期 180 天衰减计算出的当前热度（仅服务端计算） */
  popularityScore: number;
  /** 是否为当前「当代大名」 */
  isCurrentTitle: boolean;
  /** 当前会话用户是否正把唯一有效票投给此名 */
  viewerVoted: boolean;
  createdAt: string;
  /** 曾经登顶成为当代大名的时间（若从未登顶则为 null） */
  crownedAt: string | null;
}

export interface NameCrownHistoryEntry {
  nameId: string;
  name: string;
  crownedAt: string;
  supersededAt: string | null;
}

export interface Entity {
  modelStatus?: EntityModelStatus;
  entityId: string;
  /** 当代大名（由服务端按 AUR 热度选出） */
  currentName: string;
  /** 实体客观摘要（如「南门红砖台阶旁的橘白猫」「银杏大道三号老银杏」） */
  summary: string;
  /** 公共粗略位置（猫等活物仅暴露大致活动区，不暴露私人精确坐标） */
  publicLocation: {
    lat: number;
    lng: number;
    zoneLabel: string;
  };
  /** 仅取有效公开图；最后一张撤回后为 null，绝不使用私照 */
  coverMedia: MediaUrls | null;
  /** 有效公开照片数 */
  publicPhotoCount: number;
  /** 收藏/在意这个实体的总人数 */
  keeperCount: number;
  /** 可选：经确认的 QQ 群号（用于底部讨论区一键复制，不自造站内 IM） */
  qqGroupNumber: string | null;
  createdAt: string;
  updatedAt: string;
}

/* =========================
 * 4. 个人小岛收藏、遇见与公开贡献
 * ========================= */

/** 小岛展示外观（用于 3D 预制件或 2.5D 退路，均不作为实体唯一标识） */
export type IslandModelHint = 'cat' | 'dog' | 'tree' | 'building' | 'cafe' | 'object';

export interface IslandPlacement {
  slotIndex: number;
  x: number;
  z: number;
  rotationY: number;
}

export interface IslandHint {
  contributionId?: string;
  kind: 'NEW_PUBLIC_PHOTO' | 'NAME_CHANGED' | 'WISH_REPLY' | 'ACTION_UPDATE';
  label: string;
  createdAt: string;
}

/** 个人条目；同一用户对同一公共实体只有一份，可仅记录相遇。 */
export interface PersonalEntity {
  collected: boolean;
  /** 上岛必已收藏；收起仍保留坐标。 */
  onIsland: boolean;
  modelStatus?: EntityModelStatus;
  personalEntityId: string;
  ownerUserId: string;
  /** 关联的公共实体 ID；纯私人带回尚未关联时为 null */
  entityId: string | null;
  /** 我给它取的私人爱称（绝不被公共大名覆盖，也不对他人可见） */
  privateName: string;
  /** 首次或主展示来源记忆 ID（点击小岛对象优先找回此原片） */
  primaryMemoryId: string;
  /** 岛上主展示图（取自本人来源记忆，受本人会话保护） */
  coverMedia: MediaUrls;
  modelHint: IslandModelHint;
  placement: IslandPlacement;
  /** 关联公共实体当前的当代大名（未关联时为 null） */
  publicCurrentName: string | null;
  /** 岛内轻提示（替代通知中心，点开即消） */
  pendingHints: IslandHint[];
  createdAt: string;
  updatedAt: string;
}

/** 个人某一次遇见/拍照记录（默认严格私有） */
export interface Memory {
  memoryId: string;
  personalEntityId: string;
  ownerUserId: string;
  entityId: string | null;
  media: MediaUrls;
  note: string;
  /** 照片拍摄时间（用于今昔对照） */
  takenAt: string;
  /** 上传入库时间 */
  createdAt: string;
  /** 私人精确或片区位置（仅本人可见） */
  location: GeoPoint | null;
  /** 若该记忆曾发布过公开贡献，指向对应 contributionId（撤回后为 null） */
  activeContributionId: string | null;
}

/** 经用户明确授权公开到实体档案的记录（可随时撤回） */
/** 仅主动订阅的公共档案；已读进度独立于私人相遇。 */
export interface ArchiveSubscription {
  entityId: string;
  currentName: string;
  unreadCount: number;
  latest: Contribution | null;
}

export interface Contribution {
  contributionId: string;
  entityId: string;
  authorUserId: string;
  authorNickname: string;
  /** 公开副本媒体（独立于私人原片 mediaId；撤回后该 URL 立即失效） */
  media: MediaUrls;
  caption: string;
  takenAt: string;
  createdAt: string;
  status: 'ACTIVE' | 'REVOKED';
}

/* =========================
 * 5. 拍一下识图 (`POST /api/ai/identify`)
 * ========================= */

export type IdentifyStatus =
  | 'MATCHED'
  | 'AMBIGUOUS'
  | 'NO_MATCH'
  | 'REJECTED_NON_PHYSICAL'
  | 'TIMEOUT';

export interface IdentifyCandidate {
  entityId: string;
  currentName: string;
  summary: string;
  zoneLabel: string;
  coverMedia: MediaUrls;
  /** 0 ~ 1 置信度 */
  confidence: number;
  /** 人类可读的细粒度视觉比对依据 */
  reason: string;
  /** 距当前拍摄位置的估算距离（米，无 GPS 时为 null） */
  distanceMeters: number | null;
}

export interface IdentifyRequest {
  /** 仅掌握校名或片区时填入，无需虚构坐标。 */
  areaHint?: string;
  /** 压缩后的选定裁片 data URL（如 data:image/jpeg;base64,...），服务端不落盘 */
  cropImageDataUrl: string;
  location?: GeoPoint | null;
}

export interface IdentifyResult {
  status: IdentifyStatus;
  /** 画面客观描述（供后续「帮我想」按需补全，不抢先替用户起名） */
  visualSummary: string;
  /** 模型建议的小岛外观提示（仅作默认展示） */
  suggestedModelHint: IslandModelHint;
  /** 若 status === 'REJECTED_NON_PHYSICAL'，给出友好拒绝说明 */
  rejectionReason?: string;
  /** 候选实体列表（MATCHED 时首项为最高置信命中；AMBIGUOUS 时为待用户区分的候选） */
  candidates: IdentifyCandidate[];
  /** 识图直接允许建档仅限 NO_MATCH；人工否认已有候选另由用户确认。超时禁止建档。 */
  canCreatePublicEntity: boolean;
}

/* =========================
 * 6. 第一轮核心 HTTP DTO
 * ========================= */

/** GET /api/me/memories：本人的全部相遇，按入库从新到旧，读取不清提示。 */
export interface ListMyMemoriesResponse {
  items: GetMemoryResponse[];
}

/** GET /api/me/collections：仅含已收藏的条目，包括收起的条目。 */
export interface ListMyCollectionsResponse {
  items: PersonalEntity[];
  /** 空岛时的路过彩蛋访客（无附近数据时标为示例访客，不自动加入收藏） */
  guestVisitor: {
    entityId: string;
    currentName: string;
    summary: string;
    coverMedia: MediaUrls;
    isNearby: boolean;
    label: string;
  } | null;
}

/** POST /api/me/collections（先带回家 / 再拍同物新增遇见） */
export interface SaveToIslandRequest {
  /** 仅记录不改变已有摆放，也不自动加入收藏。 */
  intent: 'RECORD' | 'BRING_HOME';
  /** 原图 data URL（首版直接上传，服务端落盘并生成缩略图与受控 URL） */
  originalImageDataUrl: string;
  /** 可选关联公共实体；纯私人带回时传 null */
  entityId: string | null;
  /** 新条目的私人爱称；再遇沿用已有私名 */
  privateName?: string;
  note?: string;
  takenAt?: string;
  location?: GeoPoint | null;
  modelHint?: IslandModelHint;
  /** 客户端防连点去重键 */
  idempotencyKey: string;
}

export interface SaveToIslandResponse {
  personalEntity: PersonalEntity;
  memory: Memory;
  /** 是否复用了已有的主收藏 */
  reusedPersonalEntity: boolean;
}

/** POST /api/entities（用户明确发起新建公共档案） */
export interface CreatePublicEntityRequest {
  /** 未匹配，或用户明确否认 MATCHED / AMBIGUOUS 的候选后主动建档 */
  creationReason: 'NO_MATCH' | 'REJECTED_CANDIDATES';
  /** 必须传入之前识图或私人记忆的来源图 */
  originalImageDataUrl: string;
  initialPublicName: string;
  summary: string;
  location: GeoPoint;
  modelHint?: IslandModelHint;
  /** 同时带回小岛；私人爱称可省略 */
  privateName?: string;
  takenAt?: string;
  idempotencyKey: string;
}

export interface CreatePublicEntityResponse {
  entity: Entity;
  personalEntity: PersonalEntity;
  memory: Memory;
  contribution: Contribution;
}

/** GET /api/me/memories/[id] */
export interface GetMemoryResponse {
  memory: Memory;
  personalEntity: PersonalEntity;
}

/** GET /api/entities/[id]（公共字段与本人私有数据显式分离） */
export interface EntityDetailResponse {
  /** 仅建档人可编辑公共群号。 */
  canEditQqGroup: boolean;
  entity: Entity;
  names: EntityName[];
  crownHistory: NameCrownHistoryEntry[];
  /** 仅含 ACTIVE 状态的公开贡献 */
  contributions: Contribution[];
  /** 底部轻量评论（讨论区） */
  comments: EntityComment[];
  /** 当前访问者自己的私有信息（他人访问时为 null，绝不混入公共字段） */
  viewerPersonal: {
    personalEntity: PersonalEntity;
    memories: Memory[];
  } | null;
}

export interface EntityComment {
  commentId: string;
  entityId: string;
  authorUserId: string;
  authorNickname: string;
  body: string;
  createdAt: string;
}

/** POST /api/entities/[id]/contributions */
export interface PublishContributionRequest {
  /** 从本人已有私人记忆中选择一条公开（服务端复制为独立公开媒体，不影响私照） */
  memoryId: string;
  caption?: string;
}

export interface PublishContributionResponse {
  contribution: Contribution;
}

/** DELETE /api/contributions/[id] */
export interface RevokeContributionResponse {
  contributionId: string;
  status: 'REVOKED';
  /** 原作者的私人记忆保持完好 */
  memoryPreserved: true;
}

/** PUT /api/entities/[id]/vote */
export interface VoteEntityNameRequest {
  /** 投票给已有 nameId，或传 newName 提名新外号并投票；两者皆空则撤回当前投票 */
  nameId?: string | null;
  newName?: string | null;
}

export interface VoteEntityNameResponse {
  entityId: string;
  currentName: string;
  names: EntityName[];
  crownHistory: NameCrownHistoryEntry[];
}

/* =========================
 * 7. 真实照片地图 (`GET /api/map`)
 * ========================= */

export type MapMode = 'PERSONAL' | 'PUBLIC' | 'OVERLAP';

export interface MapMarker {
  markerId: string;
  entityId: string | null;
  personalEntityId: string | null;
  title: string;
  lat: number;
  lng: number;
  zoneLabel: string;
  /** 地图永远用真实实拍照片气泡，不用 Q 版图标替代 */
  photoMedia: MediaUrls;
  isOverlapShared: boolean;
}

export interface MapResponse {
  mode: MapMode;
  markers: MapMarker[];
}

/* =========================
 * 8. 第二轮：三类活动、Coins 账本与 AI 补全/表情包
 * ========================= */

export type ActionKind = 'WISH' | 'FLASH_MEET' | 'CROWDFUND';

export type ActionStatus =
  | 'OPEN'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'PENDING_FULFILLMENT'
  | 'CANCELLED';

export interface EntityAction {
  actionId: string;
  entityId: string;
  kind: ActionKind;
  creatorUserId: string;
  creatorNickname: string;
  title: string;
  description: string;
  status: ActionStatus;
  /** 心愿悬赏 / 闪聚门槛 / 众筹目标（统一走 Coins） */
  coinAmount: number;
  /** 众筹当前已筹金额或闪聚当前已报名人数 */
  currentProgress: number;
  /** 闪聚成局人数门槛或众筹目标额 */
  targetThreshold: number;
  expiresAt: string | null;
  createdAt: string;
}

export interface ActionReply {
  replyId: string;
  actionId: string;
  responderUserId: string;
  responderNickname: string;
  text: string;
  media: MediaUrls | null;
  accepted: boolean;
  createdAt: string;
}

export interface ActionParticipant {
  participantId: string;
  actionId: string;
  userId: string;
  role: 'CREATOR' | 'RESPONDER' | 'JOINER' | 'BACKER';
  coinsCommitted: number;
  createdAt: string;
}

export type CoinLedgerReason =
  | 'SIGNUP_BONUS'
  | 'ACTION_FREEZE'
  | 'ACTION_SETTLE'
  | 'ACTION_REFUND'
  | 'PLATFORM_FEE'
  | 'STICKER_FREEZE'
  | 'STICKER_GENERATE'
  | 'STICKER_REFUND';

export interface CoinLedgerEntry {
  entryId: string;
  userId: string;
  businessRefId: string;
  idempotencyKey: string;
  reason: CoinLedgerReason;
  deltaAvailable: number;
  deltaFrozen: number;
  /** 预留平台静默收税/抽成字段（首版默认 0，可由服务端配置开启） */
  platformFee: number;
  balanceAvailableAfter: number;
  balanceFrozenAfter: number;
  createdAt: string;
}

export interface AiSuggestRequest {
  kind: 'NAME' | 'WISH';
  visualSummary: string;
  entityName?: string;
}

export interface AiSuggestResponse {
  suggestions: string[];
}

export type StickerScope = 'PRIVATE' | 'PUBLIC';

export interface StickerResponse {
  stickerId: string;
  entityId: string;
  scope: StickerScope;
  media: MediaUrls;
  caption: string;
  coinsSpent: number;
  createdAt: string;
}

/* =========================
 * 9. 地图分享、评论与心愿 HTTP DTO
 * ========================= */

/** GET /api/map。bbox 顺序为西、南、东、北，用英文逗号分隔。重叠时重复传 entityId，另带 X-Map-Share 头。 */
export type MapQuery =
  | { mode: 'PERSONAL' | 'PUBLIC'; bbox?: string }
  | { mode: 'OVERLAP'; entityId: string[]; bbox?: string };

/** POST /api/map/shares，仅选本人已收藏的公共实体。 */
export interface CreateMapShareRequest {
  entityIds: string[];
}

/** 新码替换旧码，30 分钟过期；DELETE /api/map/shares/current 撤销后返回 204。 */
export interface MapShareResponse {
  shareCode: string;
  expiresAt: string;
}

/** POST /api/entities/[entityId]/comments */
export interface CreateCommentRequest {
  body: string;
}

export interface CreateCommentResponse {
  comment: EntityComment;
}

/** 行动写入的返回值。发起人看全部回信，回复者仅看自己的，其他人看到空数组。 */
export interface ActionView {
  action: EntityAction;
  replies: ActionReply[];
}

/** GET /api/entities/[entityId]/actions 或 /api/me/actions（含已完成和已取消）。 */
export interface ListActionsResponse {
  items: ActionView[];
}

/** POST /api/actions。coinAmount 为非负整数，0 表示免费。每次新操作用新键，重试沿用原键。 */
export interface CreateActionRequest {
  entityId: string;
  kind: 'WISH';
  title: string;
  description: string;
  coinAmount: number;
  idempotencyKey: string;
}

/** POST /api/actions/[actionId]/replies。至少提交一项，照片只给回信双方看。 */
export type ReplyActionRequest = { idempotencyKey: string } & (
  | { text: string; imageDataUrl?: string }
  | { text?: string; imageDataUrl: string }
);

/** POST /api/actions/[actionId]/accept。仅发起人可验收本单中的一封回信。 */
export interface AcceptActionRequest {
  replyId: string;
  idempotencyKey: string;
}

/** POST /api/actions/[actionId]/cancel。仅发起人可在验收前取消。 */
export interface CancelActionRequest {
  idempotencyKey: string;
}

/* =========================
 * 岛上实体外观（模型只描述形状，落位与点击仍跟随个人收藏）
 * ========================= */

export type EntityModelStatus = 'IDLE' | 'PENDING' | 'GENERATING' | 'READY' | 'FAILED';
export type Vec3 = [number, number, number];

/** 局部坐标 Y 向上、+Z 朝前；旋转为 XYZ 欧拉角（弧度），颜色 #RRGGBB。 */
export type ModelPrimitive = {
  position: Vec3;
  rotation: Vec3;
  color: string;
} & (
  | { kind: 'box'; size: Vec3 }
  | { kind: 'lit'; size: Vec3 }
  | { kind: 'rock'; radii: Vec3; low: boolean }
  | { kind: 'cyl'; radius: number; height: number; segments: number; topRatio: number }
);

/** 服务端计算变换后边界，底面中心为原点，最长边为 1。 */
export interface EntityThreeModelSpec {
  version: 1;
  primitives: ModelPrimitive[];
  animation: 'NONE' | 'BREATHE' | 'SWAY';
  bounds: { min: Vec3; max: Vec3 };
  hitBox: { center: Vec3; size: Vec3 };
}

/** GET 只读；POST 首次申请、复用或失败后重试。仅 READY 带 spec。 */
export interface EntityModelResponse {
  entityId: string;
  status: EntityModelStatus;
  jobId: string | null;
  spec: EntityThreeModelSpec | null;
  errorCode: string | null;
  /** Single-host worker heartbeat; only included for queued/running jobs. */
  workerAvailable?: boolean;
}

/* =========================
 * 收藏补认、群号及私有表情包
 * ========================= */

/** PATCH /api/me/collections/[personalEntityId]：至少修改一项；取消收藏同时收起。 */
export interface UpdateCollectionRequest {
  privateName?: string;
  collected?: boolean;
  onIsland?: boolean;
}

export interface UpdateCollectionResponse {
  personalEntity: PersonalEntity;
}

/** POST /api/me/collections/[personalEntityId]/link：只补认，不公开、不换绑。 */
export interface LinkCollectionRequest {
  entityId: string;
  idempotencyKey: string;
}

/** 若已有另一份主收藏，409 CONFLICT 的 details.existingPersonalEntityId 指向本人的目标收藏。 */
export type LinkCollectionResponse = UpdateCollectionResponse;

/** PATCH /api/entities/[entityId]/qq-group：仅建档人可设置或撤销。 */
export interface UpdateQqGroupRequest {
  qqGroupNumber: string | null;
}
export type UpdateQqGroupResponse = UpdateQqGroupRequest;

/** POST /api/ai/sticker：每张 10 币；重试沿用同一键，成功返回 StickerResponse。 */
export interface CreateStickerRequest {
  entityId: string;
  caption?: string;
  idempotencyKey: string;
}

/** GET /api/me/stickers：仅列出本人已成功生成的私有贴纸。 */
export interface ListMyStickersResponse {
  items: StickerResponse[];
}

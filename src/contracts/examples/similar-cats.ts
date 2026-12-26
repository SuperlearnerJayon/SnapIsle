/**
 * 契约样例 2：两只同色橘猫不误合并 + 识别超时不开放公共建档 + 先私人带回
 *
 * 对应验收场景：
 * - E17（南门橘白猫，左耳有缺口）与 E18（图书馆橘白猫，前爪有白袜）同为橘白猫。
 * - 用户在中间草坪拍到一只侧身橘白猫，VLM 无法唯一笃定 → 返回 `AMBIGUOUS` 并列出两只候选及细粒度理由，绝不静默合并。
 * - 若识别超时 → 返回 `TIMEOUT` 且 `canCreatePublicEntity: false`，允许手选附近候选或先带回我的岛（`entityId: null`）。
 */

import type {
  CreatePublicEntityRequest,
  IdentifyResult,
  SaveToIslandRequest,
  SaveToIslandResponse,
} from '../types';

export const SIMILAR_CATS_FIXTURE = {
  /** 1) 两只同色猫歧义响应（POST /api/ai/identify） */
  ambiguousIdentifyResult: {
    status: 'AMBIGUOUS',
    visualSummary: '草坪上侧身坐着的橘白猫，光线逆光，耳尖与前爪细节不够清晰',
    suggestedModelHint: 'cat',
    canCreatePublicEntity: false,
    candidates: [
      {
        entityId: 'E17',
        currentName: '烤肠税征收员',
        summary: '南门红砖台阶旁常驻的橘白猫，左耳有小缺口',
        zoneLabel: '南门红砖台阶附近',
        coverMedia: {
          mediaId: 'med_e17_cover',
          thumbUrl: '/api/media/med_e17_cover?variant=thumb',
          originalUrl: '/api/media/med_e17_cover?variant=original',
        },
        confidence: 0.64,
        reason: '背毛橘白分布接近，但当前角度看不清左耳缺口，需你确认',
        distanceMeters: 120,
      },
      {
        entityId: 'E18',
        currentName: '图书馆监考官',
        summary: '图书馆北侧草坪的橘白猫，四只爪子都有明显白袜',
        zoneLabel: '图书馆北侧草坪',
        coverMedia: {
          mediaId: 'med_e18_cover',
          thumbUrl: '/api/media/med_e18_cover?variant=thumb',
          originalUrl: '/api/media/med_e18_cover?variant=original',
        },
        confidence: 0.59,
        reason: '脸型和毛色相近，若前爪有明显白袜更可能是这一只',
        distanceMeters: 95,
      },
    ],
  } satisfies IdentifyResult,

  /** 2) 识别超时响应（不伪装为 NO_MATCH，不开放新建公共档案，仍可私人带回） */
  timeoutIdentifyResult: {
    status: 'TIMEOUT',
    visualSummary: '',
    suggestedModelHint: 'object',
    canCreatePublicEntity: false,
    candidates: [],
  } satisfies IdentifyResult,

  /** 3) 非现实实体被服务端拦截（例如拍了一张 ChatGPT 网页截图） */
  rejectedNonPhysicalResult: {
    status: 'REJECTED_NON_PHYSICAL',
    visualSummary: '电脑屏幕上的 ChatGPT 网页对话界面截图',
    suggestedModelHint: 'object',
    rejectionReason: '拍拍岛只收录现实世界里能到达的具体事物或地点，可以去拍拍学校的 AI 社团或你常去的咖啡店哦。',
    canCreatePublicEntity: false,
    candidates: [],
  } satisfies IdentifyResult,

  /** 4) 用户暂不确定，选择「先带回我的岛」（POST /api/me/collections，entityId = null） */
  savePrivateUnlinkedRequest: {
    intent: 'BRING_HOME',
    originalImageDataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/...',
    entityId: null,
    privateName: '草坪上的害羞橘猫',
    note: '没看清耳朵，先带回小岛，下次遇到再认',
    takenAt: '2026-12-26T06:50:00.000Z',
    location: {
      lat: 30.5371,
      lng: 114.3652,
      zoneLabel: '中心草坪',
      source: 'MANUAL_ZONE',
    },
    modelHint: 'cat',
    idempotencyKey: 'idem_save_unlinked_001',
  } satisfies SaveToIslandRequest,

  savePrivateUnlinkedResponse: {
    reusedPersonalEntity: false,
    personalEntity: {
      personalEntityId: 'PC',
      ownerUserId: 'U_ALPHA',
      entityId: null,
      privateName: '草坪上的害羞橘猫',
      collected: true,
      onIsland: true,
      primaryMemoryId: 'M9',
      coverMedia: {
        mediaId: 'med_m9_private',
        thumbUrl: '/api/media/med_m9_private?variant=thumb',
        originalUrl: '/api/media/med_m9_private?variant=original',
      },
      modelHint: 'cat',
      placement: { slotIndex: 1, x: -1.4, z: 0.5, rotationY: -0.3 },
      publicCurrentName: null,
      pendingHints: [],
      createdAt: '2026-12-26T06:50:12.000Z',
      updatedAt: '2026-12-26T06:50:12.000Z',
    },
    memory: {
      memoryId: 'M9',
      personalEntityId: 'PC',
      ownerUserId: 'U_ALPHA',
      entityId: null,
      media: {
        mediaId: 'med_m9_private',
        thumbUrl: '/api/media/med_m9_private?variant=thumb',
        originalUrl: '/api/media/med_m9_private?variant=original',
      },
      note: '没看清耳朵，先带回小岛，下次遇到再认',
      takenAt: '2026-12-26T06:50:00.000Z',
      createdAt: '2026-12-26T06:50:12.000Z',
      location: {
        lat: 30.5371,
        lng: 114.3652,
        zoneLabel: '中心草坪',
        source: 'MANUAL_ZONE',
      },
      activeContributionId: null,
    },
  } satisfies SaveToIslandResponse,
};

/** 与先私存互斥的另一条路径：明确否认两只候选，再确认公开建档。 */
export const CREATE_AFTER_REJECTION = {
  creationReason: 'REJECTED_CANDIDATES',
  originalImageDataUrl: SIMILAR_CATS_FIXTURE.savePrivateUnlinkedRequest.originalImageDataUrl,
  initialPublicName: '小尾巴',
  summary: '中心草坪常见的橘白猫，尾尖有一圈白毛',
  location: SIMILAR_CATS_FIXTURE.savePrivateUnlinkedRequest.location,
  idempotencyKey: 'idem_create_grass_cat_001',
} satisfies CreatePublicEntityRequest;

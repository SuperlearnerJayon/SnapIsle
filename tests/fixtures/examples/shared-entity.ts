/**
 * 契约样例 1：甲私存、乙公开、随后乙撤回（双会话可见性裁剪验证）
 *
 * 对应验收场景：
 * - 公共实体 E17（南门橘白猫）
 * - 甲 (U_ALPHA) 毕业那天私存 PA，来源原片 M1，私人爱称「门卫」，照片仅自己可见。
 * - 乙 (U_BETA) 两年后认出 E17，从自己的记忆 M2 明确发布公开贡献 C2（雪天猫窝照），并将当代大名投成「烤肠税征收员」。
 * - 甲打开 E17：能看到「烤肠税征收员」、历史名「门卫」和乙的公开照 C2，同时保留自己的私名与原片 M1。
 * - 乙打开 E17：看不到甲的私名「门卫」与原片 M1。
 * - 乙撤回 C2 后：甲再访问 E17 不再包含 C2，且旧公开媒体链接 `/api/media/med_c2_public` 返回 404；双方私人记忆 M1/M2 均不受影响。
 */

import type {
  ApiError,
  EntityDetailResponse,
  ListMyCollectionsResponse,
  RevokeContributionResponse,
  VoteEntityNameRequest,
} from '../../../src/contracts/types';

export const SHARED_ENTITY_FIXTURE = {
  /** 1) 甲打开自己的小岛（GET /api/me/collections，会话 = U_ALPHA） */
  alphaIslandCollections: {
    items: [
      {
        personalEntityId: 'PA',
        ownerUserId: 'U_ALPHA',
        entityId: 'E17',
        privateName: '门卫',
        collected: true,
        onIsland: true,
        primaryMemoryId: 'M1',
        coverMedia: {
          mediaId: 'med_m1_private',
          thumbUrl: '/api/media/med_m1_private?variant=thumb',
          originalUrl: '/api/media/med_m1_private?variant=original',
        },
        modelHint: 'cat',
        placement: { slotIndex: 0, x: 1.2, z: -0.8, rotationY: 0.4 },
        publicCurrentName: '烤肠税征收员',
        pendingHints: [
          {
            kind: 'NEW_PUBLIC_PHOTO',
            label: '有人刚拍了它的雪天近照',
            createdAt: '2026-12-20T09:15:00.000Z',
          },
          {
            kind: 'NAME_CHANGED',
            label: '大家最近更常叫它「烤肠税征收员」',
            createdAt: '2026-12-20T09:16:00.000Z',
          },
        ],
        createdAt: '2024-06-18T10:00:00.000Z',
        updatedAt: '2026-12-20T09:16:00.000Z',
      },
    ],
    otherPhotos: [],
  } satisfies ListMyCollectionsResponse,

  /** 2) 乙公开 C2 后，甲查看 E17 详情（GET /api/entities/E17，会话 = U_ALPHA） */
  alphaEntityDetailBeforeRevoke: {
    entity: {
      entityId: 'E17',
      currentName: '烤肠税征收员',
      summary: '南门红砖台阶旁常驻的橘白猫，左耳有小缺口',
      publicLocation: {
        lat: 30.5362,
        lng: 114.3641,
        zoneLabel: '南门红砖台阶附近',
      },
      coverMedia: {
        mediaId: 'med_c2_public',
        thumbUrl: '/api/media/med_c2_public?variant=thumb',
        originalUrl: '/api/media/med_c2_public?variant=original',
      },
      publicPhotoCount: 1,
      keeperCount: 2,
      qqGroupNumber: '829401736',
      createdAt: '2024-06-18T10:00:00.000Z',
      updatedAt: '2026-12-20T09:16:00.000Z',
    },
    names: [
      {
        nameId: 'N_E17_2',
        entityId: 'E17',
        name: '烤肠税征收员',
        totalLikes: 8,
        popularityScore: 7.92,
        isCurrentTitle: true,
        viewerVoted: false,
        createdAt: '2026-12-18T08:00:00.000Z',
        crownedAt: '2026-12-20T09:16:00.000Z',
      },
      {
        nameId: 'N_E17_1',
        entityId: 'E17',
        name: '门卫',
        totalLikes: 20,
        popularityScore: 1.25,
        isCurrentTitle: false,
        viewerVoted: true,
        createdAt: '2024-06-18T10:00:00.000Z',
        crownedAt: '2024-06-18T10:00:00.000Z',
      },
    ],
    nextVoteAt: null,
    crownHistory: [
      {
        nameId: 'N_E17_1',
        name: '门卫',
        crownedAt: '2024-06-18T10:00:00.000Z',
        supersededAt: '2026-12-20T09:16:00.000Z',
      },
      {
        nameId: 'N_E17_2',
        name: '烤肠税征收员',
        crownedAt: '2026-12-20T09:16:00.000Z',
        supersededAt: null,
      },
    ],
    contributions: [
      {
        contributionId: 'C2',
        entityId: 'E17',
        authorUserId: 'U_BETA',
        authorNickname: '小周',
        media: {
          mediaId: 'med_c2_public',
          thumbUrl: '/api/media/med_c2_public?variant=thumb',
          originalUrl: '/api/media/med_c2_public?variant=original',
        },
        caption: '下雪天钻进了宿管阿姨搭的新纸箱窝',
        takenAt: '2026-12-20T08:40:00.000Z',
        createdAt: '2026-12-20T09:15:00.000Z',
        status: 'ACTIVE',
      },
    ],
    comments: [
      {
        commentId: 'CMT_1',
        entityId: 'E17',
        authorUserId: 'U_ALPHA',
        authorNickname: '阿林',
        body: '毕业两年了，看到它有新窝真好，谢谢你拍下来。',
        createdAt: '2026-12-20T10:02:00.000Z',
      },
    ],
    canEditQqGroup: false,
    viewerPersonal: {
      personalEntity: {
        personalEntityId: 'PA',
        ownerUserId: 'U_ALPHA',
        entityId: 'E17',
        privateName: '门卫',
        collected: true,
        onIsland: true,
        primaryMemoryId: 'M1',
        coverMedia: {
          mediaId: 'med_m1_private',
          thumbUrl: '/api/media/med_m1_private?variant=thumb',
          originalUrl: '/api/media/med_m1_private?variant=original',
        },
        modelHint: 'cat',
        placement: { slotIndex: 0, x: 1.2, z: -0.8, rotationY: 0.4 },
        publicCurrentName: '烤肠税征收员',
        pendingHints: [],
        createdAt: '2024-06-18T10:00:00.000Z',
        updatedAt: '2026-12-20T09:16:00.000Z',
      },
      memories: [
        {
          memoryId: 'M1',
          personalEntityId: 'PA',
          ownerUserId: 'U_ALPHA',
          entityId: 'E17',
          media: {
            mediaId: 'med_m1_private',
            thumbUrl: '/api/media/med_m1_private?variant=thumb',
            originalUrl: '/api/media/med_m1_private?variant=original',
          },
          note: '拍完毕业照路过南门，它蹲在石墩上目送我走',
          takenAt: '2024-06-18T09:30:00.000Z',
          createdAt: '2024-06-18T10:00:00.000Z',
          location: {
            lat: 30.53618,
            lng: 114.36412,
            zoneLabel: '南门石墩',
            source: 'GPS',
          },
          activeContributionId: null,
        },
      ],
    },
  } satisfies EntityDetailResponse,

  /** 3) 乙查看 E17 详情：绝不含甲的 PA / M1 / 私名（会话 = U_BETA） */
  betaEntityDetailBeforeRevoke: {
    entity: {
      entityId: 'E17',
      currentName: '烤肠税征收员',
      summary: '南门红砖台阶旁常驻的橘白猫，左耳有小缺口',
      publicLocation: {
        lat: 30.5362,
        lng: 114.3641,
        zoneLabel: '南门红砖台阶附近',
      },
      coverMedia: {
        mediaId: 'med_c2_public',
        thumbUrl: '/api/media/med_c2_public?variant=thumb',
        originalUrl: '/api/media/med_c2_public?variant=original',
      },
      publicPhotoCount: 1,
      keeperCount: 2,
      qqGroupNumber: '829401736',
      createdAt: '2024-06-18T10:00:00.000Z',
      updatedAt: '2026-12-20T09:16:00.000Z',
    },
    names: [
      {
        nameId: 'N_E17_2',
        entityId: 'E17',
        name: '烤肠税征收员',
        totalLikes: 8,
        popularityScore: 7.92,
        isCurrentTitle: true,
        viewerVoted: true,
        createdAt: '2026-12-18T08:00:00.000Z',
        crownedAt: '2026-12-20T09:16:00.000Z',
      },
      {
        nameId: 'N_E17_1',
        entityId: 'E17',
        name: '门卫',
        totalLikes: 20,
        popularityScore: 1.25,
        isCurrentTitle: false,
        viewerVoted: false,
        createdAt: '2024-06-18T10:00:00.000Z',
        crownedAt: '2024-06-18T10:00:00.000Z',
      },
    ],
    nextVoteAt: '2026-12-27T09:16:00.000Z',
    crownHistory: [
      {
        nameId: 'N_E17_1',
        name: '门卫',
        crownedAt: '2024-06-18T10:00:00.000Z',
        supersededAt: '2026-12-20T09:16:00.000Z',
      },
      {
        nameId: 'N_E17_2',
        name: '烤肠税征收员',
        crownedAt: '2026-12-20T09:16:00.000Z',
        supersededAt: null,
      },
    ],
    contributions: [
      {
        contributionId: 'C2',
        entityId: 'E17',
        authorUserId: 'U_BETA',
        authorNickname: '小周',
        media: {
          mediaId: 'med_c2_public',
          thumbUrl: '/api/media/med_c2_public?variant=thumb',
          originalUrl: '/api/media/med_c2_public?variant=original',
        },
        caption: '下雪天钻进了宿管阿姨搭的新纸箱窝',
        takenAt: '2026-12-20T08:40:00.000Z',
        createdAt: '2026-12-20T09:15:00.000Z',
        status: 'ACTIVE',
      },
    ],
    comments: [],
    canEditQqGroup: false,
    viewerPersonal: {
      personalEntity: {
        personalEntityId: 'PB',
        ownerUserId: 'U_BETA',
        entityId: 'E17',
        privateName: '烤肠税征收员',
        collected: true,
        onIsland: true,
        primaryMemoryId: 'M2',
        coverMedia: {
          mediaId: 'med_m2_private',
          thumbUrl: '/api/media/med_m2_private?variant=thumb',
          originalUrl: '/api/media/med_m2_private?variant=original',
        },
        modelHint: 'cat',
        placement: { slotIndex: 0, x: -0.6, z: 1.1, rotationY: 1.2 },
        publicCurrentName: '烤肠税征收员',
        pendingHints: [],
        createdAt: '2026-12-20T09:10:00.000Z',
        updatedAt: '2026-12-20T09:15:00.000Z',
      },
      memories: [
        {
          memoryId: 'M2',
          personalEntityId: 'PB',
          ownerUserId: 'U_BETA',
          entityId: 'E17',
          media: {
            mediaId: 'med_m2_private',
            thumbUrl: '/api/media/med_m2_private?variant=thumb',
            originalUrl: '/api/media/med_m2_private?variant=original',
          },
          note: '雪天纸箱窝',
          takenAt: '2026-12-20T08:40:00.000Z',
          createdAt: '2026-12-20T09:10:00.000Z',
          location: {
            lat: 30.53621,
            lng: 114.36409,
            zoneLabel: '南门红砖台阶',
            source: 'GPS',
          },
          activeContributionId: 'C2',
        },
      ],
    },
  } satisfies EntityDetailResponse,

  /** 4) 乙撤回 C2（DELETE /api/contributions/C2） */
  revokeResponse: {
    contributionId: 'C2',
    status: 'REVOKED',
    memoryPreserved: true,
  } satisfies RevokeContributionResponse,

  /** 5) 撤回后，甲拿旧链接 GET /api/media/med_c2_public 返回 404 */
  revokedMediaError: {
    code: 'NOT_FOUND',
    message: '该公开照片已被作者撤回或不存在',
  } satisfies ApiError,
};

/** 撤回最后一张公开照，甲仍能看历史名与自己的 M1。 */
const beforeRevoke = SHARED_ENTITY_FIXTURE.alphaEntityDetailBeforeRevoke;
export const ALPHA_AFTER_REVOKE = {
  ...beforeRevoke,
  entity: {
    ...beforeRevoke.entity,
    publicPhotoCount: 0,
    coverMedia: null,
    updatedAt: '2026-12-20T10:10:00.000Z',
  },
  contributions: [],
} satisfies EntityDetailResponse;

/** 已有同名时复用候选。 */
export const EXISTING_NAME_REQUEST = {
  newName: '门卫',
} satisfies VoteEntityNameRequest;

// Explicit offline preview. These stores are browser-local, never used after network errors.
import { SHARED_ENTITY_FIXTURE as shared } from '@/contracts/examples/shared-entity';
import { SIMILAR_CATS_FIXTURE as cats } from '@/contracts/examples/similar-cats';
import type {
  PersonalEntity,
  Memory,
  EntityDetailResponse,
  MapMarker,
  MediaUrls,
  SaveToIslandResponse,
  SaveToIslandRequest,
  Contribution,
  EntityComment,
} from '@/contracts/types';
import { newId, type IslandApi } from './api';
const now = () => new Date().toISOString();
function media(src: string): MediaUrls {
  return { mediaId: newId(), thumbUrl: src, originalUrl: src };
}
const image = (name: string) => media('/demo/' + name + '.webp');
const demo = shared.alphaEntityDetailBeforeRevoke;
type State = {
  items: PersonalEntity[];
  memories: Memory[];
  docs: Record<string, EntityDetailResponse>;
  saved: Record<string, string>;
};
function seed(empty: boolean): State {
  const detail: EntityDetailResponse = structuredClone(demo);
  const first: PersonalEntity = structuredClone(shared.alphaIslandCollections.items[0]);
  const original: Memory = structuredClone(demo.viewerPersonal.memories[0]);
  original.media = first.coverMedia = image('gate');
  detail.entity.coverMedia = detail.contributions[0].media = image('snow');
  detail.viewerPersonal = { personalEntity: first, memories: [original] };
  const items = [first],
    memories = [original];
  const docs: State['docs'] = { E17: detail };
  for (const [i, [modelHint, name, photo, note]] of (
    [
      ['tree', '秋天的信', 'autumn', '风一吹，大家就一起抬头。'],
      ['cafe', '转角咖啡', 'cafe', '那天打烊了，老板还借了我一把伞。'],
      ['dog', '前锋', 'puppy', '球一到它脚下，谁也别想抢走。'],
      ['building', '湖边钟楼', 'tower', '毕业合照就在这里拍的。'],
      ['cat', '图书馆监考官', 'library', '四只爪子都有白袜。'],
    ] as const
  ).entries()) {
    const id = i === 4 ? 'E18' : 'S' + i,
      m = image(photo);
    const loc = {
      lat: 30.54418 + (0.00181 - i * 0.00055),
      lng: 114.36246 + (i - 2) * 0.00115,
      zoneLabel: ['银杏大道', '转角小店', '南边草坪', '钟楼前', '图书馆北草坪'][i],
    };
    const takenAt = '2025-0' + (i + 1) + '-20T10:00:00Z';
    const entity = {
      ...demo.entity,
      entityId: id,
      currentName: name,
      coverMedia: m,
      summary: note,
      publicLocation: loc,
      qqGroupNumber: null,
      publicPhotoCount: 1,
    };
    docs[id] = {
      entity,
      names: [],
      crownHistory: [],
      comments: [],
      contributions: [
        {
          ...detail.contributions[0],
          contributionId: 'demo-' + id,
          entityId: id,
          media: m,
          caption: note,
          takenAt,
        },
      ],
      canEditQqGroup: false,
      viewerPersonal: null,
    };
    if (i === 4) continue;
    const pe = {
      ...first,
      personalEntityId: 'P' + id,
      entityId: id,
      privateName: name,
      primaryMemoryId: 'M' + id,
      modelHint,
      coverMedia: m,
      publicCurrentName: name,
      pendingHints: [],
      createdAt: takenAt,
      placement: { ...first.placement, slotIndex: i + 1 },
    };
    items.push(pe);
    memories.push({
      ...original,
      personalEntityId: pe.personalEntityId,
      memoryId: pe.primaryMemoryId,
      media: m,
      note,
      entityId: id,
      takenAt,
      location: { ...loc, source: 'MANUAL_ZONE' },
    });
  }
  if (empty) {
    first.pendingHints = [];
    docs.E17.contributions = [];
    docs.E17.entity.publicPhotoCount = 0;
  }
  return { items: empty ? [] : items, memories: empty ? [] : memories, docs, saved: {} };
}
function mutate<T>(fn: (s: State) => T, write = false): Promise<T> {
  const key = localStorage.getItem('snap:empty') === '1' ? 'personal' : 'sample';
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('snapisle-preview-memory', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('islands');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result,
        tx = db.transaction('islands', 'readwrite'),
        store = tx.objectStore('islands'),
        read = store.get(key);
      let result: T;
      read.onsuccess = () => {
        try {
          const state: State = read.result ?? seed(key === 'personal');
          result = fn(state);
          if (write || !read.result) store.put(state, key);
        } catch (e) {
          reject(e);
          tx.abort();
        }
      };
      tx.oncomplete = () => {
        db.close();
        resolve(result);
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error || new Error('本机存储不可用'));
      };
    };
  });
}
function save(s: State, input: SaveToIslandRequest): SaveToIslandResponse {
  const previous = s.memories.find((m) => m.memoryId === s.saved[input.idempotencyKey]);
  const existing = s.items.find((p) =>
    previous
      ? p.personalEntityId === previous.personalEntityId
      : input.entityId && p.entityId === input.entityId,
  );
  if (previous && existing)
    return { memory: previous, personalEntity: existing, reusedPersonalEntity: true };
  const id = newId(),
    coverMedia = media(input.originalImageDataUrl),
    date = now();
  const publicCurrentName = input.entityId ? (s.docs[input.entityId]?.entity.currentName ?? null) : null;
  const pe: PersonalEntity = existing ?? {
    collected: input.intent === 'BRING_HOME',
    onIsland: input.intent === 'BRING_HOME',
    personalEntityId: newId(),
    ownerUserId: 'U_ALPHA',
    entityId: input.entityId,
    privateName: input.privateName || publicCurrentName || '这次相遇',
    primaryMemoryId: id,
    coverMedia,
    modelHint: input.modelHint ?? 'object',
    placement: { slotIndex: s.items.length, x: 0, z: 0, rotationY: 0 },
    publicCurrentName,
    pendingHints: [],
    createdAt: date,
    updatedAt: date,
  };
  if (!existing) s.items.unshift(pe);
  pe.updatedAt = date;
  if (input.intent === 'BRING_HOME') pe.collected = pe.onIsland = true;
  const memory: Memory = {
    memoryId: id,
    personalEntityId: pe.personalEntityId,
    ownerUserId: pe.ownerUserId,
    entityId: pe.entityId,
    media: coverMedia,
    note: input.note || '',
    takenAt: input.takenAt || date,
    createdAt: date,
    location: input.location ?? null,
    activeContributionId: null,
  };
  s.memories.unshift(memory);
  s.saved[input.idempotencyKey] = id;
  return { memory, personalEntity: pe, reusedPersonalEntity: !!existing };
}
function publicEntity(
  s: State,
  input: import('@/contracts/types').CreatePublicEntityRequest,
): import('@/contracts/types').CreatePublicEntityResponse {
  const id = 'E' + newId().replaceAll('-', '').slice(0, 8),
    date = now(),
    photo = media(input.originalImageDataUrl);
  const entity = {
    ...demo.entity,
    entityId: id,
    currentName: input.initialPublicName,
    summary: input.summary,
    publicLocation: input.location,
    coverMedia: photo,
    publicPhotoCount: 1,
    keeperCount: 1,
    qqGroupNumber: null,
    createdAt: date,
    updatedAt: date,
  };
  const personalEntityId = 'P' + id,
    memoryId = 'M' + id,
    contributionId = 'C' + id;
  const personalEntity: PersonalEntity = {
    personalEntityId,
    ownerUserId: 'U_ALPHA',
    entityId: id,
    collected: true,
    onIsland: true,
    privateName: input.privateName || input.initialPublicName,
    primaryMemoryId: memoryId,
    coverMedia: photo,
    modelHint: input.modelHint || 'object',
    placement: { slotIndex: s.items.length, x: 0, z: 0, rotationY: 0 },
    publicCurrentName: input.initialPublicName,
    pendingHints: [],
    createdAt: date,
    updatedAt: date,
  };
  const memory: Memory = {
    memoryId,
    personalEntityId,
    ownerUserId: 'U_ALPHA',
    entityId: id,
    media: photo,
    note: '',
    takenAt: input.takenAt || date,
    createdAt: date,
    location: input.location,
    activeContributionId: contributionId,
  };
  const contribution: Contribution = {
    contributionId,
    entityId: id,
    authorUserId: 'U_ALPHA',
    authorNickname: '我',
    media: photo,
    caption: '',
    takenAt: memory.takenAt,
    createdAt: date,
    status: 'ACTIVE',
  };
  s.items.unshift(personalEntity);
  s.memories.unshift(memory);
  s.docs[id] = {
    entity,
    names: [],
    crownHistory: [],
    comments: [],
    contributions: [contribution],
    canEditQqGroup: false,
    viewerPersonal: null,
  };
  s.saved[input.idempotencyKey] = memoryId;
  return { entity, personalEntity, memory, contribution };
}
function publish(s: State, id: string, memoryId: string, caption = '') {
  const m = s.memories.find((m) => m.memoryId === memoryId && m.entityId === id);
  if (!m || m.activeContributionId) throw new Error('无法再次分享这张照片');
  const contribution: Contribution = {
    entityId: id,
    authorNickname: '我',
    authorUserId: m.ownerUserId,
    contributionId: newId(),
    media: media(m.media.originalUrl),
    caption,
    takenAt: m.takenAt,
    createdAt: now(),
    status: 'ACTIVE',
  };
  m.activeContributionId = contribution.contributionId;
  const d = s.docs[id];
  d.contributions.unshift(contribution);
  d.entity.publicPhotoCount = d.contributions.length;
  return { contribution };
}
export const local: IslandApi = {
  identifyStatus: async () => ({ available: false }),
  island: () => mutate((s) => ({ items: s.items.filter(p => p.collected), guestVisitor: null })),
  memories: () => mutate((s) => ({
    items: s.memories.map(memory => {
      const personalEntity = s.items.find(p => p.personalEntityId === memory.personalEntityId);
      if (!personalEntity) throw new Error('找不到相遇对应的条目');
      return { memory, personalEntity };
    }),
  })),
  updateCollection: (id, body) => mutate((s) => {
    const p = s.items.find(p => p.personalEntityId === id);
    if (!p) throw new Error('找不到这次相遇');
    if (body.collected === false && body.onIsland) throw new Error('放上岛的物件需要保留收藏');
    if (body.privateName !== undefined) {
      const name = body.privateName.trim();
      if (!name) throw new Error('请写下爱称');
      p.privateName = name;
    }
    if (body.collected !== undefined) p.collected = body.collected;
    if (body.onIsland !== undefined) p.onIsland = body.onIsland;
    if (body.onIsland) p.collected = true;
    if (!p.collected) p.onIsland = false;
    p.updatedAt = now();
    return { personalEntity: p };
  }, true),
  identify: async () => ({
    ...cats.ambiguousIdentifyResult,
    candidates: cats.ambiguousIdentifyResult.candidates.map((c, i) => ({
      ...c,
      coverMedia: image(i ? 'library' : 'gate'),
    })),
  }),
  save: (body) => mutate((s) => save(s, body), true),
  create: (body) => mutate((s) => publicEntity(s, body), true),
  memory: (id) =>
    mutate((s) => {
      const memory = s.memories.find((m) => m.memoryId === id);
      if (!memory) throw new Error('没有找到原片');
      return {
        memory,
        personalEntity: s.items.find((p) => p.personalEntityId === memory.personalEntityId)!,
      };
    }),
  detail: (id) =>
    mutate((s) => {
      const d = s.docs[id];
      if (!d) throw new Error('没有找到档案');
      const p = s.items.find((p) => p.entityId === id);
      return {
        ...d,
        viewerPersonal: p
          ? {
              personalEntity: p,
              memories: s.memories.filter((m) => m.personalEntityId === p.personalEntityId),
            }
          : null,
      };
    }),
  comment: (id, body) =>
    mutate((s) => {
      const d = s.docs[id];
      if (!d) throw new Error('没有找到档案');
      const comment: EntityComment = {
        commentId: newId(),
        entityId: id,
        authorUserId: 'U_ALPHA',
        authorNickname: '我',
        body: body.trim(),
        createdAt: now(),
      };
      d.comments.push(comment);
      return { comment };
    }, true),
  publish: (id, body) => mutate((s) => publish(s, id, body.memoryId, body.caption), true),
  revoke: (id) =>
    mutate((s) => {
      const m = s.memories.find((m) => m.activeContributionId === id);
      if (!m?.entityId) throw new Error('无法撤回');
      const d = s.docs[m.entityId];
      d.contributions = d.contributions.filter((c) => c.contributionId !== id);
      d.entity.publicPhotoCount = d.contributions.length;
      m.activeContributionId = null;
      return { contributionId: id, status: 'REVOKED' as const, memoryPreserved: true as const };
    }, true),
  vote: (id, body) =>
    mutate((s) => {
      const d = s.docs[id];
      if (body.newName && !d.names.some((n) => n.name === body.newName))
        d.names.push({
          nameId: newId(),
          entityId: id,
          name: body.newName,
          totalLikes: 0,
          popularityScore: 0,
          isCurrentTitle: false,
          viewerVoted: false,
          createdAt: now(),
          crownedAt: null,
        });
      for (const n of d.names) {
        const on = body.newName ? n.name === body.newName : n.nameId === body.nameId;
        if (on !== n.viewerVoted) {
          n.popularityScore = Math.max(0, n.popularityScore + (on ? 1 : -1));
          if (on) n.totalLikes++;
          n.viewerVoted = on;
        }
      }
      const selected = body.newName
        ? d.names.find((n) => n.name === body.newName)
        : d.names.find((n) => n.nameId === body.nameId);
      if (selected) {
        for (const n of d.names) n.isCurrentTitle = n.nameId === selected.nameId;
        d.entity.currentName = selected.name;
        if (!d.crownHistory.some((h) => h.nameId === selected.nameId))
          d.crownHistory.push({
            nameId: selected.nameId,
            name: selected.name,
            crownedAt: now(),
            supersededAt: null,
          });
      }
      return {
        entityId: id,
        currentName: d.entity.currentName,
        names: d.names,
        crownHistory: d.crownHistory,
      };
    }, true),
  map: (mode) =>
    mutate((s) => {
      const markers: MapMarker[] = [];
      if (mode === 'PERSONAL') {
        for (const p of s.items) {
          const loc = s.memories.find((m) => m.memoryId === p.primaryMemoryId)?.location;
          if (loc)
            markers.push({
              ...loc,
              markerId: p.personalEntityId,
              personalEntityId: p.personalEntityId,
              entityId: p.entityId,
              photoMedia: p.coverMedia,
              title: p.privateName,
              isOverlapShared: false,
            });
        }
      } else
        for (const { entity: e } of Object.values(s.docs)) {
          if (!e.coverMedia) continue;
          if (
            mode === 'OVERLAP' &&
            !(e.entityId === 'E17' && s.items.some((p) => p.collected && p.entityId === e.entityId))
          )
            continue;
          markers.push({
            ...e.publicLocation,
            markerId: e.entityId,
            entityId: e.entityId,
            personalEntityId: null,
            title: e.currentName,
            photoMedia: e.coverMedia,
            isOverlapShared: mode === 'OVERLAP',
          });
        }
      return { mode, markers };
    }),
};

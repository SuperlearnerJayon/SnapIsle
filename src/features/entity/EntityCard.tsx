'use client';
import { useCallback, useEffect, useState } from 'react';
import { ArrowUpRight, LockKeyhole, MapPin, Maximize2 } from 'lucide-react';
import Link from 'next/link';
import type { PersonalEntity, UpdateCollectionRequest } from '@/contracts/types';
import { usePathname } from 'next/navigation';

import './story.css';
import Squeeze, { ToyButton } from './Squeeze';
import { preview, api, server, message } from '@/client/api';
import { useResource } from '@/client/useResource';
import { dateText, Photo, Sheet, Loading } from '@/ui/common';

import { PrivateSticker } from './ArchiveTools';
import { ModelControl, CollectionTools } from './PersonalTools';
import { LinkMemory } from './LinkMemory';
import './personal.css';
export function EntityCard({
  item: initial,
  close,
  memoryId,
  fromBook = false,
}: {
  item: PersonalEntity;
  close: (changed: boolean, removed?: boolean) => void;
  memoryId?: string;
  fromBook?: boolean;
}) {
  const [zoom, setZoom] = useState(false),
    [toy, squeeze] = useState(false),
    [updated, setUpdated] = useState<PersonalEntity>(),
    [busy, wait] = useState(false),
    [failure, warn] = useState(''),
    [notice, notify] = useState('');
  const pathname = usePathname();
  const id = memoryId || initial.primaryMemoryId;
  const { data, error, reload } = useResource(
    useCallback(async () => {
      const res = await (await api()).memory(id);
      if (res.memory.personalEntityId !== initial.personalEntityId || res.memory.memoryId !== id)
        throw new Error('没有找到对应的照片');
      return res;
    }, [id, initial.personalEntityId]),
  );
  const item = updated ?? data?.personalEntity ?? initial;
  async function patch(body: UpdateCollectionRequest) {
    if (busy) return false;
    wait(true);
    warn('');
    notify('');
    try {
      const { personalEntity } = await (await api()).updateCollection(item.personalEntityId, body);
      setUpdated(personalEntity);
      if (body.privateName) notify('私名已保存。');
      else if (body.collected !== undefined)
        notify(body.collected ? '已加入收藏。' : '已取消收藏，相遇和公开副本都保留。');
      else notify(body.onIsland ? '已放上岛。' : '已从岛上收起，原来的位置会保留。');
      return true;
    } catch (e) {
      warn(message(e));
      return false;
    } finally {
      wait(false);
    }
  }
  async function link(entityId: string, key: string) {
    wait(true);
    warn('');
    notify('');
    try {
      const result = await server.link(item.personalEntityId, entityId, key);
      setUpdated(result.personalEntity);
      notify('已关联，照片仍然只对你可见。');
    } finally {
      wait(false);
    }
  }
  // 关闭时等到写入完成再刷新，避免旧的列表响应覆盖刚提交的操作。
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    if (closing && !busy) {
      setClosing(false);
      close(!!updated, updated?.onIsland === false);
    }
  }, [closing, busy, close, updated]);
  const memory = data?.memory;
  return (
    <Sheet
      title={item.privateName}
      close={() => (busy ? setClosing(true) : close(!!updated, updated?.onIsland === false))}
    >
      {memory ? (
        <>
          <div className="privateFrame">
            {toy ? (
              <Squeeze memoryId={id} />
            ) : (
              <button
                className={'cover ' + (zoom ? 'zoom' : '')}
                aria-label="查看完整原片"
                onClick={() => setZoom(!zoom)}
              >
                <Photo src={memory.media.originalUrl} alt={item.privateName} />
                <Maximize2 size={18} />
              </button>
            )}
            {!preview && !toy && <ToyButton onClick={() => squeeze(true)} />}
          </div>
          <div className="cardText">
            {toy && (
              <button className="toyToggle" onClick={() => squeeze(false)}>
                看原片
              </button>
            )}
            <div className="meta">
              <LockKeyhole size={13} /> 我的原片 <span>·</span> {dateText(memory.takenAt)}
            </div>
            {memory.location && (
              <div className="meta">
                <MapPin size={14} />
                {memory.location.zoneLabel}
              </div>
            )}
            {memory.note && <p>{memory.note}</p>}
            <CollectionTools item={item} patch={patch} busy={busy} islandMemory={fromBook ? id : undefined} />
            {failure && <p role="alert">{failure}</p>}
            {notice && (
              <p className="personalNotice" role="status">
                {notice}
              </p>
            )}
            {item.entityId ? (
              <>
                <small>大家叫它「{item.publicCurrentName}」</small>
                <Link
                  className="primary"
                  href={
                    '/e/' +
                    encodeURIComponent(item.entityId) +
                    (pathname === '/archive' ? '?from=archive' : '')
                  }
                >
                  看看它的后来 <ArrowUpRight size={18} />
                </Link>
                {!preview && <ModelControl id={item.entityId} />}
                {!preview && (
                  <PrivateSticker
                    entity={{
                      entityId: item.entityId,
                      currentName: item.publicCurrentName || item.privateName,
                    }}
                  />
                )}
              </>
            ) : preview ? (
              <small>仅自己可见 · 还没关联公共档案</small>
            ) : (
              <LinkMemory memory={memory} link={link} busy={busy} />
            )}
          </div>
        </>
      ) : (
        <Loading error={error} retry={reload} />
      )}
    </Sheet>
  );
}

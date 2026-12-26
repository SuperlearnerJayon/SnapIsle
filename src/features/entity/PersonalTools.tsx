'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Bookmark, Boxes, Pencil, TreePalm } from 'lucide-react';
import type { PersonalEntity, UpdateCollectionRequest, EntityModelStatus } from '@/contracts/types';
import { server, message } from '@/client/api';

export function ModelControl({ id }: { id: string }) {
  const [status, set] = useState<EntityModelStatus>(),
    [error, warn] = useState(''),
    [pending, wait] = useState(false);
  const [workerOnline, online] = useState(true);
  const [modelError, modelFailed] = useState('');
  const [readError, readFailed] = useState('');
  useEffect(() => {
    let live = true,
      timer: ReturnType<typeof setTimeout>;
    async function read() {
      try {
        const result = await server.model(id);
        if (!live) return;
        set(result.status);
        online(result.workerAvailable !== false);
        modelFailed(result.errorCode ?? '');
        readFailed('');
        window.dispatchEvent(new CustomEvent('isle-model', { detail: result }));
        if (result.status === 'GENERATING' || result.status === 'PENDING') timer = setTimeout(read, 4000);
      } catch (e) {
        if (live) { readFailed(message(e)); timer = setTimeout(read, 8000); }
      }
    }
    if (!pending) read();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [id, pending]);
  async function start() {
    wait(true);
    warn('');
    try {
      const result = await server.model(id, true);
      set(result.status);
      online(result.workerAvailable !== false);
      modelFailed(result.errorCode ?? '');
      window.dispatchEvent(new CustomEvent('isle-model', { detail: result }));
    } catch (e) {
      warn(message(e));
    } finally {
      wait(false);
    }
  }
  return (
    <div className="modelInfo">
      {status === 'READY' ? (
        <small>
          <Boxes size={16} /> 专属 3D 外观已就绪
        </small>
      ) : status === 'GENERATING' || status === 'PENDING' ? (
        <small role="status">{workerOnline
          ? `专属外观${status === 'PENDING' ? '排队中' : '生成中'}，可以先回岛上玩。`
          : '任务已记录，但后台建模服务未在线。请等待服务恢复；当前照片外观可正常使用。'}</small>
      ) : (
        status && (
          <>
            <button className="basic" onClick={start} disabled={pending}>
              <Boxes size={17} />
              {status === 'FAILED' ? '重试生成' : '生成专属 3D 外观'}
            </button>
            <small>仅使用公开照片，需后台建模服务在线。等待时保留当前造型。</small>
            {status === 'FAILED' && <small role="status">{modelError === 'MODEL_TIMEOUT' ? '生成超时，可以重试。'
              : modelError === 'MODEL_PARSE_FAILED' ? '生成结果无法使用，可以重试。'
              : modelError === 'MODEL_SOURCE_FAILED' ? '公开照片暂不可用，请确认档案照片。'
              : '建模服务请求失败，服务恢复后可重试。'}</small>}
          </>
        )
      )}
      {(error || readError) && <small role="alert">{error || readError}</small>}
    </div>
  );
}

export function CollectionTools({ item, patch, busy, islandMemory }: {
  item: PersonalEntity;
  patch: (body: UpdateCollectionRequest) => Promise<boolean>;
  busy: boolean;
  islandMemory?: string;
}) {
  const [draft, rename] = useState<string>();
  const name = draft ?? item.privateName;
  async function saveName(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (name.trim() && await patch({ privateName: name.trim() })) rename(undefined);
  }
  function collect() {
    if (item.collected && !window.confirm('取消收藏？岛上的摆件会一起收起，历次相遇和已分享的照片都会保留。')) return;
    void patch({ collected: !item.collected });
  }
  return (
    <div className="personalActions">
      <h2>{item.privateName}</h2>
      <form onSubmit={saveName}>
        <label>
          <Pencil size={14} />我的爱称 · 仅自己可见
          <input
            aria-label="我的爱称"
            value={name}
            onChange={(e) => rename(e.target.value)}
            disabled={busy}
          />
        </label>
        <button className="textBtn" disabled={busy || !name.trim() || name.trim() === item.privateName}>
          保存私名
        </button>
      </form>
      <div className="line">
        <button className="basic" disabled={busy} onClick={collect}>
          <Bookmark size={16} fill={item.collected ? 'currentColor' : 'none'} />
          {item.collected ? '取消收藏' : '加入收藏'}
        </button>
        <button className="basic" disabled={busy} onClick={() => patch({ onIsland: !item.onIsland })}>
          <TreePalm size={17} />{item.onIsland ? '收起' : '放上岛'}
        </button>
      </div>
      {item.onIsland && islandMemory ? (
        <Link className="textBtn" href={'/?' + new URLSearchParams({ open: item.personalEntityId, memory: islandMemory })}>
          去岛上看 <ArrowUpRight size={15} />
        </Link>
      ) : (
        <small>{item.onIsland ? '收起后仍在收藏里，随时可以再放回原位。' : item.collected ? '已收藏，随时可以放上岛。' : '放上岛会同时收藏。相遇记录始终保留。'}</small>
      )}
    </div>
  );
}

'use client';
import { useState, useEffect } from 'react';
import { Boxes } from 'lucide-react';
import type { PersonalEntity, MapMarker, EntityModelStatus } from '@/contracts/types';
import { server, api, message } from '@/client/api';
import { Photo } from '@/ui/common';

export function ModelControl({ id }: { id: string }) {
  const [status, set] = useState<EntityModelStatus>(),
    [error, warn] = useState(''),
    [pending, wait] = useState(false);
  useEffect(() => {
    let live = true,
      timer: ReturnType<typeof setTimeout>;
    async function read() {
      try {
        const result = await server.model(id);
        if (!live) return;
        set(result.status);
        window.dispatchEvent(new CustomEvent('isle-model', { detail: result }));
        if (result.status === 'GENERATING' || result.status === 'PENDING') timer = setTimeout(read, 4000);
      } catch (e) {
        if (live) warn(message(e));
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
        <small>专属外观{status === 'PENDING' ? '排队中' : '生成中'}，可以先回岛上玩。</small>
      ) : (
        status && (
          <>
            <button className="basic" onClick={start} disabled={pending}>
              <Boxes size={17} />
              {status === 'FAILED' ? '重试生成' : '生成专属 3D 外观'}
            </button>
            <small>仅使用公开照片，需后台建模服务在线。等待时保留当前造型。</small>
          </>
        )
      )}
      {error && <small role="alert">{error}</small>}
    </div>
  );
}

export function LinkMemory({ item }: { item: PersonalEntity }) {
  const [rows, set] = useState<MapMarker[]>(),
    [chosen, pick] = useState<string>(),
    [err, warn] = useState(''),
    [busy, wait] = useState(false),
    [conflict, existing] = useState('');
  async function run() {
    wait(true);
    warn('');
    existing('');
    try {
      if (!chosen) {
        set((await (await api()).map('PUBLIC')).markers);
        return;
      }
      await server.link(item.personalEntityId, chosen);
      location.assign('/?open=' + encodeURIComponent(item.personalEntityId));
    } catch (e) {
      warn(message(e));
      const id = (e as { details?: { existingPersonalEntityId?: string } }).details?.existingPersonalEntityId;
      if (id) existing(id);
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <small>只在我的岛上 · 关联后仍保留私名和原片，不自动公开。</small>
      {rows && (
        <div className="results picker">
          {rows.length === 0 ? (
            <small>还没有可关联的档案</small>
          ) : (
            rows.map((m) => (
              <button
                key={m.markerId}
                disabled={busy}
                aria-pressed={chosen === m.entityId}
                onClick={() => {
                  pick(m.entityId!);
                  existing('');
                  warn('');
                }}
              >
                <Photo src={m.photoMedia.thumbUrl} />
                <span>
                  {m.title}
                  <small>{m.zoneLabel}</small>
                </span>
              </button>
            ))
          )}
        </div>
      )}
      <button className="basic" onClick={run} disabled={busy || (!!rows && !chosen)}>
        {rows ? '确认关联，不公开照片' : '关联已有档案'}
      </button>
      {err && <p role="alert">{err}</p>}
      {conflict && (
        <a className="textBtn" href={'/?open=' + encodeURIComponent(conflict)}>
          查看已有收藏
        </a>
      )}
    </>
  );
}

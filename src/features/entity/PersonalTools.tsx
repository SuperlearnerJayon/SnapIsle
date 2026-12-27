'use client';
import { useState, useEffect, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Bookmark, Boxes, Camera, Pencil, TreePalm } from 'lucide-react';
import type { Entity, PersonalEntity, UpdateCollectionRequest } from '@/contracts/types';
import { api, server, message } from '@/client/api';
import { Sheet } from '@/ui/common';
import { Turntable } from '../harbor/Turntable';
import '../harbor/social.css';

type Props = ({ entity: Entity; item?: PersonalEntity } | { entity?: never; item: PersonalEntity }) & {
  reload: () => void;
  update?: (item: PersonalEntity) => void;
  uncollect?: () => void;
};

/** 把模型放到当前岛；保存过的位置在收起、重新放回时仍然有效。 */
async function place(item: PersonalEntity) {
  const id = item.personalEntityId;
  const active = localStorage.getItem('snap:active');
  const world = await server.world();
  const island = world.islands.find(i => i.id === active)?.id ?? 'home';
  const last = world.places.find(p => p.id === id);
  if ((last?.island ?? 'home') !== island) {
    const places = world.places.filter(p => p.id !== id);
    await server.saveWorld({ ...world, places: [...places, { id, island }] });
  }
  await (await api()).updateCollection(id, { onIsland: true });
  const query = new URLSearchParams({ open: id });
  if (location.pathname === '/archive') query.set('source', 'album');
  return '/?' + query;
}

export function ModelControl({ entity, item, reload, update, uncollect }: Props) {
  const router = useRouter();
  const [open, show] = useState(false);
  const [error, warn] = useState('');
  const [busy, wait] = useState(false);
  const source = entity ? entity.coverMedia : item.coverMedia;
  const id = entity ? entity.entityId : item.personalEntityId;
  const model = entity ? server.model : server.privateModel;
  const status = entity?.modelStatus ?? item?.modelStatus ?? 'IDLE';
  const pending = status === 'GENERATING' || status === 'PENDING';
  const ready = status === 'READY';
  const title = entity ? entity.currentName : item.privateName;
  useEffect(() => {
    if (!pending) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function check() {
      try {
        const result = await model(id, false, controller.signal);
        if (controller.signal.aborted) return;
        warn('');
        if (result.status !== status) reload();
        if (result.status !== 'PENDING' && result.status !== 'GENERATING') return;
      } catch (e) {
        if (controller.signal.aborted) return;
        warn(message(e));
      }
      timer = setTimeout(check, 2300);
    }
    timer = setTimeout(check, 1250);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [id, status, pending, reload, model]);
  async function act(action: 'bring' | 'generate') {
    if (busy) return;
    wait(true);
    warn('');
    try {
      if (action === 'bring' && item?.onIsland) {
        const result = await (await api()).updateCollection(item.personalEntityId, { onIsland: false });
        update?.(result.personalEntity);
      } else {
        const owned = item ?? (await server.keep(id)).personalEntity;
        if (action === 'bring' && owned.modelStatus === 'READY') {
          router.push(await place(owned));
          return;
        }
        if (!owned.collected) await (await api()).updateCollection(owned.personalEntityId, { collected: true });
        if (action === 'generate') await model(id, true);
        if (action === 'generate') show(true);
      }
      reload();
    } catch (e) {
      warn(message(e));
    } finally { wait(false); }
  }
  const bring = item?.onIsland ? '从岛上收起' : ready && item?.collected ? '放上岛'
    : !ready && !entity ? '加入收藏' : '带回我的岛';
  const hint = status === 'PENDING' ? '已排队，等待建模服务接单。服务启动后会自动继续。'
    : status === 'GENERATING' ? '正在做造型，关掉这个窗口也会继续。'
    : status === 'FAILED' ? '这次没做出来，可以再试一次。'
    : !source ? '还没有公开照片。' : entity ? '用档案的公开照片做一个立体摆件。' : '只把缩略图交给 AI，造型和原片都只属于你。';
  return <>
    <div className="storyActions">
      {(ready || !item?.collected) ? (
        <button disabled={busy || !source} onClick={() => act('bring')}><TreePalm />{bring}</button>
      ) : uncollect ? (
        <button aria-label="取消收藏" aria-pressed="true" disabled={busy} onClick={uncollect}><Bookmark fill="currentColor" />已收藏</button>
      ) : (
        <span role="status"><Bookmark fill="currentColor" />已收藏</span>
      )}
      <button onClick={() => show(true)}><Boxes />{status === 'PENDING' ? '等待建模' : pending ? '制作中…' : '3D 造型'}</button>
      {entity ? <Link href={'/capture?entity=' + encodeURIComponent(id)}><Camera />我也拍到了</Link>
        : item.primaryMemoryId && <Link href={'/capture?private=' + encodeURIComponent(item.primaryMemoryId)}><Camera />再拍一张</Link>}
    </div>
    {!open && error && <p role="alert">{error}</p>}
    {open && <Sheet title="3D 造型" close={() => show(false)}>
      <div className="cardText modelStep" aria-live="polite">
        <h2>{title}</h2>
        {ready && source ? <Turntable item={{ entityId: entity?.entityId ?? null, id, cover: source.thumbUrl }} />
          : source && <div className="littlePier" data-busy={pending}>
            <img alt="造型参考" src={source.thumbUrl} />
          </div>}
        {!ready && <p>{hint}</p>}
        {ready ? (!item?.onIsland && <button className="primary" disabled={busy} onClick={() => act('bring')}>放上岛</button>)
          : source && !pending && <>
            {!item?.collected && <small>生成时一起加入收藏。</small>}
            <button className="primary" disabled={busy} onClick={() => act('generate')}>
              <Boxes size={18} />{status === 'FAILED' ? '重新生成 3D 模型' : '生成 3D 模型'}
            </button>
          </>}
        {entity && <Link className="textBtn" href={'/studio?entity=' + encodeURIComponent(id)}>去橱窗挑造型</Link>}
        {error && <p role="alert">{error}</p>}
      </div>
    </Sheet>}
  </>;
}
export function CollectionTools({ item, patch, busy, suggest }: {
  suggest?: (choose: (name: string) => void) => ReactNode;
  item: PersonalEntity;
  patch: (body: UpdateCollectionRequest) => Promise<boolean>;
  busy: boolean;
}) {
  const [draft, rename] = useState<string>();
  const editing = draft !== undefined;
  const name = draft ?? item.privateName;
  async function saveName(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (name.trim() && await patch({ privateName: name.trim() })) rename(undefined);
  }
  function collect() {
    if (item.collected && !window.confirm('取消收藏？岛上的摆件会一起收起，拍摄记录会保留。')) return;
    void patch({ collected: !item.collected });
  }
  return (
    <div className="personalActions">
      <div className="line"><h2>{item.privateName}</h2>
        <button className="textBtn" onClick={() => rename(editing ? undefined : item.privateName)} aria-expanded={editing}>
          <Pencil size={14} />{editing ? '取消' : '改爱称'}
        </button>
      </div>
      {editing && <form onSubmit={saveName}>
        <label>
          <Pencil size={14} />我的爱称 · 仅自己可见
          <input
            autoFocus aria-label="我的爱称"
            value={name}
            onChange={(e) => rename(e.target.value)}
            disabled={busy}
          />
        </label>
        <button className="textBtn" disabled={busy || !name.trim() || name.trim() === item.privateName}>
          保存私名
        </button>
      </form>}
      {editing && suggest?.(rename)}
      {item.collected && (item.entityId || item.modelStatus === 'READY') && <div className="line">
        <button className="basic" disabled={busy} onClick={collect}>
          <Bookmark size={16} fill={item.collected ? 'currentColor' : 'none'} />
          取消收藏
        </button>
      </div>}
    </div>
  );
}

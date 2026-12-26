'use client';
import Link from 'next/link';
import { useState, useEffect, useRef, useCallback } from 'react';
import { Compass, Moon, Sun, TreePalm, ChevronRight, Minus, Plus, ArrowDown, Heart } from 'lucide-react';
import { api, preview } from '@/client/api';
import { useResource } from '@/client/useResource';
import { Photo, Nav, Loading } from '@/ui/common';
import { EntityCard } from '../entity/EntityCard';
import type { Scene } from './scene/three.js';
import { readySlots } from './scene/model';
const load = async () => (await api()).island();
export default function Island() {
  const { data, error, reload } = useResource(load);
  const scene = useRef<Scene | null>(null),
    host = useRef<HTMLDivElement>(null);
  const [night, dark] = useState(false),
    [flat, fallback] = useState(false),
    [ready, draw] = useState(false),
    [renderError, sceneError] = useState('');
  const [choice, set] = useState<{ id: string; memory?: string }>(),
    [seen, mark] = useState<string[]>([]);
  const [empty, personal] = useState(false);
  const choose = useCallback(
    (id: string, memory?: string) => {
      set({ id, memory });
      mark((s) => [...s, id]);
      const hint = data?.items.find((p) => p.personalEntityId === id)?.pendingHints[0];
      if (hint) sessionStorage.setItem('seen:' + id, hint.createdAt);
    },
    [data],
  );
  useEffect(() => {
    personal(localStorage.getItem('snap:empty') === '1');
    dark(localStorage.getItem('snap:night') === '1');
  }, []);
  useEffect(() => {
    if (!data || !host.current) return;
    const el = host.current;
    let disposed = false;
    const life = new AbortController();
    const params = new URLSearchParams(location.search);
    const focus = params.get('open');
    if (focus && data.items.some((p) => p.personalEntityId === focus)) {
      choose(focus, params.get('memory') || undefined);
      history.replaceState(history.state, '', '/');
    }
    mark(
      data.items
        .filter(
          (p) =>
            p.pendingHints[0] &&
            sessionStorage.getItem('seen:' + p.personalEntityId) === p.pendingHints[0].createdAt,
        )
        .map((p) => p.personalEntityId),
    );
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-label', '我的小岛，点地面行走，拖动旋转，双指缩放');
    const fail = () => {
      if (!disposed) {
        sceneError('小岛场景未能启动，照片图鉴仍可正常浏览。');
        fallback(true);
        draw(true);
      }
    };
    canvas.addEventListener('webglcontextlost', fail);
    Promise.all([import('./scene/three.js'), readySlots(data.items, life.signal)])
      .then(([{ createWalk }, slots]) => {
        if (disposed) return;
        el.appendChild(canvas);
        scene.current = createWalk(
          canvas,
          slots,
          choose,
          () => set(undefined),
          localStorage.getItem('snap:night') === '1',
        );
        if (focus) scene.current.focusItem(focus);
        draw(true);
      })
      .catch(fail);
    return () => {
      disposed = true;
      life.abort();
      canvas.removeEventListener('webglcontextlost', fail);
      scene.current?.destroy();
      scene.current = null;
      canvas.remove();
    };
  }, [choose, data]);
  const items = data?.items ?? [],
    item = items.find((p) => p.personalEntityId === choice?.id);
  const news = items.find((p) => p.pendingHints.length && !seen.includes(p.personalEntityId));
  function toggle() {
    scene.current?.day(!night);
    dark(!night);
    localStorage.setItem('snap:night', night ? '0' : '1');
  }
  function switchIsland() {
    localStorage.setItem('snap:empty', empty ? '0' : '1');
    location.assign('/');
  }
  function openChoice(id: string, memory?: string) {
    scene.current?.focusItem(id);
    choose(id, memory);
  }
  return (
    <main className={'world ' + (night ? 'night' : '')}>
      <div ref={host} className="stage" hidden={flat} />
      {flat && (
        <section className="flat">
          <h2>我的照片岛</h2>
          <div>
            {items.map((p) => (
              <button key={p.personalEntityId} onClick={() => openChoice(p.personalEntityId)}>
                <Photo src={p.coverMedia.thumbUrl} />
                {p.privateName}
              </button>
            ))}
          </div>
        </section>
      )}
      <header className="sky">
        <div className="brand">
          <span>
            <TreePalm size={23} />
          </span>
          <div>
            拍拍岛<small>SNAPISLE</small>
          </div>
        </div>
        {preview ? (
          <button className="pill" onClick={switchIsland} aria-label="切换样例和个人岛">
            <span className={!empty ? 'on' : ''}>示例岛</span>
            <span className={empty ? 'on' : ''}>我的岛</span>
          </button>
        ) : (
          <Link className="pill count" href="/me">
            <Heart size={16} />
            {items.length} 个偏爱
          </Link>
        )}
        <button className="circle" aria-label={night ? '切换白天' : '切换夜晚'} onClick={toggle}>
          {night ? <Sun /> : <Moon />}
        </button>
      </header>
      {!ready && (
        <div className="floatLoad">
          <Loading error={error} retry={reload} />
        </div>
      )}
      {ready && !flat && (
        <div className="toolbox">
          <button className="circle" onClick={() => scene.current?.reset()} aria-label="回到岛中央">
            <Compass />
          </button>
          <div>
            <button aria-label="放大" onClick={() => scene.current?.zoom(1.22)}>
              <Plus />
            </button>
            <button aria-label="缩小" onClick={() => scene.current?.zoom(1 / 1.22)}>
              <Minus />
            </button>
          </div>
        </div>
      )}
      {ready && (
        <div className="islandHint">
          {news ? (
            <button
              className="hint"
              onClick={() => {
                scene.current?.focusItem(news.personalEntityId);
                choose(news.personalEntityId);
              }}
            >
              <Photo src={news.coverMedia.thumbUrl} />
              <span>
                <b>{news.privateName} · 有了后来</b>
                <small>{news.pendingHints[0].label}</small>
              </span>
              <ChevronRight size={16} />
            </button>
          ) : items.length ? (
            <span className="guide">
              {renderError || (flat ? '点照片，回到那一天' : '点地面走走 · 拖动转一转 · 点它看照片')}
            </span>
          ) : data?.guestVisitor ? (
            <Link className="hint" href={'/e/' + encodeURIComponent(data.guestVisitor.entityId)}>
              <Photo src={data.guestVisitor.coverMedia.thumbUrl} />
              {data.guestVisitor.label} · {data.guestVisitor.currentName}
              <ChevronRight size={16} />
            </Link>
          ) : (
            <Link href="/capture" className="guide">
              拍下喜欢的，带回岛上 <ArrowDown size={15} />
            </Link>
          )}
        </div>
      )}
      <Nav />
      {item && (
        <EntityCard
          item={item}
          memoryId={choice?.memory}
          close={() => {
            set(undefined);
            scene.current?.release();
          }}
        />
      )}
    </main>
  );
}

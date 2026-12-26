'use client';
import Link from 'next/link';
import { useState, useEffect, useRef, useCallback } from 'react';
import {
  Compass,
  TreePalm,
  ChevronRight,
  Minus,
  Plus,
  ArrowDown,
  ChevronDown,
  Move,
  Check,
  X,
  Map as Atlas,
} from 'lucide-react';
import { api, preview } from '@/client/api';
import { useResource } from '@/client/useResource';
import { Photo, Nav, Loading } from '@/ui/common';
import Lighting, { useDaylight } from './Lighting';
import MemoryTag from './MemoryTag';
import { EntityCard } from '../entity/EntityCard';
import type { Scene } from './scene/three.js';
import { Archipelago, ThemeIcon, islandOf, readLayout, persist } from './Archipelago';
import { originalWorld, type World, type Place } from '@/contracts/world';
import { message } from '@/client/api';
import { readySlots } from './scene/model';
const load = async () => {
  const data = await (await api()).island();
  const world = await readLayout();
  const items = data.items.filter((p) => p.onIsland);
  const params = new URLSearchParams(location.search);
  const focus = params.get('open');
  const target = focus ? islandOf(world, focus) : localStorage.getItem('snap:active');
  return { ...data, items, world, target };
};
export default function Island() {
  const { data, error, reload } = useResource(load);
  const [saved, save] = useState<World>(),
    [current, change] = useState<string>(),
    [panel, menu] = useState<'move' | 'list'>(),
    [editing, edit] = useState(false),
    [saving, wait] = useState(false),
    [errorMsg, report] = useState(''),
    [overview, overviewMode] = useState(false);
  const world = saved ?? data?.world ?? originalWorld;
  const active = world.islands.find((t) => t.id === (current ?? data?.target)) ?? world.islands[0];
  const visit = useCallback((id: string) => {
    localStorage.setItem('snap:active', id);
    change(id);
    menu(undefined);
    overviewMode(false);
    set(undefined);
    scene.current?.overview(false);
  }, []);
  async function commit(next: World, id: string) {
    try {
      const fresh = await persist(next);
      save(fresh);
      visit(id);
    } catch (error) {
      if (!(error instanceof Error) || !('code' in error) || error.code !== 'CONFLICT') throw error;
      menu(undefined);
      edit(false);
      save(undefined);
      draw(false);
      report('另一处已更新，已放弃本次布置，正在读取最新布局。');
      reload();
    }
  }
  async function finish() {
    if (!scene.current || saving) return;
    wait(true);
    report('');
    try {
      const changes: Place[] = scene.current.positions().map((p) => ({ ...p, island: active.id }));
      const next = {
        ...world,
        places: [...world.places.filter((p) => !changes.some((c) => c.id === p.id)), ...changes],
      };
      await commit(next, active.id);
      edit(false);
    } catch (e) {
      report(message(e));
    } finally {
      wait(false);
    }
  }
  const scene = useRef<Scene | null>(null),
    host = useRef<HTMLDivElement>(null);
  const lighting = useDaylight(),
    night = lighting.light === 'night',
    [flat, fallback] = useState(false),
    [ready, draw] = useState(false),
    [renderError, sceneError] = useState('');
  const [omitted, leaveInBook] = useState<string[]>([]);
  const [choice, set] = useState<{ id: string; memory?: string; contribution?: string }>(),
    [seen, mark] = useState<string[]>([]);
  const [empty, personal] = useState(false);
  const choose = useCallback(
    (id: string, memory?: string, contribution?:string) => {
      set({ id, memory, contribution });
      menu(undefined);
      mark((s) => [...s, id]);
      const hint = data?.items.find((p) => p.personalEntityId === id)?.pendingHints[0];
      if (hint) sessionStorage.setItem('seen:' + id, hint.createdAt);
    },
    [data],
  );
  useEffect(() => {
    personal(localStorage.getItem('snap:empty') === '1');
  }, []);
  useEffect(() => {
    if (!data || !host.current) return;
    const params = new URLSearchParams(location.search);
    const focus = params.get('open');
    // 地图的原片入口也能指向没有上岛的相遇。
    if (focus && !data.items.some((p) => p.personalEntityId === focus)) {
      const memory = params.get('memory');
      location.replace('/me?' + new URLSearchParams(memory ? { memory } : { personal: focus }));
      return;
    }
    const el = host.current;
    localStorage.setItem('snap:active', active.id);
    if (sessionStorage.getItem('snap:arrived-home')) {
      sessionStorage.removeItem('snap:arrived-home');
      report('照片已存到主岛，可在「我的群岛」中移动。');
    }
    draw(false);
    fallback(false);
    sceneError('');
    let disposed = false;
    const life = new AbortController();
    const requested = params.get('memory') || undefined;
    if (focus) {
      choose(focus, requested);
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
    const degrade = () => {
      if (!disposed) {
        scene.current?.destroy();
        scene.current = null;
        canvas.remove();
        sceneError('当前设备暂时无法显示 3D，可以继续翻看照片。');
        edit(false);
        fallback(true);
        draw(true);
      }
    };
    canvas.addEventListener('webglcontextlost', degrade);
    Promise.all([
      import('./scene/three.js'),
      readySlots(
        data.items.filter((p) => islandOf(world, p.personalEntityId) === active.id),
        life.signal,
      ),
    ])
      .then(([{ createWalk }, slots]) => {
        if (disposed) return;
        // 只有浏览器明确拒绝创建上下文，或已触发 contextlost，才改用照片目录。
        const context = canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'high-performance' });
        if (!context) return degrade();
        el.appendChild(canvas);
        scene.current = createWalk(
          canvas,
          slots,
          choose,
          () => set(undefined),
          lighting.light,
          { context, world, active, visit, arrivalId: requested ? focus ?? undefined : undefined },
        );
        const missing = scene.current.omitted();
        leaveInBook(missing);
        if (focus && !missing.includes(focus)) scene.current.focusItem(focus);
        draw(true);
      })
      .catch((error) => {
        if (disposed) return;
        console.error('[SnapIsle] 3D 场景初始化失败', error);
        // 清理失败场景时主动释放的上下文不代表设备不支持 WebGL。
        canvas.removeEventListener('webglcontextlost', degrade);
        scene.current?.destroy();
        scene.current = null;
        canvas.remove();
        sceneError('小岛场景加载失败，请重试。');
      });
    return () => {
      disposed = true;
      life.abort();
      canvas.removeEventListener('webglcontextlost', degrade);
      scene.current?.destroy();
      scene.current = null;
      canvas.remove();
    };
  }, [choose, data, active, world, visit]);
  useEffect(() => {
    scene.current?.day(lighting.light);
  }, [ready, lighting.light]);
  const items = (data?.items ?? []).filter((p) => islandOf(world, p.personalEntityId) === active.id),
    item = items.find((p) => p.personalEntityId === choice?.id);
  const news = items.find((p) => p.pendingHints.length && !seen.includes(p.personalEntityId));
  function switchIsland() {
    localStorage.setItem('snap:empty', empty ? '0' : '1');
    location.assign('/');
  }
  function openChoice(id: string, memory?: string, contribution?:string) {
    if (!flat && !omitted.includes(id)) scene.current?.focusItem(id);
    choose(id, memory, contribution);
  }
  const closeChoice = useCallback(() => {
    set(undefined);
    scene.current?.release();
  }, []);
  const anchor = useCallback(() => choice ? scene.current?.anchor(choice.id) ?? null : null, [choice]);
  const detail = flat || (choice && omitted.includes(choice.id));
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
          <button
            className="pill islandSelect"
            aria-label="我的群岛"
            disabled={!ready || editing || !!item}
            onClick={() => menu('list')}
          >
            <ThemeIcon theme={active.theme} />
            <span>
              {active.name}
              <small>
                {items.length} 个偏爱 · {world.islands.length} 座岛
              </small>
            </span>
            <ChevronDown size={16} />
          </button>
        )}
        <Lighting {...lighting} />
      </header>
      {!ready && (
        <div className="floatLoad">
          <Loading error={error || renderError} retry={reload} />
        </div>
      )}
      {ready && !flat && (
        <div className="toolbox">
          {!editing && !item && (
            <>
              {preview && (
                <button className="circle" aria-label="我的群岛" onClick={() => menu('list')}>
                  <TreePalm />
                </button>
              )}
              {items.length > 0 && (
                <button
                  className="circle layoutTool"
                  aria-label="布置岛屿"
                  onClick={() => {
                    edit(true);
                    overviewMode(false);
                    scene.current?.edit(true);
                  }}
                >
                  <Move />
                  <span>布置</span>
                </button>
              )}
              <button
                className="circle"
                aria-label="群岛全景"
                aria-pressed={overview}
                onClick={() => {
                  scene.current?.overview(!overview);
                  overviewMode(!overview);
                }}
              >
                <Atlas />
                <span>全景</span>
              </button>
            </>
          )}
          {!item && <button
            className="circle"
            onClick={() => {
              overviewMode(false);
              scene.current?.reset();
            }}
            aria-label="回到岛中央"
          >
            <Compass />
          </button>}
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
      {ready && !editing && !item && (
        <div className="islandHint">
          {errorMsg ? (
            <button className="guide" onClick={() => report('')}>
              {errorMsg}
            </button>
          ) : overview ? (
            world.islands.length === 1 ? (
              <button className="guide" onClick={() => menu('list')}>
                新建主题岛，架起第一座桥
              </button>
            ) : (
              <div className="bridges">
                {world.islands
                  .filter((t, i) => {
                    const here = world.islands.indexOf(active);
                    return t !== active && ((here < 3 && i < 3) || Math.abs(i - here) === 1);
                  })
                  .map((t) => (
                    <button key={t.id} onClick={() => scene.current?.cross(t.id)}>
                      <ThemeIcon theme={t.theme} />
                      <span>过桥去{t.name}</span>
                      <ChevronRight size={15} />
                    </button>
                  ))}
              </div>
            )
          ) : !flat && omitted.length ? (
            <button className="guide" onClick={() => menu('list')}>
              {omitted.length} 件暂时放不下，点开目录查看或换岛
            </button>
          ) : news ? (
            <button
              className="hint"
              onClick={() => {
                openChoice(news.personalEntityId, undefined, news.pendingHints[0].contributionId);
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
              {renderError || (flat ? '点照片，回到那一天' : '点地面走走 · 点偏爱看照片')}
            </span>
          ) : data?.items.length ? (
            <button className="guide" onClick={() => menu('move')}>
              从其他岛搬来收藏 <ChevronRight size={15} />
            </button>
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
      {panel && (
        <Archipelago
          world={world}
          active={active}
          items={data?.items ?? []}
          visit={visit}
          commit={commit}
          initial={panel}
          inspect={openChoice}
          omitted={flat ? [] : omitted}
          close={() => menu(undefined)}
        />
      )}
      {editing ? (
        <div className="editBar">
          <button
            aria-label="取消布置"
            disabled={saving}
            onClick={() => {
              scene.current?.edit(false);
              edit(false);
              report('');
            }}
          >
            <X />
          </button>
          <span>
            {errorMsg || '拖动摆放 · 轻点转向'}
            <small>双指缩放 · 空处拖动旋转</small>
          </span>
          <button disabled={saving} aria-label="保存布局" onClick={finish}>
            <Check />
            保存
          </button>
        </div>
      ) : (
        <Nav />
      )}
      {item && ready && !detail && (
        <MemoryTag key={item.personalEntityId} item={item} contribution={choice?.contribution} zoom={factor=>scene.current?.zoom(factor)} anchor={anchor} close={closeChoice} />
      )}
      {item && ready && detail && (
        <EntityCard
          key={choice?.memory ?? item.primaryMemoryId}
          item={item}
          memoryId={choice?.memory}
          close={async (changed: boolean, removed = false) => {
            if (changed) {
              const currentScene = scene.current;
              if (removed) await currentScene?.depart(item.personalEntityId);
              if (currentScene !== scene.current) return;
              closeChoice();
              draw(false);
              reload();
            } else closeChoice();
          }}
        />
      )}
    </main>
  );
}

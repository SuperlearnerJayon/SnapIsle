'use client';
import { useRouter } from 'next/navigation';
import { useState, useEffect, useRef, useCallback } from 'react';
import { Brand } from '@/ui/Brand';
import { Keepsake } from './Keepsake';
import { useIslandLights } from './useIslandLights';
import { ArrowLeft, Mail, Compass, Move, Check, Sailboat, X } from 'lucide-react';
import { useResource } from '@/client/useResource';
import { Photo, Nav, Loading } from '@/ui/common';
import Lighting, { useDaylight } from './Lighting';
import type { Scene } from './scene/three.js';
import { Archipelago, islandOf } from './Archipelago';
import { originalWorld, type World, type Place } from '@/contracts/world';
import { message, server } from '@/client/api';
import './harbor.css';
import { readySlots } from './scene/model';
import { myIsland } from './myIsland';
import type { GuestIsland } from '@/contracts/harbor';
import { GuestRoutes, VisitorBar } from '../harbor/GuestRoutes';

export default function Island({ guest }: { guest?: GuestIsland }) {
  const router = useRouter();
  const load = useCallback(() => guest ? Promise.resolve({ ...guest, dates: new Map<string, string>(), target: 'home' }) : myIsland(), [guest]);
  const { data, error, reload } = useResource(load);
  const [saved, save] = useState<World>(),
    [current, change] = useState<string>(),
    [voyage, sail] = useState(false),
    [panel, menu] = useState(false),
    [editing, edit] = useState(false),
    [saving, wait] = useState(false),
    [errorMsg, report] = useState('');
  const [picked, pick] = useState<string>();
  const [brought, remember] = useState<string>();
  const [returnToBook, setBook] = useState(false);
  const { photos, letter } = useIslandLights(!guest && !!data);
  // Layout edits update the existing Three scene. Only a different world structure needs a remount.
  const [structure, rebuild] = useState<World>();
  const world = saved ?? data?.world ?? originalWorld;
  const active = world.islands.find((t) => t.id === (current ?? data?.target)) ?? world.islands[0];
  const visit = useCallback((id: string) => {
    if (!guest) localStorage.setItem('snap:active', id);
    if (id !== active.id) {
      remember(undefined);
      rebuild(world);
      draw(false);
      sail(true);
    }
    pick(undefined);
    change(id);
    menu(false);
  }, [active.id, guest, world]);
  async function commit(next: World, id: string) {
    try {
      const fresh = await server.saveWorld(next);
      if (editing) scene.current?.edit(false, true);
      save(fresh);
      visit(id);
      if (!editing) rebuild(fresh);
    } catch (error) {
      if (!(error instanceof Error) || !('code' in error) || error.code !== 'CONFLICT') throw error;
      menu(false);
      edit(false);
      save(undefined);
      rebuild(undefined);
      draw(false);
      report('另一处已更新，已放弃本次布置，正在读取最新布局。');
      reload();
    }
  }
  async function finish() {
    if (guest || !scene.current || saving) return;
    scene.current.lock(true);
    wait(true);
    report('');
    try {
      const changes: Place[] = scene.current.positions().map((p) => ({ ...p, island: active.id }));
      const presets = scene.current.presets();
      const next = {
        ...world,
        islands: world.islands.map(i => i.id === active.id ? { ...i, presets } : i),
        places: [...world.places.filter((p) => !changes.some((c) => c.id === p.id)), ...changes],
      };
      await commit(next, active.id);
      edit(false);
    } catch (e) {
      report(message(e));
    } finally {
      scene.current?.lock(false);
      wait(false);
    }
  }
  const scene = useRef<Scene | null>(null),
    host = useRef<HTMLDivElement>(null),
    boatMarker = useRef<HTMLButtonElement>(null);
  const lighting = useDaylight(),
    night = lighting.light === 'night',
    [flat, fallback] = useState(false),
    [ready, draw] = useState(false),
    [renderError, sceneError] = useState('');
  const [print, displayPrint] = useState(false);
  useEffect(() => {
    if (!ready || !brought || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    displayPrint(true);
    const timer = setTimeout(() => displayPrint(false), 1400);
    return () => clearTimeout(timer);
  }, [ready, brought]);
  const [omitted, leaveInBook] = useState<string[]>([]);
  const selected = data?.items.find(p => p.id === picked);
  const arrival = data?.items.find(p => p.id === brought);
  function openArchive(id: string) {
    const item = data?.items.find(p => p.id === id);
    if (item?.entityId === null) {
      if (!guest) router.push('/memory/' + encodeURIComponent(item.memory) + '?from=island');
      return;
    }
    const entity = item?.entityId;
    const from = guest ? 'visit:' + guest.host.userId : 'island';
    if (entity) {
      const query = new URLSearchParams({ from });
      const latest = photos.get(entity);
      if (latest) query.set('contribution', latest);
      router.push('/e/' + encodeURIComponent(entity) + '?' + query);
    }
  }
  const sceneWorld = structure ?? data?.world ?? originalWorld;
  const sceneIsland = sceneWorld.islands.find(i => i.id === active.id) ?? sceneWorld.islands[0];
  useEffect(() => {
    const marker = boatMarker.current;
    if (!data || !host.current || !marker) return;
    const params = new URLSearchParams(location.search);
    const focus = guest ? null : params.get('open');
    const el = host.current;
    if (!guest) localStorage.setItem('snap:active', active.id);
    draw(false);
    fallback(false);
    sceneError('');
    let disposed = false;
    const life = new AbortController();
    if (focus) {
      remember(focus);
      setBook(params.get('source') === 'album');
      history.replaceState(history.state, '', '/');
    }
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-label', guest ? guest.host.nickname + '的小岛' : '我的小岛');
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
        data.items.filter((p) => islandOf(sceneWorld, p.id) === sceneIsland.id),
        life.signal,
      ),
    ])
      .then(([{ createWalk }, slots]) => {
        if (disposed) return;
        // 只有浏览器明确拒绝创建上下文，或已触发 contextlost，才改用照片目录。
        const context = canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'high-performance' });
        if (!context) return degrade();
        el.appendChild(canvas);
        scene.current = createWalk(canvas, slots, id => pick(prev => prev === id ? undefined : id), lighting.light, {
          context, world: sceneWorld, active: sceneIsland, boatMarker: marker, onGround: () => pick(undefined), onBoat: () => { pick(undefined); menu(true); }, arrivalId: focus ?? undefined,
        });
        leaveInBook(scene.current.omitted());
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
  }, [data, sceneIsland, sceneWorld, guest]);
  useEffect(() => {
    if (ready && data) scene.current?.illuminate(
      data.items.filter(p => p.entityId && photos.has(p.entityId)).map(p => p.id), !!letter);
  }, [ready, data, photos, letter]);
  useEffect(() => { scene.current?.day(lighting.light); }, [ready, lighting.light]);
  useEffect(() => {
    if (!voyage || !ready) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { sail(false); return; }
    const timer = setTimeout(() => sail(false), 740);
    return () => clearTimeout(timer);
  }, [voyage, ready]);
  const items = (data?.items ?? []).filter(p => islandOf(world, p.id) === active.id);
  return (
    <main className={'world ' + (night ? 'night' : '')}>
      <div ref={host} className="stage" hidden={flat}>
        <button ref={boatMarker} className="boatMarker" hidden={!ready || editing || panel || voyage}>
          {letter && !guest && <span className="mailPennant" aria-hidden="true"><Mail size={19}/></span>}
          <Sailboat aria-hidden="true" size={16} />前往其他岛屿
        </button>
      </div>
      {ready && !editing && !panel && !voyage && <>
        {scene.current && selected && <Keepsake key={selected.id} scene={scene.current} item={selected}
          date={data?.dates.get(selected.id)} fresh={!!selected.entityId && photos.has(selected.entityId)}
          open={() => openArchive(selected.id)} close={() => pick(undefined)} />}
        {arrival && !selected && <button className="backToStory" onClick={() => {
          if (returnToBook) {
            const q = new URLSearchParams({ page:arrival.id, shelf:arrival.entityId ? 'public' : 'private', read:'1' });
            router.push('/archive?' + q);
          } else openArchive(arrival.id);
        }}>
          <ArrowLeft size={16}/>回到档案</button>}
        {arrival && print && !flat && <div className="homePrint" aria-hidden="true"><img src={arrival.cover} alt="" /></div>}
        {letter && !guest && <button className="isleLetter" onClick={() => {
          router.push('/e/' + encodeURIComponent(letter.entityId) + '?from=island&chapter=wishes&reply=' + encodeURIComponent(letter.replyId));
        }}><Mail size={18}/>心愿有回信</button>}
      </>}
      {flat && (
        <section className="flat">
          <h2>{guest ? '岛上的公开收藏' : '我的照片岛'}</h2>
          <div>
            {items.map((p) => (
              <button key={p.id} onClick={() => openArchive(p.id)}>
                <Photo src={p.cover} />
                {p.title}
              </button>
            ))}
          </div>
        </section>
      )}
      <header className="sky">
        <Brand />
        <h1 className="islandName">{guest ? guest.host.nickname + ' · ' : ''}{active.name}</h1>
        <Lighting {...lighting} />
      </header>
      {voyage && !error && !renderError ? (
        <div className="crossingSea" data-arrived={ready} role="status">
          <svg viewBox="0 0 116 96" aria-hidden="true">
            <path d="M5 82h32m42 0h32M28 90h60" stroke="#fff9d6" strokeWidth="3" strokeLinecap="round" />
            <g>
              <path d="M55 9v63" stroke="#764931" strokeWidth="4" />
              <path d="M57 9h24l-7 6 7 5H57Z" fill="#ea6341" />
              <path d="M50 16 19 61h31Z" fill="#fffae6" /><path d="M60 23v38h31Z" fill="#ffc255" />
              <path d="M37 35h13v8H31Z" fill="#ff8350" />
              <path d="M11 66h94L90 80H26Z" fill="#20536a" /><path d="M11 66h94" stroke="#ffedc4" strokeWidth="5" />
            </g>
          </svg>
          正在驶向{active.name}
        </div>
      ) : !ready && (
        <div className="floatLoad">
          <Loading error={error || renderError} retry={reload} />
        </div>
      )}
      {ready && !editing && !guest && !panel && !data?.items.length && !flat &&
        <button className="firstPrint" onClick={() => router.push('/capture')}>
          <img width="26" src="/favicon.svg" alt=""/>拍下喜欢的，带回岛上
        </button>}
      {ready && !editing && !flat && (
        <div className="toolbox">
          {!guest && <button className="circle arrange" aria-label="布置岛屿" onClick={() => {
            pick(undefined); edit(true); scene.current?.edit(true);
          }}><Move aria-hidden="true" />布置</button>}
          <button className="circle" onClick={() => scene.current?.reset()} aria-label="回到岛中央"><Compass /></button>
        </div>
      )}
      {ready && !editing && !panel && (errorMsg || flat || omitted.length > 0) && (
        <div className="islandHint" role="status">
          <span className="guide">{errorMsg || (flat ? renderError : omitted.length + ' 件超出容量，已留在档案馆')}</span>
        </div>
      )}
      {guest && panel && <GuestRoutes world={world} items={guest.items} visit={visit} choose={openArchive} close={() => menu(false)} />}
      {!guest && panel && <Archipelago world={world} active={active} visit={visit} commit={commit} close={() => menu(false)} />}
      {guest ? <VisitorBar key={String(guest.host.following)} host={guest.host} explore={() => menu(true)} /> : editing ? (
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
            {errorMsg || '布置岛屿'}
          </span>
          <button disabled={saving} aria-label="保存布局" onClick={finish}>
            <Check />
            保存
          </button>
        </div>
      ) : (
        <Nav />
      )}
    </main>
  );
}

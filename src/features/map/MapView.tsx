'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Camera, CheckCircle2, Compass, Footprints, List, LocateFixed, Maximize, Moon, Sun, Users, X, Zap } from 'lucide-react';
import type { MapMarker, MapMode } from '@/contracts/types';
import { preview } from '@/client/api';
import { Nav, Photo, Top, Loading, Sheet } from '@/ui/common';
import { useFlash, live, progress, FlashSheet } from '../actions/Flash';
import { Overlap } from './Overlap';
import { PhotoPin } from './PhotoPin';
import { fit, groupPins, mountMap, point, type CanvasMap } from './leaflet';
import { remember, restore, usePins, type Scope } from './usePins';
import './map.css';

const modes = [
  ['PUBLIC', '附近发现', Compass], ['PERSONAL', '我的足迹', Footprints], ['OVERLAP', '偏爱重叠', Users],
] as const;

type Start = ReturnType<typeof restore> & { focus?: string };
type Listing = 'photos' | 'flash' | string[];

export default function MapView() {
  const [start, init] = useState<Start>();
  useEffect(() => {
    const focus = new URLSearchParams(location.search).get('entity');
    init(focus ? { scope: { mode: 'PUBLIC' }, focus } : restore());
  }, []);
  return start ? <Explore start={start} /> : <Loading />;
}

function Explore({ start }: { start: Start }) {
  const [scope, setScope] = useState(start.scope);
  const { mode } = scope;
  const [selected, choose] = useState(start.selected);
  const [dialog, open] = useState(false);
  const [enlarged, enlarge] = useState<string>();
  const [listing, list] = useState<Listing>();
  const [flashId, show] = useState<string>();
  const [night, dark] = useState(() => {
    try { return localStorage.getItem('snap:night') === '1'; } catch { return false; }
  });
  const [mapError, warn] = useState('');
  const [geo, setGeo] = useState('');
  const [map, ready] = useState<CanvasMap>();
  const [view, move] = useState(start.view);
  const [moved, markMoved] = useState(false);
  const target = useRef<HTMLDivElement>(null);
  const first = useRef(!start.view);
  const { pins, error, expired, reload } = usePins(scope);
  const { rows, refresh, error: flashError } = useFlash();
  const active = (p: MapMarker) => rows.find(m => m.entityId === p.entityId && live(m));
  const picked = pins?.find(p => p.markerId === selected);
  const flash = pins?.find(p => p.markerId === flashId);
  const meet = picked && active(picked);
  const needsShare = mode === 'OVERLAP' && !scope.share && !preview;
  const located = useRef(0);

  useEffect(() => {
    const cleanup = mountMap(target.current!, start.view, {
      ready, moved: move, dragged: () => markMoved(true), dismiss: () => choose(undefined), failed: warn,
    });
    return () => { ++located.current; cleanup(); };
  }, [start]);
  useEffect(() => {
    if (!map || !pins?.length || !first.current) return;
    first.current = false;
    if (view) return;
    const focus = pins.find(p => p.entityId === start.focus);
    if (focus) {
      choose(focus.markerId);
      map.setView(point(focus), 16, { animate: false });
    } else fit(map, pins);
  }, [map, pins, start.focus, view]);
  useEffect(() => {
    if (expired) {
      choose(undefined);
      enlarge(undefined);
      show(undefined);
      list(undefined);
      remember({ mode: 'OVERLAP' }, view);
    } else remember(scope, view, selected);
  }, [scope, view, selected, expired]);

  function change(next: Scope) {
    choose(undefined);
    enlarge(undefined);
    show(undefined);
    list(undefined);
    markMoved(false);
    setScope(next);
  }
  function current(next: MapMode) {
    if (next === 'OVERLAP' && !preview) open(true);
    else if (next !== mode) change({ mode: next });
  }
  function here() {
    if (!navigator.geolocation) return setGeo('浏览器不支持定位，可拖动地图或从照片列表选地点。');
    const operation = ++located.current;
    setGeo('正在定位…');
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (operation !== located.current) return;
      choose(undefined);
      map?.setView([coords.latitude, coords.longitude], 16);
      markMoved(true);
      setGeo('已回到当前位置，点列表可查看其他地点。');
    }, () => {
      if (operation === located.current) setGeo('未获得位置，可拖动地图，或从照片列表选地点。');
    }, { timeout: 6500 });
  }

  const groups = useMemo(() => {
    if (!map || !pins) return [];
    // Keep clusters stable while panning; zoom changes their screen distance.
    return groupPins(map, pins);
  }, [map, pins, view?.zoom]);
  const nearby = map && moved && pins?.filter(pin => {
    const { x, y } = map.latLngToContainerPoint(point(pin));
    const size = map.getSize();
    return x >= 0 && x <= size.x && y >= 0 && y <= size.y;
  });
  const choices = listing && pins && (Array.isArray(listing) ? pins.filter(p => listing.includes(p.markerId))
    : listing === 'flash' ? [...pins].sort((a, b) => Number(!!active(b)) - Number(!!active(a))) : pins);
  const hints = {
    PERSONAL: '每件只留最近一次有地点的相遇 · 仅你可见',
    PUBLIC: '点开一张照片，看看它的后来',
    OVERLAP: preview ? '样例 · 你和小周的共同收藏' : '只展示双方选中的共同公开档案',
  };
  const empty = {
    PERSONAL: '还没有带地点的相遇。无位置的照片也在档案馆。',
    PUBLIC: '这里还没有公开照片。拍下你想记住的那一刻吧。',
    OVERLAP: '暂时没有带公开照片的共同收藏。',
  };
  const EmptyIcon = mode === 'PERSONAL' ? Footprints : mode === 'OVERLAP' ? Users : Camera;
  const emptyMessage = (
    <div className="atlasEmpty">
      <span aria-hidden="true"><EmptyIcon size={22} /></span>
      <p>{empty[mode]}</p>
    </div>
  );
  const liveCount = rows.filter(live).length;
  return (
    <main className={'mapPage explore' + (night ? ' afterDark' : '')}>
      <div className="mapCanvas" ref={target} aria-label="实拍地图" />
      {map && groups.map(({ pins: group }) => {
        const featured = group.find(p => p === picked) ?? group.find(active) ?? group[0];
        return <PhotoPin key={featured.markerId} map={map} pin={featured} selected={featured === picked}
          meet={active(featured)} count={group.length} select={() => {
            if (group.length > 1) list(group.map(p => p.markerId));
            else choose(featured.markerId);
          }} />;
      })}
      <Top title="遇见地图">
        <button className="circle" aria-label={night ? '地图切换白天' : '地图切换夜晚'} onClick={() => {
          dark(!night);
          try { localStorage.setItem('snap:night', night ? '0' : '1'); } catch { /* In-memory only. */ }
        }}>{night ? <Sun /> : <Moon />}</button>
      </Top>
      <div className="mapModes" role="tablist" aria-label="地图范围">
        {modes.map(([id, label, Icon]) => (
          <button key={id} role="tab" aria-selected={mode === id} onClick={() => current(id)}
            aria-label={id === 'OVERLAP' ? '重叠的偏爱' : label}><Icon />{label}</button>
        ))}
      </div>
      <div className="mapTools">
        {!preview && !picked && (
          <button className="mapFlash" onClick={() => {
            if (mode !== 'PUBLIC') current('PUBLIC');
            list('flash');
          }}>
            <Zap size={15} fill="currentColor" />{liveCount ? `${liveCount} 场闪聚` : '此刻闪聚'}
          </button>
        )}
        {!!pins?.length && <button onClick={() => list('photos')}><List size={15} />照片列表</button>}
        <button className="circle" aria-label="查看全部点位" disabled={!map || !pins?.length}
          onClick={() => { markMoved(false); choose(undefined); fit(map!, pins!); }}><Maximize /></button>
        <button className="mapLocate circle" aria-label="定位我" disabled={!map} onClick={here}><LocateFixed /></button>
      </div>
      <div className="mapFooter">
        {geo && <button className="atlasNotice" onClick={() => { ++located.current; setGeo(''); }}>{geo}<X size={14} /></button>}
        {mapError && !picked && <span className="atlasNotice" role="status">{mapError}</span>}
        {!picked && flashError && <button className="atlasNotice" onClick={refresh}>闪聚更新失败 · 点此重试</button>}
        {needsShare || expired ? (
          <div className="mapNote" role="status">
            {expired ? error : '请重新输入对方的分享码。'}
            <button onClick={() => open(true)}>重新比对</button>
          </div>
        ) : error ? (
          <div className="mapNote" role="alert">{error}<button onClick={reload}>重试</button></div>
        ) : !pins ? <Loading /> : picked ? (
          <section key={picked.markerId} className="mapPeek">
            <button className="peekPhoto" aria-label="查看这张照片" onClick={() => enlarge(picked.photoMedia.mediaId)}>
              <Photo src={picked.photoMedia.thumbUrl} />
            </button>
            <div>
              <small>{mode === 'PERSONAL' ? '我的相遇' : '公开区域'} · {picked.zoneLabel}</small>
              <b>{picked.title}</b>
            </div>
            <button className="mapDismiss" onClick={() => choose(undefined)} aria-label="收起"><X size={18} /></button>
            <footer>
              {!preview && picked.entityId && (
                <button className="peekFlash" data-state={meet?.state} aria-live="polite" onClick={() => show(picked.markerId)}>
                  {meet?.state === 'READY' ? <CheckCircle2 size={16} /> : <Zap size={14} fill="currentColor" />}
                  {meet ? '闪聚 · ' + progress(meet) : '发起闪聚'}
                </button>
              )}
              {picked.entityId ? (
                <Link href={'/e/' + encodeURIComponent(picked.entityId) + '?from=map'}>打开档案 →</Link>
              ) : picked.personalEntityId && <Link href={'/me?personal=' + encodeURIComponent(picked.personalEntityId)}>打开私人档案 →</Link>}
            </footer>
          </section>
        ) : (
          <div key={mode} className="mapNote" role="status">
            {nearby && pins.length > 0 && mode === 'PUBLIC' ? (
              nearby.length ? <button onClick={() => list(nearby.map(p => p.markerId))}>看看这附近 · {nearby.length} 处</button>
                : <>这附近暂时没有照片<button onClick={() => fit(map!, pins)}>看全部</button></>
            ) : pins.length ? hints[mode] : emptyMessage}
            {mode === 'OVERLAP' && !preview && <button onClick={() => open(true)}>调整范围</button>}
            {!pins.length && mode === 'PERSONAL' && <Link href="/archive">翻开档案馆</Link>}
            {!pins.length && mode === 'PUBLIC' && <Link href="/capture">拍一拍</Link>}
          </div>
        )}
      </div>
      {picked && enlarged === picked.photoMedia.mediaId && (
        <Sheet title={picked.title} close={() => enlarge(undefined)}>
          <Photo key={picked.photoMedia.mediaId} src={picked.photoMedia.originalUrl} className="expanded" alt={picked.title} />
        </Sheet>
      )}
      {listing && (
        <Sheet title={listing === 'flash' ? '地图上的闪聚' : '地图照片'} close={() => list(undefined)}>
          <section className="cardText atlasList">
            <h2>{listing === 'flash' ? '此刻闪聚' : Array.isArray(listing) ? '在这一带' : '照片列表'}</h2>
            <small>{listing === 'flash' ? '免费参加或发起，集合点以活动说明为准。' : hints[mode]}</small>
            {error ? <Loading error={error} retry={reload} /> : !choices ? <Loading /> : !choices.length ? (
              emptyMessage
            ) : choices.map(p => {
              const m = active(p);
              return (
                <button className="flashChoice" key={p.markerId} onClick={() => {
                  list(undefined);
                  markMoved(false);
                  choose(p.markerId);
                  map?.setView(point(p), Math.max(16, map.getZoom()), { animate: false });
                  if (listing === 'flash') show(p.markerId);
                }}>
                  <Photo src={p.photoMedia.thumbUrl} />
                  <span>{p.title}<small>{m?.title || p.zoneLabel}</small></span>
                  <b data-state={m?.state}>{m ? progress(m) : listing === 'flash' ? '发起' : '查看'}</b>
                </button>
              );
            })}
          </section>
        </Sheet>
      )}
      {flash?.entityId && <FlashSheet id={flash.entityId} name={flash.title} close={() => show(undefined)} changed={refresh} />}
      {dialog && <Overlap close={() => open(false)} compare={(ids, code) => {
        change({ mode: 'OVERLAP', share: { ids, code } });
        open(false);
      }} />}
      <Nav active="map" />
    </main>
  );
}

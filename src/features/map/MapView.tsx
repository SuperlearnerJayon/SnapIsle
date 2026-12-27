'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronRight, MapPin, Camera, Compass, Footprints, LocateFixed, Maximize, Users, X, Zap } from 'lucide-react';
import type { MapMarker, MapMode } from '@/contracts/types';
import { api, message } from '@/client/api';
import { Nav, Photo, Top, Loading, Sheet } from '@/ui/common';
import { useFlash, live, progress } from '../actions/Flash';
import Lighting, { useDaylight } from '../island/Lighting';
import { MeetSheet, nearbyPlaces } from './MeetSheet';
import { Overlap } from './Overlap';
import { PhotoPin } from './PhotoPin';
import { fit, groupPins, mountMap, point, type CanvasMap } from './leaflet';
import { remember, restore, usePins, type Scope } from './usePins';
import './map.css';

const modes = [
  ['PUBLIC', '附近发现', Compass], ['PERSONAL', '我的足迹', Footprints], ['OVERLAP', '共同收藏', Users],
] as const;

type Start = ReturnType<typeof restore> & { focus?: string };
type Listing = string[];

export default function MapView() {
  const [start, init] = useState<Start>();
  useEffect(() => {
    const focus = new URLSearchParams(location.search).get('entity');
    const host = new URLSearchParams(location.search).get('with');
    if (host) return init({ scope: { mode: 'OVERLAP', host } });
    init(focus ? { scope: { mode: 'PUBLIC' }, focus } : restore());
  }, []);
  return start ? <Explore start={start} /> : <Loading />;
}

function Explore({ start }: { start: Start }) {
  const [scope, setScope] = useState(start.scope);
  const { mode } = scope;
  const [selected, choose] = useState(start.selected);
  const router = useRouter();
  async function inspect(pin: MapMarker) {
    remember(scope, view, pin.markerId);
    if (pin.entityId) router.push('/e/' + encodeURIComponent(pin.entityId) + '?from=map');
    else if (pin.personalEntityId) {
      try {
        const { items } = await (await api()).memories();
        const match = items.find(e => e.personalEntity.personalEntityId === pin.personalEntityId && e.memory.media.mediaId === pin.photoMedia.mediaId);
        if (!match) throw Error('没有找到这次相遇');
        router.push('/memory/' + encodeURIComponent(match.memory.memoryId) + '?from=map');
      } catch (e) { warn(message(e)); }
    }
  }
  const [dialog, open] = useState(false);
  const [meeting, meet] = useState<boolean | string>(false);
  const [listing, list] = useState<Listing>();
  const sky = useDaylight();
  const night = sky.light === 'night';
  const [mapError, warn] = useState('');
  const [geo, setGeo] = useState('');
  const [map, ready] = useState<CanvasMap>();
  const [view, move] = useState(start.view);
  const target = useRef<HTMLDivElement>(null);
  const first = useRef(!start.view);
  const { pins, error, expired, reload } = usePins(scope);
  const { rows, refresh, error: flashError } = useFlash();
  const active = (p: MapMarker) => rows.find(m => m.entityId === p.entityId && live(m));
  const picked = pins?.find(p => p.markerId === selected);
  const needsShare = mode === 'OVERLAP' && !scope.share && !scope.host;
  const located = useRef(0);

  useEffect(() => {
    const cleanup = mountMap(target.current!, start.view, {
      ready, moved: move, dragged: () => choose(undefined), dismiss: () => choose(undefined), failed: warn,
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
      list(undefined);
      remember({ mode: 'OVERLAP' }, view);
    } else remember(scope, view, selected);
  }, [scope, view, selected, expired]);

  function change(next: Scope) {
    choose(undefined);
    list(undefined);
    setScope(next);
  }
  function current(next: MapMode) {
    if (next === 'OVERLAP') open(true);
    else if (next !== mode) change({ mode: next });
  }
  function here() {
    if (!navigator.geolocation) return setGeo('浏览器不支持定位。');
    const operation = ++located.current;
    setGeo('正在定位…');
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (operation !== located.current) return;
      choose(undefined);
      map?.setView([coords.latitude, coords.longitude], 16);

      setGeo('已回到当前位置。');
    }, () => {
      if (operation === located.current) setGeo('未获得位置。');
    }, { timeout: 6500 });
  }

  const groups = useMemo(() => {
    if (!map || !pins) return [];
    // Keep clusters stable while panning; zoom changes their screen distance.
    return groupPins(map, pins);
  }, [map, pins, view?.zoom]);
  const center = view?.center ?? (map && [map.getCenter().lat, map.getCenter().lng] as const);
  const places = nearbyPlaces(pins ?? [], center ? [center[0],center[1]] : undefined, rows);
  const count = places.reduce((n, p) => n + p.meets.length, 0);
  const choices = listing && pins && pins.filter(p => listing.includes(p.markerId));
  const empty = {
    PERSONAL: '暂无足迹。',
    PUBLIC: '暂无公开照片。',
    OVERLAP: '暂时没有带公开照片的共同收藏。',
  };
  const EmptyIcon = mode === 'PERSONAL' ? Footprints : mode === 'OVERLAP' ? Users : Camera;
  const emptyMessage = (
    <div className="atlasEmpty">
      <span aria-hidden="true"><EmptyIcon size={22} /></span>
      <p>{empty[mode]}</p>
    </div>
  );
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
      <Top title="遇见地图"><Lighting {...sky} /></Top>
      <div className="mapModes" role="tablist" aria-label="地图范围">
        {modes.map(([id, label, Icon]) => (
          <button key={id} role="tab" aria-selected={mode === id} onClick={() => current(id)}
            aria-label={label}><Icon />{label}</button>
        ))}
      </div>
      <div className="mapTools">
        {mode === 'PUBLIC' && <button className="mapFlash" disabled={!map || !pins} onClick={() => meet(true)}>
          <Zap size={17} fill="currentColor" />附近闪聚{count ? ` · ${count}` : ''}
        </button>}
        <button className="circle" aria-label="查看全部点位" disabled={!map || !pins?.length}
          onClick={() => { choose(undefined); fit(map!, pins!); }}><Maximize /></button>
        <button className="mapLocate circle" aria-label="定位我" disabled={!map} onClick={here}><LocateFixed /></button>
      </div>
      <div className="mapFooter">
        {picked && <section className="mapPeek" key={picked.markerId} aria-label="地点预览">
          <button className="peekPhoto" onClick={() => inspect(picked)} aria-label="打开照片档案">
            <Photo src={picked.photoMedia.thumbUrl} />
          </button>
          <div>
            <small>{mode === 'PERSONAL' ? '我的足迹' : mode === 'OVERLAP' ? '我们都收藏了' : '附近发现'}</small>
            <b>{picked.title}</b>
            <small><MapPin size={12}/> {picked.zoneLabel}</small>
          </div>
          <button className="mapDismiss" onClick={() => choose(undefined)} aria-label="收起地点预览"><X size={18}/></button>
          <footer>
            {active(picked) && <button onClick={() => meet(picked.entityId || true)}><Zap size={14}/> {progress(active(picked)!)}</button>}
            <button className="peekGo" onClick={() => inspect(picked)}>
              {mode === 'PERSONAL' ? '重温相遇' : '查看档案'} <ChevronRight size={15}/>
            </button>
          </footer>
        </section>}
        {geo && <button className="atlasNotice" onClick={() => { ++located.current; setGeo(''); }}>{geo}<X size={14} /></button>}
        {mapError && <button className="atlasNotice" disabled={!pins?.length}
          onClick={() => list(pins?.map(p => p.markerId))}>{mapError}</button>}
        {!picked && flashError && <button className="atlasNotice" onClick={refresh}>闪聚更新失败 · 点此重试</button>}
        {scope.mode === 'OVERLAP' && scope.host && pins?.length ? (
          <div className="mapNote"><Users size={16} />和岛主共同收藏了 {pins.length} 件</div>
        ) : null}
        {needsShare || expired ? (
          <div className="mapNote" role="status">
            {expired ? error : '请重新输入对方的分享码。'}
            <button onClick={() => open(true)}>重新比对</button>
          </div>
        ) : error ? (
          <div className="mapNote" role="alert">{error}<button onClick={reload}>重试</button></div>
        ) : !pins ? <Loading /> : !pins.length && <div className="mapNote">{emptyMessage}</div>}
      </div>
      {meeting && <MeetSheet initialId={typeof meeting === 'string' ? meeting : undefined} places={places} refresh={refresh} close={() => meet(false)}
        focus={pin => {
          meet(false);
          choose(pin.markerId);
          map?.setView(point(pin), 17, { animate: false });
        }} />}
      {listing && (
        <Sheet title="选择实体" close={() => list(undefined)}>
          <section className="cardText atlasList">
            <h2>在这一带</h2>
            {error ? <Loading error={error} retry={reload} /> : !choices ? <Loading /> : !choices.length ? (
              emptyMessage
            ) : choices.map(p => {
              const m = active(p);
              return (
                <button className="flashChoice" key={p.markerId} onClick={() => {
                  list(undefined);
                  choose(p.markerId);
                }}>
                  <Photo src={p.photoMedia.thumbUrl} />
                  <span>{p.title}<small>{m?.title || p.zoneLabel}</small></span>
                  <b data-state={m?.state}>{m ? progress(m) : '查看'}</b>
                </button>
              );
            })}
          </section>
        </Sheet>
      )}
      {dialog && <Overlap close={() => open(false)} compare={(ids, code) => {
        change({ mode: 'OVERLAP', share: { ids, code } });
        open(false);
      }} />}
      <Nav active="map" />
    </main>
  );
}

'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Layers2, LocateFixed, Map as MapIcon, Users, Sun, Moon, Zap } from 'lucide-react';
import type { MapMarker, MapMode } from '@/contracts/types';
import { useFlash, live, progress, FlashSheet } from '../actions/Flash';
import { Overlap } from './Overlap';
import { api, preview } from '@/client/api';
import { useResource } from '@/client/useResource';
import { Nav, Photo, Top, Loading, Sheet } from '@/ui/common';
declare global {
  interface Window {
    L?: any;
  }
}
function script() {
  return new Promise<any>((resolve, reject) => {
    if (window.L) {
      resolve(window.L);
      return;
    }
    let el = document.querySelector<HTMLScriptElement>('#leaflet-runtime');
    if (!el) {
      el = document.createElement('script');
      el.id = 'leaflet-runtime';
      el.src = '/vendor/leaflet/leaflet.js';
      document.head.appendChild(el);
    }
    el.addEventListener('load', () => resolve(window.L), { once: true });
    el.addEventListener('error', () => reject(new Error('地图组件加载失败')), { once: true });
  });
}
export default function MapView() {
  const [mode, setMode] = useState<MapMode>('PERSONAL'),
    [picked, choose] = useState<MapMarker | undefined>(undefined),
    [mapErr, warn] = useState(''),
    [dialog, open] = useState(false),
    [share, update] = useState<{ ids: string[]; code: string }>(),
    [mapReady, ready] = useState(false);
  const [listing, list] = useState(false);
  const [night, dark] = useState(false),
    [flash, show] = useState<MapMarker>();
  const { rows, refresh } = useFlash();
  const active = (id: string | null) => rows.find((m) => m.entityId === id && live(m));
  const target = useRef<HTMLDivElement>(null),
    mapRef = useRef<any>(null),
    markersRef = useRef<any[]>([]);
  const load = useCallback(
    () => api().then((a) => a.map(mode, mode === 'OVERLAP' ? share : undefined)),
    [mode, share],
  );
  const { data, error, reload } = useResource(load);
  const focus = useRef<string | null>(null);
  useEffect(() => {
    dark(localStorage.getItem('snap:night') === '1');
    focus.current = new URLSearchParams(location.search).get('entity');
    if (focus.current) setMode('PUBLIC');
  }, []);
  useEffect(() => {
    if (mode !== 'OVERLAP' || !share) return;
    const refresh = () => {
      choose(undefined);
      reload();
    };
    const timer = setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [mode, share]);
  useEffect(() => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/vendor/leaflet/leaflet.css';
    link.dataset.leaflet = '1';
    document.head.append(link);
    let gone = false,
      instance: any;
    script()
      .then((L) => {
        if (gone || !target.current) return;
        const map = L.map(target.current, {
          zoomControl: false,
          scrollWheelZoom: true,
          zoomSnap: 0.25,
        }).setView([30.54418, 114.36246], 15);
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        }).addTo(map);
        L.control.zoom({ position: 'bottomright' }).addTo(map);
        mapRef.current = instance = map;
        ready(true);
      })
      .catch((e) => warn(e.message));
    return () => {
      gone = true;
      instance?.remove();
      mapRef.current = null;
      link.remove();
    };
  }, []);
  useEffect(() => {
    if (!mapReady || !mapRef.current) return;
    const L = window.L,
      map = mapRef.current;
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];
    if (!data || data.mode !== mode) return;
    for (const pin of data.markers) {
      const el = document.createElement('button');
      el.className = 'photoPin' + (pin.isOverlapShared ? ' overlapping' : '');
      el.setAttribute('aria-label', pin.title + ' · ' + pin.zoneLabel);
      const im = document.createElement('img');
      im.src = pin.photoMedia.thumbUrl;
      im.alt = '';
      el.append(im);
      if (pin.isOverlapShared) {
        const dot = document.createElement('i');
        dot.textContent = '2';
        el.append(dot);
      }
      const icon = L.divIcon({
        className: 'photoPinWrap',
        html: el,
        iconSize: [63, 72],
        iconAnchor: [31, 58],
      });
      const marker = L.marker([pin.lat, pin.lng], { icon, keyboard: true, title: pin.title }).addTo(map);
      marker.on('click', () => choose(pin));
      marker.snapId = pin.entityId;
      marker.snapEl = el;
      markersRef.current.push(marker);
    }
    if (data.markers.length) {
      const group = L.featureGroup(markersRef.current);
      map.fitBounds(group.getBounds().pad(0.13), {
        maxZoom: 17.5,
        animate: false,
        paddingTopLeft: [42, 190],
        paddingBottomRight: [42, 155],
      });
      const wanted = focus.current;
      const pin = wanted && data.markers.find((p) => p.entityId === wanted);
      if (pin) {
        focus.current = null;
        choose(pin);
        map.setView([pin.lat, pin.lng], 16, { animate: false });
      }
    }
  }, [data, mapReady, mode]);
  useEffect(() => {
    for (const marker of markersRef.current) {
      const el = marker.snapEl as HTMLElement;
      const meet = rows.find((m) => m.entityId === marker.snapId && live(m));
      el.querySelector('.liveLabel')?.remove();
      el.classList.toggle('activeMeet', !!meet);
      if (meet) {
        const badge = document.createElement('span');
        badge.className = 'liveLabel';
        badge.textContent = '闪聚 · ' + progress(meet);
        el.append(badge);
      }
    }
  }, [rows, data, mapReady, mode]);
  function current(p: MapMode) {
    choose(undefined);
    focus.current = null;
    if (p === 'OVERLAP' && !preview) {
      open(true);
      return;
    }
    update(undefined);
    setMode(p);
  }
  function here() {
    if (!navigator.geolocation) {
      warn('此浏览器不支持定位，地图仍可拖动浏览。');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => mapRef.current?.setView([p.coords.latitude, p.coords.longitude], 16),
      () => warn('定位不可用，地图仍可拖动浏览。'),
      { timeout: 6000 },
    );
  }
  return (
    <main className={'mapPage' + (night ? ' afterDark' : '')}>
      <div className="mapCanvas" ref={target} />
      <Top title="遇见地图">
        <button
          className="circle"
          aria-label={night ? '地图切换白天' : '地图切换夜晚'}
          onClick={() => {
            dark(!night);
            localStorage.setItem('snap:night', night ? '0' : '1');
          }}
        >
          {night ? <Sun /> : <Moon />}
        </button>
      </Top>
      {!preview && !picked && (
        <button
          className="mapFlash"
          onClick={() => {
            if (mode !== 'PUBLIC') current('PUBLIC');
            list(true);
          }}
        >
          <Zap size={14} fill="currentColor" />
          {rows.filter(live).length || ''} {mode === 'PUBLIC' && !rows.some(live) ? '发起闪聚' : '此刻闪聚'}
        </button>
      )}
      {listing && (
        <Sheet title="地图上的闪聚" close={() => list(false)}>
          <section className="cardText">
            <h2>此刻闪聚</h2>
            <small>选一个地点参加，或约大家现在碰面。</small>
            {error ? (
              <Loading error={error} retry={reload} />
            ) : data?.mode !== 'PUBLIC' ? (
              <Loading />
            ) : data.markers.length ? (
              [...data.markers]
                .sort((a, b) => Number(!!active(b.entityId)) - Number(!!active(a.entityId)))
                .map((p) => {
                  const m = active(p.entityId);
                  return (
                    <button
                      className="flashChoice"
                      key={p.markerId}
                      onClick={() => {
                        list(false);
                        choose(p);
                        const map = mapRef.current;
                        if (map && !map.getBounds().pad(-0.12).contains([p.lat, p.lng]))
                          map.panTo([p.lat, p.lng]);
                        show(p);
                      }}
                    >
                      <Photo src={p.photoMedia.thumbUrl} />
                      <span>
                        {p.title}
                        <small>{m?.title || p.zoneLabel}</small>
                      </span>
                      <b>{m ? progress(m) : '发起'}</b>
                    </button>
                  );
                })
            ) : (
              <p>还没有带照片的公共档案。</p>
            )}
          </section>
        </Sheet>
      )}
      {flash?.entityId && (
        <FlashSheet id={flash.entityId} name={flash.title} close={() => show(undefined)} changed={refresh} />
      )}
      <div className="mapModes" role="tablist" aria-label="地图范围">
        {(
          [
            ['PERSONAL', '我的照片'],
            ['PUBLIC', '大家的照片'],
            ['OVERLAP', '重叠的偏爱'],
          ] as const
        ).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={mode === id} onClick={() => current(id)}>
            {id === 'PERSONAL' ? <MapIcon /> : id === 'PUBLIC' ? <Layers2 /> : <Users />}
            {label}
          </button>
        ))}
      </div>
      {dialog && (
        <Overlap
          close={() => open(false)}
          compare={(ids, code) => {
            update({ ids, code });
            setMode('OVERLAP');
            open(false);
          }}
        />
      )}
      <button className="mapLocate circle" aria-label="定位我" onClick={here}>
        <LocateFixed />
      </button>
      {mapErr && <div className="mapWarn">{mapErr}</div>}
      {error && (
        <div className="mapWarn">
          {error}
          <button onClick={reload}>重试</button>
        </div>
      )}
      {!data && !error && (
        <div className="mapLoading">
          <Loading />
        </div>
      )}
      {!picked && (
        <p className="mapNote">
          {!data?.markers.length && data
            ? mode === 'PERSONAL'
              ? '暂无带位置的照片，去大家的照片看看'
              : mode === 'PUBLIC'
                ? '暂时没有公开照片'
                : '这次选中的档案还没有交集'
            : mode === 'PERSONAL'
              ? '只有你的照片会出现在这里。'
              : mode === 'PUBLIC'
                ? '点照片，看看它的后来'
                : preview
                  ? '示例交集 · 你和小周'
                  : '双方授权的共同偏爱'}
        </p>
      )}
      <Nav active="map" />
      {picked && (
        <section className="mapPeek">
          <Photo src={picked.photoMedia.thumbUrl} />
          <div>
            <small>{picked.zoneLabel}</small>
            <b>{picked.title}</b>
            {!preview && picked.entityId ? (
              <button className="peekFlash" onClick={() => show(picked)}>
                <Zap size={13} fill="currentColor" />
                {active(picked.entityId) ? '闪聚 · ' + progress(active(picked.entityId)!) : '发起闪聚'}
              </button>
            ) : (
              <small>{picked.isOverlapShared ? '你们都把它留在了地图上' : '一张照片，一次遇见'}</small>
            )}
          </div>
          {picked.entityId ? (
            <Link href={'/e/' + encodeURIComponent(picked.entityId)}>打开档案 →</Link>
          ) : (
            <Link href={'/?open=' + encodeURIComponent(picked.personalEntityId!)}>打开私人原片 →</Link>
          )}
          <button className="mapDismiss" onClick={() => choose(undefined)} aria-label="收起">
            ×
          </button>
        </section>
      )}
    </main>
  );
}

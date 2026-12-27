import { LocateFixed, MapPin, MapPinned } from 'lucide-react';
import Script from 'next/script';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/client/api';
import type { GeoPoint, MapMarker } from '@/contracts/types';
import { Sheet } from '@/ui/common';
type Props = { targetId?: string | null; point: GeoPoint | null; change: (next: GeoPoint | null) => void };

export function SearchLocation({ point, change, targetId }: Props) {
  const [choosing, setChoosing] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState('');
  const gps = useRef(0);
  useEffect(() => () => { gps.current++; }, []);
  function update(next: GeoPoint | null) {
    gps.current++;
    setWaiting(false);
    setError('');
    change(next);
  }
  function locate() {
    if (!navigator.geolocation) return setError('浏览器不支持定位，请在地图上选点。');
    const request = ++gps.current;
    setWaiting(true);
    setError('');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (gps.current !== request) return;
        if (!Number.isFinite(coords.latitude) || !Number.isFinite(coords.longitude) ||
            Math.abs(coords.latitude) > 90 || Math.abs(coords.longitude) > 180) {
          setWaiting(false);
          setError('这个位置无效，请在地图上确认拍摄点。');
          return;
        }
        update({
          lat: coords.latitude, lng: coords.longitude, source: 'GPS', zoneLabel: '拍摄地点',
        });
      },
      () => {
        if (gps.current !== request) return;
        setWaiting(false);
        setError('没有获取到位置，请在地图上选点。');
      },
      { timeout: 8000, enableHighAccuracy: true },
    );
  }
  return (
    <section className="searchLocation">
      <div className="shotHeading">
        <strong>在哪里遇到它的？</strong>
      </div>
      {point ? (
        <button className="basic" onClick={() => update(null)}>
          <MapPin size={16} />{point.source === 'GPS' ? '当前位置' : '手选点位'} · {coordinates(point)} · 移除位置
        </button>
      ) : (
        <>
          <div className="line">
            <button className="basic" disabled={waiting} onClick={locate}>
              <LocateFixed size={16} />{waiting ? '定位中…' : '使用当前位置'}
            </button>
            <button className="basic" onClick={() => {
              gps.current++;
              setWaiting(false);
              setChoosing(true);
            }}><MapPinned size={16} />地图选点</button>
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {choosing && <PointPicker targetId={targetId} close={() => setChoosing(false)} confirm={(point) => {
        setChoosing(false);
        update(point);
      }} />}
    </section>
  );
}

type Position = Pick<GeoPoint, 'lat' | 'lng'>;
export function coordinates(p: Position) {
  return `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`;
}

// 粘贴相机或地图给出的十进制度数，不把空字段当作零，也不猜测经纬顺序。
function parsePosition(value: string): Position | undefined {
  const pair = /^([+-]?\d+(?:\.\d+)?)\s*[,，]\s*([+-]?\d+(?:\.\d+)?)$/.exec(value.trim());
  if (!pair) return;
  const lat = Number(pair[1]), lng = Number(pair[2]);
  if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
}

// Use the same vendored Leaflet runtime and tiles as the map tab.
type MapInstance = {
  fitWorld(): MapInstance;
  getZoom(): number;
  setView(position: Position, zoom: number): void;
  on(event: 'click', cb: (e: { latlng: Position }) => void): void;
  remove(): void;
};
type Layer = { addTo(map: MapInstance): void };
type Leaflet = {
  map(el: HTMLElement, options: { maxZoom: number }): MapInstance;
  tileLayer(url: string, options: { attribution: string; maxZoom: number }): Layer & {
    on(event: 'tileerror', cb: () => void): void;
  };
  circleMarker(p: Position, options: { color: string; fillOpacity: number }): Layer & {
    remove(): void;
  };
};
function PointPicker({ close, confirm, targetId }: { targetId?: string | null; close: () => void; confirm: (point: GeoPoint) => void }) {
  const target = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(() => !!window.L);
  const [error, setError] = useState('');
  const [point, setPoint] = useState<Position>();
  const [landmarks, setLandmarks] = useState<MapMarker[]>([]);
  const [query, search] = useState('');
  const [selected, select] = useState<MapMarker>();
  const mapRef = useRef<MapInstance | null>(null);
  useEffect(() => {
    let active = true;
    api().then(client => client.map('PUBLIC')).then(({ markers }) => {
      if (!active) return;
      setLandmarks(markers.sort((a,b) => Number(b.entityId === targetId) - Number(a.entityId === targetId)));
    }).catch(() => { /* 公开地标只辅助定位，底图仍可独立点选。 */ });
    return () => { active = false; };
  }, [targetId]);
  const matches = landmarks.filter(p => (p.title + p.zoneLabel).includes(query.trim()));
  const pasted = parsePosition(query);
  function landmark(pin: MapMarker) {
    const { lat, lng } = pin;
    select(pin);
    setPoint({ lat, lng });
    mapRef.current?.setView({ lat, lng }, 17);
  }
  useEffect(() => {
    if (!ready || !target.current) return;
    const L = (window as unknown as { L?: Leaflet }).L;
    if (!L) return;
    const map = L.map(target.current, { maxZoom: 19 }).fitWorld();
    mapRef.current = map;
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    });
    tiles.on('tileerror', () => setError('部分底图未能载入。请核实地标后再选点，或改用定位。'));
    tiles.addTo(map);

    map.on('click', ({ latlng }) => {
      const { lat, lng } = latlng;
      if (map.getZoom() < 14) {
        map.setView(latlng, Math.min(map.getZoom() + 4, 16));
        return;
      }
      const position = { lat, lng: ((lng % 360 + 540) % 360) - 180 };
      select(undefined);
      search('');
      setPoint(position);
    });
    return () => { mapRef.current = null; map.remove(); };
  }, [ready]);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !point || !window.L) return;
    const L = window.L as unknown as Leaflet;
    map.setView(point, Math.max(16, map.getZoom()));
    const pin = L.circleMarker(point, { color: '#be502d', fillOpacity: 0.85 });
    pin.addTo(map);
    return () => pin.remove();
  }, [point, ready]);
  return (
    <Sheet title="地图选点" close={close}>
      <div className="cardText">
        <h2>标出相遇的地方</h2>
        <div className="landmarkPicker">
          <input type="search" placeholder={landmarks.length ? '搜公开地标，或粘贴纬度, 经度' : '可粘贴坐标：纬度, 经度'}
            aria-label="搜索公开地标或粘贴坐标" value={query} onChange={e => {
              search(e.target.value);
              select(undefined);
              setPoint(undefined);
            }} onKeyDown={e => {
              if (e.key === 'Enter' && pasted && !e.nativeEvent.isComposing) setPoint(pasted);
            }} />
          {pasted ? <div><button aria-pressed={!!point} onClick={() => setPoint(pasted)}>
            <MapPin size={15} />定位到 {coordinates(pasted)}
          </button></div> : (landmarks.length > 0 || query.trim()) && <div>
            {matches.slice(0, 12).map(pin => <button key={pin.markerId} aria-pressed={pin === selected}
              onClick={() => landmark(pin)}><MapPin size={15} />{pin.title}</button>)}
            {!matches.length && <small>{/[,，]/.test(query) ? '纬度范围 −90 到 90，经度范围 −180 到 180。' : '没找到这个地标，可以直接在地图上选点。'}</small>}
          </div>}
        </div>
        <link rel="stylesheet" href="/vendor/leaflet/leaflet.css" />
        {!ready && <Script src="/vendor/leaflet/leaflet.js" onReady={() => setReady(true)}
          onError={() => setError('地图暂时无法打开，请改用定位。')} />}
        <div className="shotMap" ref={target} aria-label="拍摄地点地图" />
        {error && <p role="alert">{error}</p>}
        <small>{selected ? selected.zoneLabel + '附近 · ' : ''}{point ? coordinates(point) : '点击地图放大到街道，再点一下标记。'}</small>
        <button className="primary" disabled={!point} onClick={() => {
          if (point) confirm({ ...point, source: 'MANUAL_ZONE', zoneLabel: selected?.zoneLabel ?? '拍摄地点' });
        }}>确认拍摄地点</button>
      </div>
    </Sheet>
  );
}

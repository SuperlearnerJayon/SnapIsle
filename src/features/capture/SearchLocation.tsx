import { LocateFixed, MapPin, MapPinned, X } from 'lucide-react';
import Script from 'next/script';
import { useEffect, useRef, useState } from 'react';
import type { GeoPoint } from '@/contracts/types';
import { preview } from '@/client/api';
import { Sheet } from '@/ui/common';
import type { SearchArea } from './lookup';

type Props = {
  enabled: boolean;
  scope: SearchArea;
  change: (next: SearchArea) => void;
  cancel: () => void;
};

export function SearchLocation({ enabled, scope, change, cancel }: Props) {
  const [choosing, setChoosing] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState('');
  const { area, point } = scope;
  const gps = useRef(0);
  useEffect(() => () => { gps.current++; }, []);
  function update(next: SearchArea) {
    gps.current++;
    setWaiting(false);
    setError('');
    change(next);
  }
  function locate() {
    if (!navigator.geolocation) return setError('浏览器不支持定位，可以填片区或在地图选点。');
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
        update({ area: '', point: {
          lat: coords.latitude, lng: coords.longitude, source: 'GPS', zoneLabel: '拍摄地点',
        } });
      },
      () => {
        if (gps.current !== request) return;
        setWaiting(false);
        setError('没有获取到位置。可以填片区、在地图选点，或直接私存。');
      },
      { timeout: 8000, enableHighAccuracy: true },
    );
  }
  return (
    <section className="searchLocation">
      <div className="shotHeading">
        <strong>在哪里遇到它的？</strong>
        <button onClick={cancel}><X size={15} />停止查找</button>
      </div>
      <small>{preview ? '样例演示 · 固定显示两份相似档案，照片不会上传。' : enabled
        ? '填写片区或选点后，自动上传框内裁片和所填位置比对。照片不会公开。'
        : '云端识别未配置。填写片区或选点后，在本机比对最多 32 张公开缩略图，只能找相似画面，照片不上传。'}</small>
      {point ? (
        <button className="basic" onClick={() => update({ area: '', point: null })}>
          <MapPin size={16} />{point.source === 'GPS' ? '当前位置' : '手选点位'} · {coordinates(point)} · 移除位置
        </button>
      ) : (
        <>
          <input aria-label="片区提示" maxLength={120} placeholder="区名、街道或校园" value={area}
            onChange={(e) => update({ area: e.target.value, point: null })} />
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
          <small>片区只用于查找。选旧照时，请以当时的拍摄地为准。</small>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {choosing && <PointPicker close={() => setChoosing(false)} confirm={(point) => {
        setChoosing(false);
        update({ area: '', point });
      }} />}
    </section>
  );
}

type Position = Pick<GeoPoint, 'lat' | 'lng'>;
export function coordinates(p: Position) {
  return `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`;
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
    setLatLng(p: Position): void;
  };
};
function PointPicker({ close, confirm }: { close: () => void; confirm: (point: GeoPoint) => void }) {
  const target = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(() => !!window.L);
  const [error, setError] = useState('');
  const [point, setPoint] = useState<Position>();
  useEffect(() => {
    if (!ready || !target.current) return;
    const L = (window as unknown as { L?: Leaflet }).L;
    if (!L) return;
    const map = L.map(target.current, { maxZoom: 19 }).fitWorld();
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    });
    tiles.on('tileerror', () => setError('部分底图未能载入。请核实地标后再选点，或改用定位。'));
    tiles.addTo(map);
    let marker: ReturnType<Leaflet['circleMarker']> | undefined;
    map.on('click', ({ latlng }) => {
      const { lat, lng } = latlng;
      if (map.getZoom() < 14) {
        map.setView(latlng, Math.min(map.getZoom() + 4, 16));
        return;
      }
      const position = { lat, lng: ((lng % 360 + 540) % 360) - 180 };
      if (!marker) {
        marker = L.circleMarker(latlng, { color: '#be502d', fillOpacity: 0.85 });
        marker.addTo(map);
      } else marker.setLatLng(latlng);
      setPoint(position);
    });
    return () => map.remove();
  }, [ready]);
  return (
    <Sheet title="地图选点" close={close}>
      <div className="cardText">
        <h2>标出相遇的地方</h2>
        <p>轻点地图逐级放大。看到街道后，点一下实际拍摄地点。</p>
        <link rel="stylesheet" href="/vendor/leaflet/leaflet.css" />
        {!ready && <Script src="/vendor/leaflet/leaflet.js" onReady={() => setReady(true)}
          onError={() => setError('地图暂时无法打开，请改用定位或片区查找。')} />}
        <div className="shotMap" ref={target} aria-label="拍摄地点地图" />
        {error && <p role="alert">{error}</p>}
        <small>{point ? coordinates(point) : '尚未选点'}</small>
        <button className="primary" disabled={!point} onClick={() => {
          if (point) confirm({ ...point, source: 'MANUAL_ZONE', zoneLabel: '拍摄地点' });
        }}>确认拍摄地点</button>
      </div>
    </Sheet>
  );
}

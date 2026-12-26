import type { MapMarker } from '@/contracts/types';

// Browser API used from the vendored Leaflet 1.9.4 bundle.
type Coordinates = [number, number];
export type View = { center: Coordinates; zoom: number };
type Layer = { addTo(map: CanvasMap): Layer; remove(): void };
export type CanvasMap = {
  setView(center: Coordinates, zoom: number, options?: { animate: boolean }): CanvasMap;
  fitBounds(points: Coordinates[], options: {
    maxZoom: number; animate: boolean; paddingTopLeft: Coordinates; paddingBottomRight: Coordinates;
  }): void;
  on(event: string, fn: () => void): void;
  remove(): void;
  getCenter(): { lat: number; lng: number };
  getZoom(): number;
  latLngToContainerPoint(point: Coordinates): { x: number; y: number };
  getSize(): { x: number; y: number };
};
type Leaflet = {
  map(el: HTMLElement, options: { zoomControl: boolean; zoomSnap: number; worldCopyJump: boolean }): CanvasMap;
  tileLayer(url: string, options: { attribution: string; maxZoom: number }): Layer & {
    on(event: string, fn: () => void): void;
  };
  control: { zoom(options: { position: string; zoomInTitle: string; zoomOutTitle: string }): Layer };
  divIcon(options: { className: string; html: HTMLElement; iconSize: Coordinates; iconAnchor: Coordinates }): object;
  marker(point: Coordinates, options: { icon: object; keyboard: boolean; zIndexOffset: number }): Layer;
};

declare global {
  interface Window { L?: Leaflet }
}

let pending: Promise<Leaflet> | undefined;
function runtime() {
  if (window.L) return Promise.resolve(window.L);
  if (!pending) pending = new Promise<Leaflet>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = '/vendor/leaflet/leaflet.js';
    script.onload = () => window.L ? resolve(window.L) : reject(new Error('地图组件未就绪'));
    script.onerror = () => reject(new Error('地图组件加载失败'));
    document.head.append(script);
  }).finally(() => { pending = undefined; });
  return pending;
}

export function mountMap(el: HTMLElement, start: View | undefined, events: {
  ready: (map: CanvasMap) => void;
  moved: (view: View) => void;
  dismiss: () => void;
  dragged: () => void;
  failed: (message: string) => void;
}) {
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = '/vendor/leaflet/leaflet.css';
  const css = new Promise<void>((resolve, reject) => {
    style.onload = () => resolve();
    style.onerror = () => reject(new Error('地图样式加载失败'));
  });
  document.head.append(style);
  let stopped = false;
  let instance: CanvasMap | undefined;
  Promise.all([runtime(), css]).then(([L]) => {
    if (stopped) return;
    const map = L.map(el, { zoomControl: false, zoomSnap: 0.25, worldCopyJump: true });
    instance = map;
    // This default view is never used as a user's position or recording location.
    map.setView(start?.center ?? [30.54418, 114.36246], start?.zoom ?? 15);
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    });
    tiles.on('tileerror', () => events.failed('部分底图未加载，可从列表浏览照片'));
    tiles.on('loading', () => events.failed(''));
    tiles.addTo(map);
    L.control.zoom({ position: 'topright', zoomInTitle: '放大', zoomOutTitle: '缩小' }).addTo(map);
    map.on('moveend', () => {
      const {lat, lng} = map.getCenter();
      events.moved({ center: [lat, lng], zoom: map.getZoom() });
    });
    map.on('dragend', events.dragged);
    map.on('click', events.dismiss);
    events.ready(map);
  }).catch((error: Error) => {
    if (!stopped) events.failed(error.message);
  });
  return () => {
    stopped = true;
    style.remove();
    instance?.remove();
  };
}

export const point = (pin: MapMarker): Coordinates => [pin.lat, pin.lng];

export function fit(map: CanvasMap, pins: MapMarker[]) {
  if (!pins.length) return;
  const { y } = map.getSize();
  map.fitBounds(pins.map(point), {
    maxZoom: 17, animate: false,
    paddingTopLeft: [46, Math.min(260, y * 0.48)],
    paddingBottomRight: [84, Math.min(120, y * 0.26)],
  });
}

// Stack nearby photos instead of shifting markers away from the recorded location.
export function groupPins(map: CanvasMap, pins: MapMarker[]) {
  const groups: { x: number; y: number; pins: MapMarker[] }[] = [];
  for (const pin of pins) {
    const { x, y } = map.latLngToContainerPoint(point(pin));
    const match = groups.find(g => Math.abs(g.x - x) < 68 && Math.abs(g.y - y) < 76);
    if (match) match.pins.push(pin);
    else groups.push({ x, y, pins: [pin] });
  }
  return groups;
}

export function place(map: CanvasMap, position: Coordinates, container: HTMLElement, priority: number) {
  const L = window.L!;
  const icon = L.divIcon({ className: 'photoPinWrap', html: container, iconSize: [58, 58], iconAnchor: [29, 63] });
  return L.marker(position, { icon, keyboard: false, zIndexOffset: priority }).addTo(map);
}

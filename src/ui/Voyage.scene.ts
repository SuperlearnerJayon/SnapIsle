import { lightscape, type SkyFrame } from './Lightscape';
import * as T from 'three';
import { miniature, vessel } from '@/features/island/scene/maritime';
import type { Daylight } from '@/features/island/Lighting';

// 五个地方在同一个世界中有固定位置。归岛时由可行走场景接手，地图由 Leaflet 接手。
const berths = {
  island:  { model: 'meadow', x: -10, z: -1, angle: 31, yaw: -13, center: .44, span: 8.5 },
  map:     { model: 'chart', x: -5, z: 2, angle: 68, yaw: 8, center: .44, span: 10 },
  capture: { model: 'lens', x: 0, z: .2, angle: 19, yaw: 13, center: .268, span: 10.2 },
  archive: { model: 'journal', x: 5, z: -2.5, angle: 47, yaw: -11, center: .117, span: 16.7 },
  me:      { model: 'pier', x: 10, z: .3, angle: 23, yaw: 14, center: .12, span: 15 },
  visit:   { model: 'garden', x: 16, z: -3, angle: 28, yaw: -14, center: .45, span: 9 },
} as const;
export type Port = keyof typeof berths;
const skies = {
  day:    { sky: 0xffebc0, sea: 0xf5b27d, sun: 0xffe6ba, fill: 0xfff4dc, foam: 0xfff1cd, sand: 0xffd395 },
  sunset: { sky: 0xffb684, sea: 0xb75d66, sun: 0xffb35e, fill: 0xffdfcd, foam: 0xffd092, sand: 0xe98272 },
  night:  { sky: 0x975c73, sea: 0x453357, sun: 0xffc678, fill: 0xefa7ae, foam: 0xe59a83, sand: 0x875471 },
};

export function coast(canvas: HTMLCanvasElement, context: WebGL2RenderingContext) {
  const renderer = new T.WebGLRenderer({ canvas, context });
  const skyLayer = lightscape(renderer);
  let period: Daylight = 'day';
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-5, 5, 5, -5, .1, 85);
  const fog = new T.Fog(0xffebc0, 31, 51);
  scene.fog = fog;
  scene.background = fog.color;
  const light = new T.HemisphereLight(0xffffff, 0xffcec0, 2.1);
  const sun = new T.DirectionalLight(0xffeed2, 1.8);
  sun.position.set(-4, 8, 6);
  const painted = new T.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const tide = new T.MeshBasicMaterial();
  const sandbar = new T.MeshBasicMaterial();
  const foam = new T.MeshBasicMaterial();
  const sea = new T.Mesh(new T.PlaneGeometry(160, 132), tide);
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -.032;
  scene.add(light, sun, sea);

  const shoal = new T.CircleGeometry(1, 19).rotateX(-Math.PI / 2);
  const ring = new T.RingGeometry(.984, 1, 26).rotateX(-Math.PI / 2);
  for (const { model, x, z } of Object.values(berths)) {
    const island = new T.Mesh(miniature(model), painted);
    island.position.set(x, 0, z);
    const shelf = new T.Mesh(shoal, sandbar);
    shelf.scale.set(2.51, 1, 1.94);
    shelf.position.set(x, -.024, z);
    const edge = new T.Mesh(ring, foam);
    edge.scale.set(2.18, 1, 1.62);
    edge.position.set(x, -.005, z);
    scene.add(island, shelf, edge);
  }
  const fleet = (['sloop', 'trawler', 'ferry', 'sloop', 'trawler'] as const).map((kind, i) => {
    const boat = new T.Group();
    boat.add(new T.Mesh(vessel(kind), painted));
    boat.scale.setScalar(i % 2 ? .36 : .29);
    boat.position.set(i * 5 - 7.6, 0, [2.1, -.8, 2.15, -.7, 2.6][i]);
    boat.rotation.y = i % 2 ? -.33 : 2.84;
    scene.add(boat);
    return boat;
  });
  // 一次绘制海面的碎光。按位置确定分布，切换时间或重绘时不会跳动。
  const sparkle = new T.InstancedMesh(shoal, foam, 890);
  const matrix = new T.Matrix4();
  for (let i = 0; i < sparkle.count; i++) {
    const x = (i * 7.9631) % 48 - 21;
    const z = (i * 13.343) % 28 - 14;
    matrix.makeScale(.04 + .13 * Math.abs(Math.sin(i * 7)), 1, .013 + .012 * Math.abs(Math.sin(i)));
    sparkle.setMatrixAt(i, matrix.setPosition(x, -.015, z));
  }
  scene.add(sparkle);
  function color(time: Daylight) {
    const palette = skies[time];
    fog.color.setHex(palette.sky);
    tide.color.setHex(palette.sea);
    sandbar.color.setHex(palette.sand);
    foam.color.setHex(palette.foam);
    light.color.setHex(palette.fill);
    sun.color.setHex(palette.sun);
    sun.intensity = time === 'night' ? .82 : 1.78;
    light.intensity = time === 'night' ? 1.25 : 2.03;
  }
  function resize() {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    renderer.setSize(innerWidth, innerHeight, false);
  }
  type Frame = Omit<{ [K in keyof typeof berths.island]: number }, 'model'> & SkyFrame;
  const at = (name: Port): Frame => ({ ...berths[name], archive: Number(name === 'archive'), capture: Number(name === 'capture'), me: Number(name === 'me') });
  function render(frame: Frame, seconds: number) {
    const altitude = frame.archive + frame.capture + frame.me;
    if (altitude >= .9999) {
      renderer.clear();
      skyLayer.render(frame, seconds, period);
      return;
    }
    const { x, z, center } = frame;
    const pitch = T.MathUtils.degToRad(frame.angle), yaw = T.MathUtils.degToRad(frame.yaw);
    const aspect = innerWidth / innerHeight;
    const span = Math.max(frame.span, 5.35 / aspect);
    camera.left = -span * aspect / 2;
    camera.right = -camera.left;
    camera.top = span * center;
    camera.bottom = camera.top - span;
    camera.updateProjectionMatrix();
    const reach = 30 * Math.cos(pitch);
    camera.position.set(x + reach * Math.sin(yaw), .74 + 30 * Math.sin(pitch), z + reach * Math.cos(yaw));
    const lift = 13 * altitude * altitude;
    camera.position.y += lift;
    camera.lookAt(x, .74 + lift, z);
    for (const [i, boat] of fleet.entries()) {
      boat.rotation.z = Math.sin(seconds * 1.7 + i) * .067;
      boat.position.x = i * 5 - 7.6 + .29 * Math.sin(seconds * .56 + i);
      boat.position.y = .025 + .028 * Math.sin(seconds * 1.5 + i);
    }
    sparkle.position.x = .08 * Math.sin(seconds);
    sparkle.position.z = .1 * Math.cos(seconds * .84);
    renderer.render(scene, camera);
    if (altitude > 0) skyLayer.render(frame, seconds, period);
  }
  let raf = 0;
  let target: Port | undefined;
  let pose = at('island');
  let start = pose, since = 0, duration = 0, paintedAt = 0;
  function schedule() {
    if (!raf && !document.hidden && target) raf = requestAnimationFrame(draw);
  }
  function draw(now: number) {
    raf = 0;
    if (!target || document.hidden) return;
    const end = at(target);
    const t = duration ? T.MathUtils.clamp((now - since) / duration, 0, 1) : 1;
    const moving = t < 1;
    const live = target === 'archive' || target === 'capture';
    if (moving || duration || !paintedAt || now - paintedAt >= 75) {
      // 过海时升高，抵达时放低。中途改道以已渲染帧为起点。
      const u = t * t * (3 - 2 * t), arch = Math.sin(u * Math.PI);
      const lerp = (a: number, b: number) => a + (b - a) * u;
      pose = moving ? {
        archive: lerp(start.archive, end.archive), capture: lerp(start.capture, end.capture), me: lerp(start.me, end.me),
        x: lerp(start.x, end.x), z: lerp(start.z, end.z) + .45 * arch,
        angle: lerp(start.angle, end.angle) + 9 * arch, yaw: lerp(start.yaw, end.yaw),
        span: lerp(start.span, end.span) + 4.8 * arch, center: lerp(start.center, end.center) + .105 * arch,
      } : end;
      render(pose, now / 1000);
      paintedAt = now;
      if (!moving) {
        duration = 0;
        delete canvas.dataset.flying;
        canvas.dataset.port = target;
      }
    }
    if (moving || live) schedule();
  }
  function arrive(next: Port | undefined, animate: boolean) {
    start = pose;
    since = performance.now();
    duration = animate && next && target && next !== target ? 780 : 0;
    target = next;
    if (duration) canvas.dataset.flying = next;
    else delete canvas.dataset.flying;
    if (!next) delete canvas.dataset.port;
    paintedAt = 0;
    schedule();
  }
  function refresh() { resize(); paintedAt = 0; schedule(); }
  function weather(sky: Daylight) { period = sky; color(sky); paintedAt = 0; schedule(); }
  // Kenney Watercraft Kit 2.1 (CC0)。只加载本地帆船及其色板，离线失败保留原来的纸船。
  let closed = false;
  let releaseBoat: (() => void) | undefined;
  void import('three/addons/loaders/GLTFLoader.js').then(async ({ GLTFLoader }) => {
    if (closed) return;
    const { scene: yacht } = await new GLTFLoader().loadAsync('/models/kenney/boat-sail-a.glb');
    const paints = new Set<T.MeshStandardMaterial>();
    const parts = new Set<T.BufferGeometry>();
    yacht.traverse(part => {
      if (part instanceof T.Mesh) {
        parts.add(part.geometry);
        if (part.material instanceof T.MeshStandardMaterial) paints.add(part.material);
      }
    });
    releaseBoat = () => {
      yacht.removeFromParent();
      for (const geometry of parts) geometry.dispose();
      for (const paint of paints) {
        const map = paint.map;
        map?.image?.close?.();
        map?.dispose();
        paint.dispose();
      }
    };
    if (closed) return releaseBoat();
    yacht.rotation.y = -Math.PI / 2;
    yacht.scale.setScalar(.72);
    const boat = fleet[3];
    yacht.position.y = -.025;
    // 空组沿用同一条航线，避免两个船体叠在一起。
    boat.children[0].visible = false;
    boat.add(yacht);
    canvas.dataset.sail = 'ready';
    paintedAt = 0;
    schedule();
  }).catch(() => { /* 无法读取素材时使用内置帆船 */ });
  function destroy() {
    closed = true;
    cancelAnimationFrame(raf);
    releaseBoat?.();
    delete canvas.dataset.sail;
    const geometries = new Set<T.BufferGeometry>();
    scene.traverse(obj => { if (obj instanceof T.Mesh) geometries.add(obj.geometry); });
    for (const geometry of geometries) geometry.dispose();
    sparkle.dispose();
    for (const material of [tide, painted, sandbar, foam]) material.dispose();
    skyLayer.destroy();
    renderer.dispose();
    delete canvas.dataset.port;
    delete canvas.dataset.flying;
  }
  resize();
  return { arrive, refresh, weather, destroy };
}

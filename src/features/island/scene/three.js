// Procedural terrain and low-poly actors, ported from the team's original island prototype.
import { atmosphere, seaHorizon } from './atmosphere';
import { insideIsland as edge, radiusAt, seaLevel, shore } from './coast';
import { islandScale as scale } from '@/contracts/world';
import { sceneryFor } from '@/contracts/scenery';
import { landmarks } from './landmark';
import { offshore } from './offshore';
import { fleetMarkers } from './markers';
import { layoutFor, angle, presetSites, placementHeight, changedPresets } from './layout';
import * as T from 'three';
let entered = false;
export function createWalk(canvas, slots, onPick, light, { context, world, active: isle, boatMarker, onBoat, arrivalId, onGround }) {
  const themes = {
    meadow: ['#b7cd6f', '#ffc48c', '#f8bf4c'],
    pets: ['#d7d771', '#ffb983', '#ed8159'],
    music: ['#c5c79d', '#eab0a5', '#cf70a0'],
    garden: ['#a4c56a', '#f9c399', '#ef92aa'],
    city: ['#e6cc85', '#f5ae91', '#478fb1'],
  };
  const [grass, water, accent] = themes[isle.theme];
  let editing = false,
    carrying;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const intro = !entered && !reduced;
  const renderer = new T.WebGLRenderer({
    canvas,
    context,
    alpha: false,
    antialias: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false,
  });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.setPixelRatio(Math.min(1.75, devicePixelRatio));
  const { sin, cos, PI, abs, max, min, atan2, hypot } = Math,
    TAU = PI * 2,
    V = T.Vector3,
    C = T.Color,
    clamp = (x, l, h) => max(l, min(h, x));
  let seed = 19031;
  function R() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function range(a, b) {
    return a + (b - a) * R();
  }
  function pick(a) {
    return a[Math.floor(R() * a.length)];
  }
  const scene = new T.Scene(),
    cam = new T.OrthographicCamera(-11, 11, 7, -7, 0.1, 110),
    ray = new T.Raycaster();
  const sky = new T.HemisphereLight('#fff6df', '#eac2aa', 1.63),
    sun = new T.DirectionalLight('#ffedc6', 2.18),
    fill = new T.DirectionalLight('#d1e9fe', 0.65);
  sun.position.set(-9, 16, 7);
  fill.position.set(6, 9, -8);
  scene.add(sky, sun, fill);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -20, right: 20, bottom: -20, top: 20, near: 1, far: 49 });
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.00032;
  sun.shadow.normalBias = 0.012;
  const geo = {},
    solid = new T.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
    glow = new T.MeshBasicMaterial({ color: 0xffda81 }),
    targetList = [],
    anim = [],
    blocks = [],
    allgeo = new Set();
  function group(p, x = 0, y = 0, z = 0, a = 0) {
    let g = new T.Group();
    g.position.set(x, y, z);
    g.rotation.y = a;
    p.add(g);
    return g;
  }
  const land = group(scene), park = group(scene);
  function unit(k, fn) {
    return geo[k] || (geo[k] = fn().toNonIndexed());
  }
  const cube = unit('box', () => new T.BoxGeometry()),
    stone = new T.DodecahedronGeometry(1, 0),
    oct = new T.IcosahedronGeometry(1, 0);
  let matrix = new T.Matrix4(),
    normal = new T.Matrix3(),
    q = new T.Quaternion(),
    v = new V(),
    color = new C(),
    eul = new T.Euler();
  function shape(p, g, c, x, y, z, w, h, d, ax = 0, ay = 0, az = 0) {
    let b = p.batch || (p.batch = { pos: [], nor: [], col: [] });
    matrix.compose(v.set(x, y, z), q.setFromEuler(eul.set(ax, ay, az)), new V(w, h, d));
    normal.getNormalMatrix(matrix);
    color.set(c);
    const P = g.attributes.position,
      N = g.attributes.normal;
    for (let j = 0; j < P.count; j++) {
      v.fromBufferAttribute(P, j).applyMatrix4(matrix);
      b.pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(N, j).applyMatrix3(normal).normalize();
      b.nor.push(v.x, v.y, v.z);
      b.col.push(color.r, color.g, color.b);
    }
  }
  function box(p, c, x, y, z, w, h, d, ay = 0, ax = 0, az = 0) {
    shape(p, cube, c, x, y, z, w, h, d, ax, ay, az);
  }
  function cyl(p, c, x, y, z, r, h, n = 8, k = 1, ax = 0, a = 0) {
    shape(
      p,
      unit('c' + n + '_' + k, () => new T.CylinderGeometry(k, 1, 1, n)),
      c,
      x,
      y,
      z,
      r,
      h,
      r,
      ax,
      a,
    );
  }
  function rock(p, c, x, y, z, w, h, d, t = 0, low = false) {
    shape(p, low ? oct : stone, c, x, y, z, w, h, d, 0.09, t, 0.06);
  }
  function bake(root, shadow = true) {
    root.traverse((g) => {
      if (!g.batch) return;
      const { pos, nor, col } = g.batch,
        gx = new T.BufferGeometry();
      for (const [k, a] of [
        ['position', pos],
        ['normal', nor],
        ['color', col],
      ])
        gx.setAttribute(k, new T.Float32BufferAttribute(a, 3));
      let mesh = new T.Mesh(gx, solid);
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      g.add(mesh);
      allgeo.add(gx);
      delete g.batch;
    });
  }
  function lit(p, x, y, z, w, h, d) {
    let m = new T.Mesh(cube, glow);
    m.position.set(x, y, z);
    m.scale.set(w, h, d);
    p.add(m);
  }
  function hit(p, i, x, y, z, w, h, d) {
    const m = new T.Mesh(cube, new T.MeshBasicMaterial({ visible: false }));
    m.position.set(x, y, z);
    m.scale.set(w, h, d);
    p.add(m);
    m.userData.destination = i;
    targetList.push(m);
    return m;
  }
  const occluders = [];
  function maskFor(g) {
    g.updateMatrixWorld(true);
    let fade = solid.clone(),
      list = [],
      windows = [];
    g.traverse((o) => {
      if (o.isMesh && o.material === solid) list.push(o);
      if (o.isMesh && o.material === glow) windows.push(o);
    });
    fade.transparent = true;
    fade.depthWrite = false;
    const mask = { fade, list, windows, root: g };
    occluders.push(mask);
    return mask;
  }
  const nightLamps = [];
  function lantern(x, y, z, size) {
    let l = new T.PointLight('#ff9b39', 0, size, 1.4);
    l.position.set(x, y, z);
    scene.add(l);
    nightLamps.push(l);
  }
  function block(x, z, w, d = w) {
    blocks.push({ x, z, w, d });
  }
  const green = ['#668e50', '#52865a', '#7eaa56', '#98ba5c', '#aed16b'],
    wood = '#925839',
    bark = '#704535',
    cream = '#fff3d4';
  function shadow(p, x, z, r, b = r) {
    const g = new T.Mesh(
      unit('circ', () => new T.CircleGeometry(1, 14)),
      ao,
    );
    g.rotation.x = -PI / 2;
    g.scale.set(r, b, 1);
    g.position.set(x, 0.026, z);
    p.add(g);
  }
  const ao = new T.MeshBasicMaterial({
    color: '#532840',
    transparent: true,
    opacity: 0.135,
    depthWrite: false,
  });

  const weather = atmosphere(scene, water, { sky, sun, fill, glow, lamps: nightLamps, ao }, light, reduced);

  const scenery = sceneryFor(isle.theme);
  const fleet = offshore(world.islands.filter(other => other.id !== isle.id));
  scene.add(fleet.root);
  anim.push(fleet.update);
  function terr(p, x, z, w, d, height, y, c, style = 0) {
    const f = new T.Shape();
    for (let i = 0; i < shore.segments; i++) {
      let a = (i / shore.segments) * TAU,
        r = style ? 1 + 0.065 * cos(5 * a) + 0.05 * sin(3 * a) : radiusAt(a);
      let xx = cos(a) * r * w,
        zz = sin(a) * r * d;
      if (i === 0) f.moveTo(xx, -zz);
      else f.lineTo(xx, -zz);
    }
    f.closePath();
    let buf = new T.ExtrudeGeometry(f, { depth: height, bevelEnabled: false, steps: 1 });
    shape(p, buf, c, x, y - height, z, 1, 1, 1, -PI / 2);
    buf.dispose();
  }
  const base = group(scene);
  for (const [sc, c, y] of [
    [shore.sand, '#f8dc9c', seaLevel + 0.08],
    [1.055, '#dc996b', -1.21],
    [1.035, '#b67051', -0.84],
    [1.02, '#da8b56', -0.64],
    [1, '#aa753c', -0.28],
    [1.007, grass, 0],
  ])
    terr(base, 0, 0, shore.x * sc, shore.z * sc, sc === shore.sand ? 0.08 : 0.53, y, c);
  for (const [cx, cz, w, d, levels] of scenery.hills) {
    const x = cx * scale, z = cz * scale;
    for (let j = 0; j < levels; j++) {
      const y = (j + 1) * 0.55,
        k = 1 - j * 0.2;
      terr(base, x, z, w * k, d * k, 0.42, y - 0.14, '#ce875b', 1);
      terr(base, x, z, w * k + 0.04, d * k + 0.04, 0.15, y, '#91bc59', 1);
    }
    block(x, z, w, d);
  }
  bake(base);
  const path = group(scene);
  let layerY = 0;
  function road(pts, width) {
    layerY += 0.004;
    let spline = new T.CatmullRomCurve3(pts.map((p) => new V(p[0], 0.009, p[1]))),
      last;
    const P = [],
      steps = Math.round(spline.getLength() * 4);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps,
        a = spline.getPointAt(t),
        v = spline.getTangentAt(t),
        l = new V(-v.z, 0, v.x).multiplyScalar(width * (1 + sin(t * 13) * 0.09 + range(-0.04, 0.04))),
        r = a.clone().add(l),
        s = a.clone().sub(l);
      if (last) for (let o of [last.r, r, s, s, last.s, last.r]) P.push(...o.toArray());
      last = { r, s };
    }
    let g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(P, 3));
    g.computeVertexNormals();
    if (g.attributes.normal.getY(0) < 0) {
      for (let i = 0; i < P.length; i += 9) {
        for (let j = 0; j < 3; j++) [P[i + j], P[i + j + 6]] = [P[i + j + 6], P[i + j]];
      }
      g.setAttribute('position', new T.Float32BufferAttribute(P, 3));
      g.computeVertexNormals();
    }
    shape(path, g, '#edcc91', 0, layerY, 0, 1, 1, 1);
    g.dispose();
    for (let j = 0; j < steps * 1.2; j++) {
      const a = spline.getPointAt(R());
      box(
        path,
        pick(['#ebc583', '#f4d79c', '#dfbc7a']),
        a.x + range(-width, width),
        0.025,
        a.z + range(-width, width),
        range(0.06, 0.32),
        0.005,
        range(0.05, 0.17),
        R() * 0.6,
      );
    }
  }
  for (const { points, width } of scenery.roads) road(points.map(([x, z]) => [x * scale, z * scale]), width);
  function tuft(p, x, z, h, y = 0.01) {
    let c = pick(['#669439', '#91ac3e', '#6b9f43', '#b5cb56']);
    for (let i = -1; i <= 1; i++)
      box(p, c, x + i * 0.064, y + h * 0.37, z + i * 0.018, 0.052, h * (i ? 0.79 : 1), 0.05, 0, 0, -i * 0.44);
  }
  function flowers(p, x, z, hue, y = 0) {
    for (let j = 0; j < 5; j++) {
      let xx = x + range(-0.32, 0.32),
        zz = z + range(-0.25, 0.25),
        h = range(0.18, 0.38);
      box(p, '#638d34', xx, y + h * 0.5, zz, 0.035, h, 0.04);
      box(p, j === 1 ? '#fffdd9' : hue, xx, y + h, zz, 0.135, 0.101, 0.13, 0.24);
      box(p, '#fcb829', xx, y + h + 0.052, zz, 0.063, 0.031, 0.06);
    }
  }
  const foliage = [];
  function bush(p, x, z, r, y = 0) {
    if (!y && (p === land || p === park)) {
      p = group(p);
      foliage.push({ x, z, r, g: p });
    }
    for (let j = 0; j < 4; j++)
      rock(
        p,
        green[j + 1],
        x + r * range(-0.62, 0.62),
        y + r * (0.31 + j * 0.09),
        z + r * range(-0.6, 0.6),
        r * 0.74,
        r * 0.75,
        r * 0.69,
        R(),
        true,
      );
  }
  function pine(p, x, z, h, y = 0) {
    p = group(p, x, y, z);
    anim.push(t => { p.rotation.z = 0.027 * sin(t * 1.48 + x + z); });
    box(p, bark, 0, h * 0.22, 0, 0.17, h * 0.44, 0.17);
    for (let j = 0; j < 3; j++)
      cyl(
        p,
        ['#38765a', '#50965a', '#79ae59'][j],
        0,
        h * (0.42 + j * 0.18),
        0,
        h * (0.28 - j * 0.045),
        h * 0.45,
        7,
        0.088,
        0,
        j * 0.55,
      );
    bake(p);
    maskFor(p);
    return p;
  }
  function fence(p, x, z, count, a = 0, y = 0) {
    for (let t = 0; t <= count * 2; t++) block(x + 0.525 * t * cos(a), z - 0.525 * t * sin(a), 0.157);
    let f = group(p, x, y, z, a);
    for (let j = 0; j <= count; j++) {
      box(f, wood, j * 1.05, 0.39, 0, 0.135, 0.75, 0.14);
      box(f, '#ffd091', j * 1.05, 0.77, 0, 0.149, 0.082, 0.16);
    }
    for (let h of [0.26, 0.57]) box(f, '#b77748', 0.525 * count, h, 0, 1.05 * count, 0.104, 0.088);
  }
  function bench(p, x, z, a) {
    const b = group(p, x, 0, z, a);
    for (let xx of [-0.71, 0.71]) {
      for (let zz of [-0.21, 0.21]) box(b, '#414e50', xx, 0.23, zz, 0.086, 0.46, 0.1);
      box(b, '#414e50', xx, 0.6, -0.27, 0.087, 0.9, 0.07);
    }
    for (let j = 0; j < 3; j++) box(b, '#ca763c', 0, 0.477, j * 0.21 - 0.21, 1.92, 0.09, 0.19);
    for (let j = 0; j < 2; j++) box(b, '#da884b', 0, 0.77 + j * 0.22, -0.26, 1.92, 0.18, 0.08);
    block(x, z, 0.88, 0.42);
  }
  for (let i = 0; i < 820; i++) {
    let x = range(-shore.x, shore.x),
      z = range(-shore.z, shore.z);
    if (!edge(x, z, 0.28)) continue;
    const radius = hypot(x, z);
    box(
      land,
      pick([grass, grass, '#b6d96e', '#aace5d']),
      x,
      0.002,
      z,
      range(0.09, 0.69),
      0.003,
      range(0.14, 0.53),
      R() * 0.12,
    );
    if (i % 4 === 0 && radius > 7.6 && abs(x) > (z > 0 ? 2.1 : 2.9)) tuft(land, x, z, range(0.12, 0.28));
  }

  for (const [x, z, r] of scenery.bushes) bush(land, x * scale, z * scale, r);
  for (const [x, z] of scenery.flowers) flowers(land, x * scale, z * scale, pick([accent, '#fff3dd', '#ffb824']));
  for (const [x, z, count, yaw] of scenery.fences) fence(land, x * scale, z * scale, count, yaw);
  bench(land, scenery.bench[0] * scale, scenery.bench[1] * scale, scenery.bench[2]);
  function lamp(x, z) {
    const post = group(scene);
    cyl(post, '#475354', x, 0.83, z, 0.067, 1.7, 6);
    cyl(post, '#344545', x, 0.14, z, 0.17, 0.28, 6, 0.78);
    box(post, '#40504c', x, 1.7, z, 0.39, 0.092, 0.39);
    lit(post, x, 1.96, z, 0.295, 0.46, 0.295);
    cyl(post, '#354642', x, 2.28, z, 0.39, 0.22, 4, 0.16, 0, PI / 4);
    lantern(x, 1.75, z, 3.65);
    weather.lamp(post, x, 1.96, z, 1.72);
    block(x, z, 0.19);
    bake(post);
    maskFor(post);
  }
  for (const [x, z] of scenery.lamps) lamp(x * scale, z * scale);
  // 几簇礁石沿真实岸线分布，码头前方留出水路。
  for (const a of [0.48, 2.64, 3.88, 5.45]) {
    for (let j = 0; j < 3; j++) {
      const angle = a + j * 0.045, r = radiusAt(angle) * (shore.sand + 0.01 + R() * 0.035);
      const size = range(0.21, 0.57);
      rock(land, '#859495', shore.x * r * cos(angle), seaLevel, shore.z * r * sin(angle), size, size * 0.8, size, R() * PI, true);
    }
  }
  // 码头、通行区域和船都使用同一个局部坐标系，船靠在栈桥尽头。
  const deck = group(land, -4.35 * scale, 0, 10.02 * scale, -0.28);
  deck.updateMatrixWorld();
  const pier = deck.localToWorld(new V(0, 0, 3.05));
  const local = new V();
  function onPier(x, z) {
    deck.worldToLocal(local.set(x, 0, z));
    return abs(local.x) < 0.86 && local.z > -0.55 && local.z < 3.45;
  }
  for (let j = 0; j < 12; j++)
    box(deck, j % 2 ? '#b97644' : '#dc9e5f', 0, 0.04, j * 0.315, 2.48, 0.15, 0.297);
  for (const x of [-1.12, 1.12]) {
    for (const z of [0, 1.6, 3.36]) {
      cyl(deck, wood, x, -0.61, z, 0.124, 2.22, 7);
      cyl(deck, '#ffdc96', x, 0.49, z, 0.128, 0.097, 7);
    }
  }
  const boat = group(deck, 0, seaLevel, 4.86, 1.57);
  for (let j = -5; j <= 5; j++) {
    const beam = 1.65 - 0.048 * j * j;
    box(boat, '#186681', 0, 0.27, j * 0.36, beam, 0.56, 0.37);
    box(boat, '#fff3d7', 0, 0.6, j * 0.36, beam + 0.08, 0.18, 0.37);
    box(boat, '#efa450', 0, 0.7, j * 0.36, beam - 0.22, 0.06, 0.35);
  }
  cyl(boat, bark, 0, 2.34, 0, 0.063, 3.45, 8);
  for (let j = 0; j < 16; j++) {
    const width = 1.69 - j * 0.098;
    box(boat, j === 5 || j === 6 ? '#ef643e' : '#fffae5', 0, 1.02 + j * 0.164, -0.09 - width / 2, 0.095, 0.17, width);
    if (j < 12) box(boat, '#ffc448', 0, 1.02 + j * 0.164, 0.11 + width * 0.38, 0.09, 0.17, width * 0.74);
  }
  box(boat, '#e34d39', 0, 3.91, -0.44, 0.08, 0.32, 0.88);
  hit(boat, { boat: true }, 0, 1.98, 0, 1.98, 4.14, 4.1);
  hit(deck, { pier: true }, 0, 0.05, 1.6, 2.5, 0.36, 3.6);
  anim.push(t => {
    boat.rotation.z = 0.045 * sin(t * 1.56);
    boat.position.y = seaLevel + sin(t * 1.8) * 0.073;
  });
  function landmark(parent, theme, x, z, scale = 1) {
    const g = group(parent, x, 0, z, -0.28);
    g.scale.setScalar(scale);
    const color = themes[theme][2];
    cyl(g, '#be8359', 0, 0.13, 0, 1.48, 0.26, 12);
    cyl(g, cream, 0, 0.3, 0, 1.45, 0.12, 12);
    landmarks[theme]({
      accent: color,
      box: box.bind(null, g), cyl: cyl.bind(null, g), rock: rock.bind(null, g), lit: lit.bind(null, g),
    });
    if (theme === 'meadow') weather.lamp(g, 0, 3.25, 0.42, 3.6);
  }
  // 海岸上的木屋面向环岛小径。中央草地仍留给收藏和角色通行。
  function cottage(x, z, yaw, roof, size, mill = false) {
    const house = group(scene, x, 0, z, yaw);
    house.scale.setScalar(size);
    const wall = '#ffdfa2';
    shadow(house, 0.1, 0.1, 1.88, 1.54);
    box(house, '#a46748', 0, 0.18, 0, 2.88, 0.36, 2.27);
    box(house, wall, 0, 1.17, 0, 2.66, 1.68, 2.08);
    box(house, wood, 0, 2, 0, 2.82, 0.16, 2.22);
    for (let i = 0; i < 5; i++) {
      box(house, roof, 0, 2.16 + i * 0.22, 0, 3.32 - i * 0.5, 0.29, 2.7 - i * 0.4);
    }
    box(house, bark, -0.43, 0.97, 1.06, 0.72, 1.32, 0.09);
    box(house, '#df925d', -0.43, 0.93, 1.12, 0.56, 1.25, 0.06);
    box(house, cream, -0.43, 0.19, 1.28, 1.04, 0.28, 0.48);
    for (const s of [-1, 1]) {
      box(house, wood, s * 1.26, 1.16, 1.04, 0.14, 1.73, 0.14);
      lit(house, s * 1.34, 1.2, 0, 0.04, 0.74, 0.94);
      box(house, wood, s * 1.38, 1.2, 0, 0.09, 0.8, 0.09);
    }
    lit(house, 0.63, 1.23, 1.07, 0.72, 0.69, 0.06);
    box(house, wood, 0.63, 1.22, 1.12, 0.07, 0.76, 0.06);
    box(house, wood, 0.63, 0.85, 1.13, 0.92, 0.11, 0.26);
    weather.lamp(house, 0.63, 1.24, 1.2, 2.8, 0.04);
    if (mill) {
      const rotor = group(house, 0, 2.75, 1.49);
      for (let i = 0; i < 4; i++) {
        const blade = group(rotor);
        blade.rotation.z = i * PI / 2;
        box(blade, bark, 0, 0.94, 0, 0.09, 1.94, 0.09);
        box(blade, cream, 0.21, 1.31, 0, 0.36, 1.28, 0.07);
      }
      rock(rotor, '#ce603d', 0, 0, 0.08, 0.25, 0.25, 0.25);
      anim.push(t => { rotor.rotation.z = 0.65 - t * 0.46; });
    } else {
      box(house, '#a45942', 0.86, 2.84, -0.38, 0.41, 1.12, 0.44);
      box(house, cream, 0.86, 3.41, -0.38, 0.52, 0.17, 0.56);
    }
    bake(house);
    maskFor(house);
    return house;
  }
  const presets = presetSites(isle);
  const editable = new Map();
  for (const site of presets) {
    const { id, x, z, rotationY, index } = site;
    let root, target;
    if (site.kind === 'pine') {
      const height = scenery.pines[index][2];
      root = pine(land, x, z, height, placementHeight(site));
      root.rotation.y = rotationY;
      const width = max(1.45, height * 0.56);
      target = hit(root, { id }, 0, height / 2, 0, width, height, width);
    } else {
      const [, , , roof, size, mill] = scenery.cottages[index];
      root = cottage(x, z, rotationY, roof, size, mill);
      target = hit(root, { id }, 0, 1.6, 0, 3.32, 3.2, 2.7);
    }
    target.visible = false;
    editable.set(id, { site, root, target });
  }
  const lx = 0.24 * scale, lz = -6.75 * scale;
  landmark(land, isle.theme, lx, lz, 1.36);
  block(lx, lz, 1.9);
  bake(path, false);
  bake(land);

  const effects = group(scene);
  function picnic(x, z) {
    const g = group(park, x, 0, z, 0.15);
    foliage.push({ x, z, r: 1.15, g });
    for (let i = 0; i < 7; i++)
      for (let j = 0; j < 5; j++)
        box(
          g,
          i % 2 && j % 2 ? '#db5342' : i % 2 || j % 2 ? '#ff9877' : '#fff1cc',
          (i - 3) * 0.29,
          0.036,
          (j - 2) * 0.29,
          0.29,
          0.023,
          0.29,
        );
    cyl(g, '#a35d37', 0.42, 0.219, -0.19, 0.3, 0.34, 8, 1.18);
    cyl(g, '#f7c56a', 0.42, 0.366, -0.19, 0.373, 0.07);
    for (let i = 0; i < 5; i++)
      rock(
        g,
        i % 2 ? '#d94528' : '#feb436',
        0.42 + 0.17 * cos(i * 1.31),
        0.447,
        -0.19 + 0.16 * sin(i * 1.31),
        0.128,
        0.126,
        0.124,
        i,
        true,
      );
    box(g, '#2f746c', -0.38, 0.112, 0.08, 0.41, 0.096, 0.58, -0.23);
    box(g, '#ffe6b6', -0.38, 0.176, 0.08, 0.37, 0.036, 0.54, -0.23);
  }
  picnic(scenery.picnic[0] * scale, scenery.picnic[1] * scale);
  bake(park);

  const birds = [];
  for (let i = 0; i < 7; i++) {
    let fly = group(effects);
    for (let s of [-1, 1]) {
      let wing = group(fly);
      box(wing, i % 3 ? '#fffcdb' : '#ff9d36', s * 0.084, 0, 0, 0.156, 0.025, 0.165);
      birds.push({ wing, s, i, fly });
    }
  }
  anim.push((t) => {
    for (let { wing, s, i, fly } of birds) {
      wing.rotation.z = s * 0.93 * sin(t * 16 + i);
      if (s < 0) continue;
      fly.position.set(
        sin(i * 9.6) * 5 + 0.83 * sin(t * 0.8 + i),
        0.98 + 0.34 * sin(t * 1.77 + i),
        cos(i * 7.9) * 3 + 0.66 * cos(t * 0.93 + i * 2),
      );
      fly.rotation.y = t * 0.67 + i;
    }
  });
  bake(effects, false);

  const ink = '#37282a',
    snow = '#fff4db';

  function makeHero() {
    const root = group(scene, 0.18, 0, 1.35, -0.65), body = group(root), limbs = [];
    const skin = '#f1ad71',
      hair = '#57372c',
      shirt = '#508c87';
    box(body, shirt, 0, 0.942, 0, 0.685, 0.799, 0.47);
    box(body, '#405264', 0, 0.61, 0, 0.64, 0.194, 0.456);
    const head = group(body, 0, 1.598, 0.02);
    box(head, skin, 0, 0, 0, 0.774, 0.674, 0.674);
    box(head, hair, 0, 0.064, -0.226, 0.845, 0.657, 0.383);
    box(head, hair, 0, 0.28, 0.015, 0.83, 0.246, 0.73);
    for (let s of [-1, 1]) {
      box(head, ink, s * 0.161, -0.027, 0.344, 0.065, 0.113, 0.04);
      box(head, hair, s * 0.362, 0.103, 0, 0.114, 0.334, 0.581);
      const leg = group(body, s * 0.177, 0.64, 0),
        arm = group(body, s * 0.423, 1.23, 0.001);
      box(leg, '#3c5361', 0, -0.24, 0, 0.256, 0.465, 0.313);
      box(leg, '#61382c', 0, -0.51, 0.058, 0.28, 0.206, 0.407);
      box(leg, snow, 0, -0.602, 0.057, 0.293, 0.06, 0.422);
      box(arm, shirt, 0, -0.17, 0, 0.222, 0.355, 0.377);
      box(arm, skin, 0, -0.455, 0, 0.182, 0.242, 0.268);
      box(body, '#873e27', s * 0.247, 1.08, 0.219, 0.084, 0.48, 0.114);
      limbs.push({ g: leg, p: s }, { g: arm, p: -s });
    }
    cyl(head, '#f5bb54', 0, 0.358, 0.045, 0.726, 0.116, 12);
    cyl(head, '#ffcf69', 0, 0.558, 0, 0.491, 0.342, 10, 0.86);
    cyl(head, '#d25432', 0, 0.469, 0, 0.506, 0.121, 10, 0.96);
    box(body, '#c0472f', 0, 0.979, -0.351, 0.686, 0.68, 0.355);
    box(body, '#f06539', 0, 1.18, -0.397, 0.707, 0.29, 0.343);
    box(body, '#ffca63', 0, 1.09, -0.58, 0.1, 0.159, 0.038);
    box(body, '#fff1c8', 0, 1.267, 0, 0.73, 0.129, 0.523);
    shadow(root, 0, 0, 0.49, 0.348);
    bake(root);
    root.scale.setScalar(1.04);
    return { root, body, head, limbs, route: /** @type {{ x: number, z: number }[]} */ ([]), walk: 0, bounce: 0, turn: -0.65, wait: 0 };
  }
  const hero = makeHero();

  const assetLife = new AbortController();
  const { sites, omitted, destination } = layoutFor(
    slots, world.places.filter(p => p.island === isle.id), presets, blocks, edge,
  );
  const actors = new Map(), friends = [];
  const drafts = new Map();
  function trimGarden() {
    const objects = [...editable.values()];
    for (const { x, z, r, g } of foliage) {
      g.visible = !objects.some(({ root, site }) =>
        hypot(x - root.position.x, z - root.position.z) < r + 0.7 * site.radius);
    }
  }
  /** @param {import('@/contracts/types').EntityThreeModelSpec} spec */
  function detailedModel(spec) {
    const mesh = new T.Group();
    for (const p of spec.primitives) {
      if (p.kind === 'lit') {
        const light = new T.Mesh(cube, glow);
        light.position.set(...p.position);
        light.rotation.set(...p.rotation);
        light.scale.set(...p.size);
        mesh.add(light);
      } else {
        const geometry =
          p.kind === 'cyl'
            ? unit(
                'c' + p.segments + '_' + p.topRatio,
                () => new T.CylinderGeometry(p.topRatio, 1, 1, p.segments),
              )
            : p.kind === 'rock'
              ? p.low
                ? oct
                : stone
              : cube;
        /** @type {import('@/contracts/types').Vec3} */
        const dims = p.kind === 'cyl' ? [p.radius, p.height, p.radius] : p.kind === 'rock' ? p.radii : p.size;
        shape(mesh, geometry, p.color, ...p.position, ...dims, ...p.rotation);
      }
    }
    bake(mesh);
    return mesh;
  }
  // Fit once in local coordinates, before adding the root's translation and yaw.
  // Geometry, tap volume and label all inherit the same scale and animation.
  function appearance(mesh, bounds, hitBox, site, length, animation) {
    const size = bounds.getSize(new V());
    const origin = bounds.getCenter(new V()).setY(bounds.min.y);
    const span = max(size.x, size.y, size.z);
    const diameter = hypot(size.x, size.z);
    const scale = min(length / span, (2 * site.radius) / diameter);
    const layer = new T.Group();
    layer.scale.setScalar(scale);
    mesh.position.sub(origin);
    layer.add(mesh);
    return { layer, animation, height: size.y * scale,
      center: hitBox ? new V(...hitBox.center).sub(origin) : new V(0, size.y / 2, 0),
      size: hitBox ? new V(...hitBox.size) : size,
      mask: maskFor(layer),
    };
  }
  // 只加载服务端已校验的实体几何，不创建任何临时造型。
  for (const site of sites.values()) {
    const { slot, id, x, z, rotationY } = site;
    const root = group(scene, x, 0, z, rotationY), body = group(root);
    const spec = slot.model;
    const bounds = new T.Box3(new V(...spec.bounds.min), new V(...spec.bounds.max));
    const pet = slot.kind === 'cat' || slot.kind === 'dog';
    const length = site.radius > 1.5 ? 3.75 : 2.65;
    const current = appearance(detailedModel(spec), bounds, spec.hitBox, site, length, spec.animation);
    current.layer.userData.actorId = id;
    body.add(current.layer);
    const target = hit(current.layer, { id }, 0, 0, 0, 1, 1, 1);
    target.position.copy(current.center);
    target.scale.copy(current.size);
    const actor = { site, root, body, current, length,
      stride: 0, route: [], walk: 0, turn: rotationY, wait: 0, next: range(3, 7), phase: R() * TAU, pulse: 0 };
    shadow(root, 0, 0, min(0.72, site.radius * 0.65), pet ? 0.72 : 0.45);
    actors.set(id, actor);
    editable.set(id, actor);
    if (pet) friends.push(actor);
  }
  trimGarden();
  const cafe = [...actors.values()].find(a => a.site.slot.kind === 'cafe');
  if (cafe) {
    lantern(0, 0, 0, 4.9);
    cafe.root.add(nightLamps.at(-1));
    nightLamps.at(-1).position.set(-0.48, 1.1, 1.38);
  }

  // One sprite texture for every unread update. Do not add a point light per model.
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = glowCanvas.height = 96;
  const brush = glowCanvas.getContext('2d');
  if (!brush) throw Error('无法创建灯光纹理');
  const halo = brush.createRadialGradient(48, 48, 0, 48, 48, 48);
  halo.addColorStop(0, '#ffffef');
  halo.addColorStop(.12, '#ffed95');
  halo.addColorStop(.38, '#ffb73587');
  halo.addColorStop(1, '#ff891000');
  brush.fillStyle = halo;
  brush.fillRect(0, 0, 96, 96);
  const lampMap = new T.CanvasTexture(glowCanvas);
  const lightMat = new T.SpriteMaterial({ map: lampMap, depthWrite: false, transparent: true });
  let glowing = new Set(), hasMail = false, dockAt = 0;
  for (const [id, actor] of actors) {
    const fire = group(actor.root);
    anim.push(() => { fire.visible = glowing.has(id) && !editing; });
    const height = actor.current.height;
    for (let i = 0; i < 6; i++) {
      const spark = new T.Sprite(lightMat);
      fire.add(spark);
      const windowLight = !i && actor.site.slot.kind === 'cafe';
      anim.push(t => {
        if (!fire.visible) return;
        const phase = i * 2.4 + t * .68;
        if (windowLight) spark.position.set(-.4, 1, 1.4);
        else spark.position.set(sin(phase) * 1.16, height * .83 + .44 + .48 * sin(i * 5 + t), cos(phase) * 1.16);
        spark.scale.setScalar((windowLight ? 2.2 : .53) * (.84 + .16 * cos(phase * 3)));
      });
    }
  }
  anim.push(t => {
    // The regular ferry makes the last stretch towards the jetty with a letter.
    const remaining = hasMail && !reduced ? max(0, 1 - (t - dockAt) / 2.4) : 0;
    boat.position.z = 4.86 + 6 * remaining ** 2;
    boat.position.x = 5 * remaining ** 2;
  });

  const step = 0.36 * scale;
  /** @param {{root: T.Group}} [mover] */
  function free(x, z, mover = hero) {
    if (mover === hero && onPier(x, z)) return true;
    if (!edge(x, z, 0.685) || blocks.some(b => abs(x - b.x) < b.w + 0.31 && abs(z - b.z) < b.d + 0.31))
      return false;
    for (const actor of editable.values()) {
      if (mover === actor) continue;
      const p = actor.root.position;
      if (hypot(x - p.x, z - p.z) < actor.site.radius * 0.8 + 0.24) return false;
    }
    return mover === hero || hypot(x - hero.root.position.x, z - hero.root.position.z) > 1.05;
  }
  function route(m, tx, tz) {
    let pos = m.root.position;
    /** @typedef {{x:number,z:number,j:number,k:number,prev:Waypoint|null}} Waypoint */
    /** @type {Waypoint[]} */
    const queue = [{ x: pos.x, z: pos.z, j: 0, k: 0, prev: null }],
      marked = new Set([0]);
    let best = queue[0],
      dist = Infinity;
    for (let n = 0; n < queue.length && n < (m === hero ? 4200 : 240); n++) {
      const b = queue[n],
        r = hypot(tx - b.x, tz - b.z);
      if (r < dist) {
        dist = r;
        best = b;
        if (dist < step * 0.68) break;
      }
      for (const [dx, dz] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ]) {
        let j = b.j + dx,
          k = b.k + dz,
          key = j * 1000 + k;
        if (marked.has(key)) continue;
        const x = pos.x + j * step,
          z = pos.z + k * step;
        if (!free(x, z, m) || (dx * dz && (!free(b.x, z, m) || !free(x, b.z, m)))) continue;
        marked.add(key);
        queue.push({ x, z, j, k, prev: b });
      }
    }
    let res = [],
      a = best;
    while (a.prev) {
      res.unshift({ x: a.x, z: a.z });
      a = a.prev;
    }
    m.route = res;
    return best;
  }

  const arrival = actors.get(arrivalId);
  let landing = arrival && !reduced ? 1.1 : 0;
  let yaw = 0, wantedYaw = 0,
    zoom = intro ? 0.42 : landing ? 0.66 : 1, wantedZoom = arrival ? 1.24 : 1,
    follow = false, lookAtArrival = Boolean(arrival),
    focusAt = new V(0, 0, -0.15),
    pitch = 0.732, targetPitch = 0.732,
    span = 15, baseSpan = 15, first = true, aspect = 1;
  const disk = group(scene);
  for (let i = 0; i < 12; i++)
    box(
      disk,
      '#fff8d4',
      0.29 * sin((i * TAU) / 12),
      0.055,
      0.29 * cos((i * TAU) / 12),
      0.124,
      0.023,
      0.054,
      (i * TAU) / 12,
    );
  bake(disk, false);
  disk.visible = false;

  const defaultPitch = () => aspect < 0.9 ? 0.715 : 0.63;
  const editZoom = () => baseSpan / (scale * max(30, 33 / aspect));
  function fit() {
    const w = max(1, canvas.clientWidth), h = max(1, canvas.clientHeight);
    aspect = w / h;
    renderer.setSize(w, h, false);
    baseSpan = scale * (aspect < 0.83 ? clamp(17.8 / aspect, 27, 39) : max(32, 25 / aspect));
    if (first) pitch = targetPitch = defaultPitch();
    if (editing) wantedZoom = editZoom();
  }
  function nearBoat() {
    const { x, z } = hero.root.position;
    return hypot(x - pier.x, z - pier.z) < 1.38;
  }
  function pickBoat() {
    if (editing) return;
    if (!nearBoat()) return harbor();
    hero.route = [];
    disk.visible = false;
    blur();
    onBoat();
  }
  const updateMarkers = fleetMarkers(boatMarker, boat, hero.head, fleet.islands, renderer, cam, assetLife.signal);
  function harbor() {
    if (editing) return;
    wantedYaw = -0.28;
    targetPitch = 0.76;
    wantedZoom = min(1.55, baseSpan / 15);
    moveTo(pier.x, pier.z);
  }
  const markers = group(scene);
  const rings = [...editable.values()].map(actor => {
    const m = new T.Mesh(
      unit('rim', () => new T.RingGeometry(0.88, 1, 40)),
      new T.MeshBasicMaterial({ color: '#fffeea', side: T.DoubleSide }),
    );
    m.rotation.x = -PI / 2;
    m.scale.setScalar(max(0.78, actor.site.radius));
    markers.add(m);
    return { m, actor };
  });
  markers.visible = false;
  function place(actor, pose) {
    actor.root.position.set(pose.x, placementHeight(pose), pose.z);
    actor.root.rotation.y = pose.rotationY;
    if (actor.body) actor.turn = pose.rotationY;
  }
  let previousView;
  let locked = false, easingHome = false;
  function edit(enabled, accept = false) {
    if (editing === enabled) return;
    blur();
    if (enabled) previousView = { yaw, pitch, zoom, follow, lookAtArrival };
    if (accept) {
      // Commit the exact poses sent to the server, retaining the live meshes and camera.
      for (const [id, pose] of drafts) {
        const site = editable.get(id).site;
        Object.assign(site, pose);
        if ('slot' in site) site.pinned = true;
      }
    }
    locked = false;
    easingHome = !enabled && !reduced;
    editing = markers.visible = enabled;
    landing = affection = 0;
    love.visible = false;
    lookAtArrival = follow = disk.visible = false;
    hero.route = [];
    drafts.clear();
    for (const actor of editable.values()) {
      if (actor.target) actor.target.visible = enabled;
      else actor.route = [];
      place(actor, actor.site);
      if (enabled) drafts.set(actor.site.id, { ...actor.site });
    }
    trimGarden();
    if (enabled) {
      wantedYaw = Math.round(yaw / TAU) * TAU;
      targetPitch = 1.08;
      wantedZoom = editZoom();
    } else {
      ({ yaw: wantedYaw, pitch: targetPitch, zoom: wantedZoom, follow, lookAtArrival } = previousView);
      if (accept && !free(hero.root.position.x, hero.root.position.z)) hero.root.position.set(0.18, 0, 1.35);
    }
    // 减少动态效果时没有镜头过渡，首个点按也要命中新的视角和已复位的摆件。
    if (reduced) {
      cameraStep(0);
      cam.updateMatrixWorld();
      scene.updateMatrixWorld();
    }
  }
  function reset() {
    if (carrying) return;
    if (editing) {
      wantedZoom = editZoom();
      return;
    }
    lookAtArrival = follow = false;
    wantedYaw = 0;
    targetPitch = defaultPitch();
    wantedZoom = 1;
    route(hero, 0.18, 1.35);
    disk.visible = false;
    for (const f of friends) {
      if (!f.site.pinned) route(f, f.site.x, f.site.z);
      f.next = clock + 6;
    }
  }
  function moveTo(x, z) {
    lookAtArrival = false;
    follow = true;
    let d = route(hero, x, z);
    disk.position.set(d.x, 0, d.z);
    disk.visible = hero.route.length > 0;
    if (hero.route.length === 0) hero.bounce = 0.4;
    if (wantedZoom > 1.6) wantedZoom = 1.24;
    for (let a of friends) a.next = clock + 0.34 + R() * 0.55;
  }

  const plumes = [];
  for (let i = 0; i < 14; i++) {
    let o = group(scene);
    box(o, '#fff4cf', 0, 0, 0, 0.095, 0.095, 0.095, 0.3);
    bake(o, false);
    o.visible = false;
    plumes.push({ o, t: 0 });
  }
  let dust = 0;
  const love = group(scene);
  for (let [j, row] of ['0110110', '1111111', '1111111', '0111110', '0011100', '0001000'].entries())
    for (let i = 0; i < 7; i++)
      if (row[i] === '1') box(love, '#ff5039', 0.083 * (i - 3), 0.083 * (5 - j), 0, 0.086, 0.086, 0.12);
  bake(love, false);
  love.visible = false;
  let affection = 0;
  function heart(x, z, y) {
    affection = 1.42;
    love.position.set(x, y, z);
    love.visible = true;
  }
  const glowBug = group(scene);
  for (let i = 0; i < 42; i++) {
    const fly = group(glowBug),
      r = range(1, 8),
      a = R() * TAU;
    lit(fly, 0, 0, 0, 0.058, 0.06, 0.058);
    anim.push((t) => {
      fly.visible = weather.dusk > 0.05;
      if (!fly.visible) return;
      fly.position.set(
        sin(a) * r + 0.44 * sin(0.9 * t + i),
        1.28 + 0.92 * cos(i + t * 0.69),
        cos(a) * r + 0.77 * cos(i * 0.8 + t),
      );
      fly.scale.setScalar(weather.dusk * (0.94 + 0.63 * sin(t * 2.9 + i)));
    });
  }
  let keys = new Set(),
    clock = 0,
    last,
    raf = 0,
    dead = false;

  function update(dt) {
    let hori = Number(keys.has('d')) - Number(keys.has('a')),
      vert = Number(keys.has('s')) - Number(keys.has('w'));
    if (hori || vert) {
      const pos = hero.root.position,
        x = hori * cos(yaw) + vert * sin(yaw),
        z = -hori * sin(yaw) + vert * cos(yaw),
        n = hypot(x, z);
      lookAtArrival = false;
      follow = true;
      disk.visible = false;
      hero.route = free(pos.x + (x * 0.24) / n, pos.z + (z * 0.24) / n)
        ? [{ x: pos.x + (x * 0.24) / n, z: pos.z + (z * 0.24) / n }]
        : [];
    }
    for (const a of people) {
      const pet = 'site' in a, pos = a.root.position;
      const behavior = pet ? a.site.behavior ?? 'NEARBY' : 'STILL';
      const following = behavior === 'FOLLOW' && friends.find(f => (f.site.behavior ?? 'NEARBY') === 'FOLLOW') === a;
      if (pet && behavior !== 'STILL' && !a.site.pinned && !reduced && clock > a.next && !a.route.length) {
        const center = following ? hero.root.position : a.site;
        const direction = range(0, TAU);
        route(a, center.x + 1.95 * cos(direction), center.z + 1.95 * sin(direction));
        a.next = clock + range(3.1, 6.3);
      }
      const go = a.route[0];
      let len = 0;
      if (go) {
        if (pet && !free(go.x, go.z, a)) {
          a.route = [];
          continue;
        }
        const dx = go.x - pos.x,
          dz = go.z - pos.z,
          d = hypot(dx, dz),
          speed = (pet ? 2.29 : 4.28) * dt;
        len = min(d, speed);
        pos.x += (dx * len) / (d || 1);
        pos.z += (dz * len) / (d || 1);
        a.turn = atan2(dx, dz);
        if (d <= speed + 0.0001) a.route.shift();
        if (!a.route.length && !pet) disk.visible = false;
        a.walk += len * (pet ? 5.1 : 4.35);
        if (!pet && clock > dust) {
          const f = plumes.find((u) => u.t <= 0);
          if (f) {
            f.o.position.set(pos.x + 0.2 * (R() - 0.5), 0.105, pos.z + 0.2 * (R() - 0.5));
            f.t = 0.42;
            f.o.visible = true;
          }
          dust = clock + 0.081;
        }
      }
      if (!go && pet && behavior !== 'FOLLOW' && !a.site.pinned && a.wait > 0.3) a.turn = a.site.rotationY;
      a.wait = go ? 0 : a.wait + dt;
      const dr = a.turn - a.root.rotation.y;
      a.root.rotation.y += atan2(sin(dr), cos(dr)) * (1 - Math.exp(-12 * dt));
      const swing = sin(a.walk) * (go ? 1 : Math.exp(-a.wait * 14));
      if (pet) {
        a.stride = abs(swing) * 0.099;
        continue;
      }
      a.bounce = max(0, a.bounce - dt);
      const jump = reduced ? 0 : 0.375 * sin((a.bounce * PI) / 0.52);
      a.body.position.y = jump + abs(swing) * 0.099 + 0.013 * sin(3 * clock);
      a.root.position.y = onPier(pos.x, pos.z) ? 0.115 : 0;
      a.head.rotation.x = 0.038 * sin(clock * 2) - 0.18;
      a.head.rotation.y = 0.145 * sin(clock * 1.6) * (go ? 0.2 : 1);
      for (const { g, p } of a.limbs) g.rotation.x = swing * p * 0.666;
      }
    for (let f of plumes)
      if (f.t > 0) {
        f.t -= dt;
        f.o.visible = f.t > 0;
        f.o.scale.setScalar(max(0.01, f.t * 3));
        f.o.position.y += 0.45 * dt;
      }
    disk.rotation.y += dt * 1.8;
  }
  const people = [hero, ...friends];
  function feedback(dt) {
    if (affection > 0) {
      affection -= dt;
      love.position.y += dt * 0.8;
      love.scale.setScalar(max(0, min(1.2, (1.42 - affection) * 9, affection * 3)));
      love.rotation.y = yaw;
      love.rotation.x = -pitch * 0.69;
      love.visible = affection > 0;
    }

    const falling = landing > 0.352;
    landing = max(0, landing - dt);
    if (falling && landing <= 0.352 && !editing) {
      const { x, z } = arrival.root.position;
      heart(x, z, arrival.current.height + 0.15);
    }
    for (const actor of actors.values()) {
      const { current, body } = actor;
      actor.pulse = max(0, actor.pulse - dt);
      const u = actor === arrival ? landing / 1.1 : 0;
      const drop = max(0, (u - 0.32) / 0.68);
      const bounce = u < 0.32 ? sin(PI * u / 0.32) : 0;
      const tap = sin(PI * actor.pulse / 0.24);
      body.position.y = (editing ? 0 : actor.stride ?? 0) + 2.7 * drop * drop + 0.23 * bounce + 0.18 * tap;
      body.scale.setScalar(1 - 0.36 * drop + 0.05 * tap);
      body.scale.y *= 1 + 0.08 * bounce;
      if (!reduced && !editing) {
        if (current.animation === 'BREATHE') current.layer.scale.y = current.layer.scale.x * (1 + 0.028 * sin(clock * 2));
        if (current.animation === 'SWAY') current.layer.rotation.z = 0.04 * sin(clock * 1.8);
      }
    }
    if (editing) for (const { m, actor } of rings) {
      m.position.copy(actor.root.position);
      m.position.y += 0.085;
      m.material.color.set(carrying?.actor === actor ? carrying.valid ? '#00fff2' : '#ff5438' : '#fffcec');
    }
  }
  function cameraStep(dt) {
    if (carrying) return;
    const approaching = intro && clock < 0.95 && !editing;
    const a = reduced ? 1 : 1 - Math.exp(-dt * (approaching ? 3.2 : easingHome ? 4.8 : 7.2));
    if (easingHome && abs(yaw - wantedYaw) + abs(pitch - targetPitch) + abs(zoom - wantedZoom) < .004) easingHome = false;
    yaw += (wantedYaw - yaw) * a;
    zoom += (wantedZoom - zoom) * a;
    pitch += (targetPitch - pitch) * a;
    span = baseSpan / zoom;
    const subject = lookAtArrival ? arrival : null;
    const look = subject ? subject.root.position.clone() : follow ? hero.root.position.clone()
      : new V(0, 0, editing ? 0 : aspect < 0.83 ? 1.65 : 1.4);
    if (!subject && follow) {
      look.x *= 0.84;
      look.z *= 0.82;
    }
    look.y = subject ? min(1.6, subject.length * 0.46) : 0.55;
    focusAt.lerp(look, first || reduced ? 1 : a);
    cam.position
      .copy(focusAt)
      .add(new V(sin(yaw) * cos(pitch), sin(pitch), cos(yaw) * cos(pitch)).multiplyScalar(42));
    cam.lookAt(focusAt);
    cam.left = (-aspect * span) / 2;
    cam.right = -cam.left;
    cam.top = span / 2;
    cam.bottom = -cam.top;
    cam.updateProjectionMatrix();
    first = false;
  }
  function horizon() {
    return seaHorizon(pitch, yaw, span, focusAt, fleet.farRadius);
  }
  const probe = new T.Raycaster(),
    eye = new V(),
    tmp = new V();

  function keepInSight(dt) {
    cam.updateMatrixWorld();
    eye.set(0, 0, 1).transformDirection(cam.matrixWorld);
    const selected = lookAtArrival ? arrival : null;
    const center = selected?.root.position ?? hero.root.position;
    for (const { fade, list, windows, root } of occluders) {
      if (!root.visible) continue;
      let hide = false;
      const heights = root === selected?.current.layer ? [] : [1.86, 1.13, 0.59];
      for (const h of heights) {
        let point = tmp.copy(center);
        point.y = h;
        probe.set(point.addScaledVector(eye, 36), eye.clone().negate());
        probe.far = 35.8;
        if (probe.intersectObjects(list, false).length) {
          hide = true;
          break;
        }
      }
      fade.opacity += ((hide ? 0.19 : 1) - fade.opacity) * (1 - Math.exp(-(reduced ? 1000 : dt * 11)));
      for (let o of windows) o.visible = fade.opacity > 0.58;
      for (let o of list) o.material = fade.opacity > 0.98 ? solid : fade;
    }
  }

  // Project a real attachment point; a DOM keepsake stays the same size at every zoom.
  let attachment;
  const anchor = new V();
  function projectCard() {
    if (!attachment) return;
    const { el, actor } = attachment;
    anchor.copy(actor.root.position);
    anchor.y += actor.current.height + .28;
    anchor.project(cam);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const x = (anchor.x + 1) * w / 2, y = (1 - anchor.y) * h / 2;
    const left = clamp(x, 118, w - 118);
    el.style.left = left + 'px';
    el.style.top = clamp(y, min(222, h - 105), h - 105) + 'px';
    el.style.setProperty('--tip', clamp(x - left, -84, 84) + 'px');
  }
  function loop(t) {
    if (dead || document.hidden) return;
    raf = requestAnimationFrame(loop);
    // 减少动态效果时，静止画面只需低频更新异步贴图。操作时保留响应速度。
    const resting = reduced && !first && !active.size && !keys.size && !hero.route.length &&
      !carrying && !disk.visible && zoom === wantedZoom && pitch === targetPitch && yaw === wantedYaw;
    if (last && t - last < (resting ? 160 : 1000 / 45)) return;
    const dt = min(0.065, (t - (last ?? t)) / 1000);
    last = t;
    if (!reduced) clock += dt;
    if (!editing) {
      update(dt);
    }
    for (const fn of anim) fn(clock);
    feedback(dt);
    cameraStep(dt);
    const atPier = !editing && nearBoat();
    if (canvas.dataset.atPier !== String(atPier)) canvas.dataset.atPier = String(atPier);
    weather.update(dt, clock, aspect, horizon(), yaw, pitch, span, focusAt);
    scene.updateMatrixWorld();
    keepInSight(dt);
    updateMarkers(atPier, zoom, editing);
    projectCard();
    renderer.render(scene, cam);
    if (!canvas.dataset.rendered) canvas.dataset.rendered = 'true';
  }
  const plane = new T.Plane(new V(0, 1, 0), 0);
  function cast(e) {
    const rect = canvas.getBoundingClientRect();
    ray.setFromCamera(new T.Vector2(
      (2 * (e.clientX - rect.left)) / rect.width - 1,
      1 - (2 * (e.clientY - rect.top)) / rect.height,
    ), cam);
    const near = ray.intersectObjects(targetList, false).find(hit => hit.object.visible);
    return { hit: near?.object.userData.destination, point: ray.ray.intersectPlane(plane, new V()) };
  }
  const active = new Map();
  let drag, origin;
  let boatTap = false;
  const gap = () => {
    const [a, b] = active.values();
    return hypot(a.x - b.x, a.y - b.y);
  };
  function drop(cancel) {
    if (!carrying) return;
    const { actor, draft } = carrying;
    if (!cancel && carrying.valid) {
      if (drag.skip) {
        draft.x = actor.root.position.x;
        draft.z = actor.root.position.z;
      } else draft.rotationY = angle(draft.rotationY + PI / 4);
      if (!reduced && actor.body) actor.pulse = 0.16;
    }
    place(actor, draft);
    trimGarden();
    carrying = null;
  }
  function blur() {
    boatTap = false;
    drop(true);
    keys.clear();
    const pointers = [...active.keys()];
    active.clear();
    for (const id of pointers) if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    origin = drag = null;
    canvas.style.cursor = 'grab';
  }
  function zoomBy(value) {
    if (!carrying) wantedZoom = clamp(value, min(0.28, editZoom()), 2.34);
  }
  function outsidePointer(e) {
    if (active.size && e.target !== canvas) blur();
  }
  canvas.onpointerdown = e => {
    boatTap = false;
    if (locked || e.button > 0) return;
    easingHome = false;
    canvas.setPointerCapture(e.pointerId);
    active.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (active.size > 1) {
      drop(true);
      drag.skip = true;
      origin = { gap: gap(), zoom: wantedZoom };
      return;
    }
    drag = { x: e.clientX, y: e.clientY, angle: wantedYaw, pitch: targetPitch, skip: false };
    if (!editing) return;
    const { hit, point } = cast(e);
    const actor = editable.get(hit?.id);
    if (actor && point) {
      carrying = { actor, draft: drafts.get(hit.id), offset: actor.root.position.clone().sub(point), valid: true };
      canvas.style.cursor = 'grabbing';
    }
  };
  canvas.onpointermove = e => {
    if (!active.has(e.pointerId)) {
      if (e.pointerType === 'mouse') canvas.style.cursor = cast(e).hit ? 'pointer' : 'grab';
      return;
    }
    active.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (active.size >= 2) {
      if (editing) return;
      zoomBy(origin.zoom * gap() / max(1, origin.gap));
      return;
    }
    if (origin) return;
    const x = e.clientX - drag.x, y = e.clientY - drag.y;
    if (hypot(x, y) > 6) drag.skip = true;
    if (!drag.skip) return;
    if (carrying) {
      const { point } = cast(e);
      const { actor, draft, offset } = carrying;
      const target = point && destination(draft, point.add(offset), drafts.values());
      carrying.valid = Boolean(target);
      if (point) {
        const p = target ?? point;
        actor.root.position.set(p.x, (target?.y ?? 0) + 0.33, p.z);
      }
    } else if (!editing) {
      canvas.style.cursor = 'grabbing';
      wantedYaw = drag.angle - x * 0.008;
      targetPitch = clamp(drag.pitch + y * 0.004, 0.4, 1.54);
    }
  };
  canvas.onpointerup = e => {
    if (!active.has(e.pointerId)) return;
    canvas.onpointermove(e);
    active.delete(e.pointerId);
    if (active.size) return;
    origin = null;
    canvas.style.cursor = 'grab';
    if (carrying) return drop(false);
    if (drag.skip || editing) return;
    const { hit, point } = cast(e);
    if (hit?.boat) {
      boatTap = true;
      return;
    }
    if (hit?.pier) return harbor();
    if (hit) {
      const picked = actors.get(hit.id);
      if (picked && !reduced) picked.pulse = .2;
      onPick(hit.id);
    } else if (point) {
      onGround?.();
      moveTo(point.x, point.z);
    }
  };
  // 等本次点按的 click 到达画布再打开航线，避免触屏补发的 click 落在弹窗选项上。
  canvas.onclick = () => {
    if (!boatTap) return;
    boatTap = false;
    pickBoat();
  };
  canvas.onpointercancel = canvas.onlostpointercapture = e => {
    if (active.has(e.pointerId)) blur();
  };
  canvas.onwheel = e => {
    e.preventDefault();
    zoomBy(wantedZoom * Math.exp(-e.deltaY * 0.0017));
  };
  function key(e) {
    if (document.querySelector('dialog[open]') || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) {
      keys.clear();
      return;
    }
    if (e.key === 'Escape' && e.type === 'keydown' && !e.defaultPrevented) {
      blur();
      return;
    }
    if (editing) return;
    const k = { ArrowLeft: 'a', ArrowDown: 's', ArrowRight: 'd', ArrowUp: 'w' }[e.key] || e.key.toLowerCase();
    if (!['w', 'a', 's', 'd'].includes(k)) return;
    e.preventDefault();
    if (e.type === 'keydown') {
      keys.add(k);
    } else keys.delete(k);
  }
  function visibility() {
    blur();
    cancelAnimationFrame(raf);
    last = undefined;
    if (!document.hidden) loop(performance.now());
  }
  const resize = new ResizeObserver(fit);
  resize.observe(canvas);
  const { signal } = assetLife;
  boatMarker.addEventListener('click', pickBoat, { signal });
  window.addEventListener('keydown', key, { signal });
  window.addEventListener('keyup', key, { signal });
  window.addEventListener('blur', blur, { signal });
  window.addEventListener('pointerdown', outsidePointer, { capture: true, signal });
  document.addEventListener('visibilitychange', visibility, { signal });
  function destroy() {
    if (dead) return;
    dead = true;
    blur();
    for (const { m } of rings) m.material.dispose();
    assetLife.abort();
    cancelAnimationFrame(raf);
    resize.disconnect();
    for (let g of [...allgeo, ...Object.values(geo), oct, stone]) g.dispose();
    for (let m of [solid, glow, ao, ...targetList.map((o) => o.material)]) m.dispose();
    for (let obj of occluders) obj.fade.dispose();
    lampMap.dispose();
    lightMat.dispose();
    weather.dispose();
    fleet.dispose();
    sun.shadow.dispose();
    canvas.onclick =
      canvas.onpointerdown =
      canvas.onpointermove =
      canvas.onpointerup =
      canvas.onpointercancel =
      canvas.onlostpointercapture =
      canvas.onwheel =
        null;
    renderer.dispose();
    canvas.style.cursor = '';
    renderer.forceContextLoss();
  }
  try {
    fit();
    weather.update(Infinity, 0, aspect, horizon(), yaw, pitch, span, focusAt);
    loop(performance.now());
    entered = true;
  } catch (error) {
    destroy();
    throw error;
  }
  return {
    edit, day: weather.day, reset, destroy,
    lock(value) { if (value) blur(); locked = value; },
    attach(id, el) {
      const actor = actors.get(id);
      attachment = actor && el ? { actor, el } : undefined;
      projectCard();
    },
    zoomByRatio(ratio) { zoomBy(wantedZoom * ratio); },
    illuminate(ids, mail) {
      glowing = new Set(ids);
      if (mail && !hasMail) dockAt = clock;
      hasMail = mail;
    },
    positions: () => [...sites.values()].map(site => {
      const { id, x, z, rotationY, behavior } = drafts.get(site.id) ?? site;
      return { id, x, z, rotationY, behavior };
    }),
    presets: () => changedPresets(editing ? drafts.values() : presets),
    omitted: () => [...omitted],
  };
}

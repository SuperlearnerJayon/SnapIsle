// Procedural terrain and low-poly actors, ported from the team's original island prototype.
import { atmosphere } from './atmosphere';
import { watchModels } from './public';
import { loadKeepsake } from './keepsake';
import { layoutFor, angle } from './layout';
import { tintedModel } from './model';
import { buildModel } from '@/shared/island-model';
import * as T from 'three';
let entered = false;
export function createWalk(canvas, slots, onPick, onBlank, light, { context, world, active: isle, visit, arrivalId }) {
  const themes = {
    meadow: ['#9bcd76', '#50c8cb', '#f8bf4c'],
    pets: ['#c2d874', '#59c6c9', '#ed8159'],
    music: ['#a9c9ae', '#659ece', '#cf70a0'],
    garden: ['#8fcc77', '#48c7b9', '#ef92aa'],
    city: ['#cfce8b', '#62b6bc', '#478fb1'],
  };
  const [grass, water, accent] = themes[isle.theme];
  let editing = false,
    wide = false,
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
  Object.assign(sun.shadow.camera, { left: -16, right: 16, bottom: -16, top: 16, near: 1, far: 49 });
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

  function coast(radius, a) {
    return (1 + 0.035 * cos(7 * a) + 0.023 * sin(9 * a + 1) + 0.041 * sin(4 * a)) * radius;
  }
  function edge(x, z, m = 0.6) {
    let a = atan2(z / 12.4, x / 15.4);
    return hypot(x / 15.4, z / 12.4) < coast(1, a) - m * 0.105;
  }
  function terr(p, x, z, w, d, height, y, c, style = 0) {
    const f = new T.Shape();
    for (let i = 0; i < 80; i++) {
      let a = (i / 80) * TAU,
        r = style ? 1 + 0.065 * cos(5 * a) + 0.05 * sin(3 * a) : coast(1, a);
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
    [1.22, '#65d8d0', -1.73],
    [1.14, '#86e5d6', -1.72],
    [1.104, '#e0fbe1', -1.71],
    [1.088, '#f8dc9c', -1.68],
    [1.055, '#dc996b', -1.21],
    [1.035, '#b67051', -0.84],
    [1.02, '#da8b56', -0.64],
    [1, '#aa753c', -0.28],
    [1.007, grass, 0],
  ])
    terr(base, 0, 0, 15.4 * sc, 12.4 * sc, 0.53, y, c);
  for (const [x, z, w, d] of [
    [-8.35, -3.5, 2.4, 2.75],
    [8, -4, 2.45, 3.1],
    [-4, -7.6, 3, 1.24],
    [5, 6.5, 1.65, 1.16],
  ]) {
    let levels = z > 0 ? 1 : 3;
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
  road(
    [
      [-4.5, 10.5],
      [-3.3, 8.31],
      [-2, 5.9],
      [0.7, 3.1],
      [0.1, 0.6],
      [-1.7, -1.6],
      [-1.1, -3.8],
      [0.22, -6.4],
    ],
    1.19,
  );
  road(
    [
      [-1, -0.3],
      [1, 0.05],
      [2.6, -0.43],
      [3.45, -2.6],
    ],
    0.88,
  );
  road(
    [
      [-1.6, -1.7],
      [-3.9, -1.1],
      [-6, 0.4],
      [-8.4, 2.08],
    ],
    0.73,
  );
  road([[-8.4, 2.08], [-9.81, 3.72], [-10.85, 4.36]], 0.74);
  road([[-3.3, 8.31], [-0.48, 7.84], [1.3, 8.66], [2.41, 10.25]], 0.61);
  road([[2.6, -0.43], [5.63, -0.41], [8.4, -1.16], [10.94, 0.68], [10.05, 4.86]], 0.81);
  road([[0.22, -6.4], [-0.5, -8.28], [-1.92, -9.1]], 0.87);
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
  for (let i = 0; i < 1290; i++) {
    let x = range(-15.4, 15.4),
      z = range(-12.4, 12.4);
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
    if (i % 4 === 0 && radius > 2.5 && abs(x) > (z > 0 ? 2.1 : 2.9)) tuft(land, x, z, range(0.12, 0.28));
  }
  for (let [x, z, y, h] of [
    [-8.5, -3.6, 1.65, 3.15],
    [-7.43, -3.3, 1.65, 2.2],
    [8.1, -4.16, 1.65, 3.12],
    [8.7, -3.11, 1.65, 2.74],
    [7.44, -4.75, 1.65, 1.92],
    [-4.73, -7.55, 1.65, 2.34],
    [-3.65, -7.68, 1.65, 1.7],
    [-4.74, -9.65, 0, 2.45],
    [4.1, -8.58, 0, 2.83],
    [3.3, -9.62, 0, 1.68],
    [-5.69, 6.26, 0, 2.32],
    [5.3, 6.57, 0.55, 2.21],
    [-9, 0.4, 0, 2.46],
    [-9.9, 0.89, 0, 1.62],
    [9.8, 0.3, 0, 2.28],
    [-7, 5.75, 0, 1.5],
    [7.4, 4.2, 0, 1.7],
    [6.95, 5.14, 0, 2.63],
  ]) {
    pine(land, x, z, h, y);
    if (!y) block(x, z, 0.31);
  }
  for (let i = 0; i < 42; i++) {
    let a = range(0, TAU),
      x = 14.4 * cos(a),
      z = 11.37 * sin(a);
    if (abs(x) < 1.92 || abs(z) < 1.35 || !edge(x, z, 0.6)) continue;
    bush(land, x, z, range(0.32, 0.77));
  }
  for (let [x, z, r, y = 0] of [
    [-5, 3, 0.75],
    [-5.76, 2.6, 0.54],
    [-4.55, 3.3, 0.4],
    [4.54, 2.35, 0.45],
    [5, 2.53, 0.62],
    [6.04, 2.57, 0.46],
    [-2.69, 5.82, 0.48],
    [4.82, 6.72, 0.53, 0.55],
    [-2.75, -5.52, 0.69],
    [2, -5.71, 0.56],
    [-8, -0.95, 0.72],
    [8, 0.46, 0.62],
    [-4.42, -4.76, 0.6],
  ])
    bush(land, x, z, r, y);
  for (let [x, z] of [
    [-3.8, 2.75],
    [-4.7, 3.6],
    [2.37, 3.47],
    [5.2, 2.92],
    [-1.7, 5.3],
    [-2.6, -3.76],
    [1.62, -2.4],
    [4, 1.58],
    [7.54, -0.63],
    [-5, -0.3],
    [0.25, 6.4],
    [-6.47, 2.3],
    [3.17, 5.65],
  ])
    flowers(land, x, z, pick(['#ff8467', '#f6a6ba', '#fff3dd', '#ffb824']));
  fence(land, -7.56, 2.2, 3, -0.22);
  fence(land, 4.5, 2.26, 4, 0.24);
  fence(land, -0.5, 6.3, 3, 0.22);
  fence(land, -4.05, -5.38, 2, 0.2);
  fence(land, 2.45, -6.32, 2, -0.06);
  bench(land, -4.8, -0.25, 0.56);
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
  lamp(-3.66, 0.27);
  lamp(5.58, 1.4);
  lamp(1.37, -4.25);
  lamp(-0.31, 5.87);
  for (let j = 0; j < 28; j++) {
    let a = (TAU * j) / 28,
      x = 16.6 * cos(a),
      z = 13.7 * sin(a);
    rock(land, '#97a098', x, -1.54, z, 0.52, 0.44, 0.56, R() * 3, true);
  }
  const deck = group(land, -4.35, 0, 10.02, -0.48);
  for (let j = 0; j < 11; j++)
    box(deck, j % 2 ? '#c4864e' : '#d69758', 0, 0.079, j * 0.315, 2.48, 0.15, 0.297);
  for (let x of [-1.12, 1.12])
    for (let j of [0, 1.6, 3.1]) {
      cyl(deck, wood, x, -0.61, j, 0.124, 2.22, 7);
      cyl(deck, '#ffdc96', x, 0.49, j, 0.128, 0.097, 7);
    }
  const boat = group(land, 4.17, -1.64, 13.72, -0.67);
  for (let j = -2; j <= 2; j++) {
    box(boat, '#d7684b', 0, 0.23, j * 0.37, 1.02 - j * j * 0.121, 0.39, 0.41);
    box(boat, '#ffdf9c', 0, 0.423, j * 0.37, 1.04 - j * j * 0.121, 0.101, 0.41);
  }
  box(boat, bark, 0, 1.22, 0, 0.064, 1.68, 0.061);
  for (let j = 0; j < 8; j++)
    box(boat, '#fff3d7', 0, 0.79 + j * 0.15, -0.49 + j * 0.06, 0.077, 0.156, 0.87 - 0.113 * j);
  anim.push((t) => {
    boat.rotation.z = 0.076 * sin(t * 1.56);
    boat.position.y = -1.67 + sin(t * 1.8) * 0.073;
  });
  bush(land, -7.97, 2.02, 0.88);
  bush(land, -8.3, 2.45, 0.71);
  flowers(land, -7.47, 2.31, '#fffaf2');
  for (let j = 0; j < 4; j++) {
    block(1.6 + j * 0.68, -7.76 + j * 0.27, 0.38);
    let g = group(land, 1.6 + j * 0.68, 0, -7.76 + j * 0.27);
    rock(g, '#a7ad89', 0, 0.24, 0, 0.52, 0.48, 0.56, j, true);
  }
  function landmark(parent, theme, x, z, scale = 1) {
    const g = group(parent, x, 0, z, -0.28);
    g.scale.setScalar(scale);
    const color = themes[theme][2];
    cyl(g, '#be8359', 0, 0.13, 0, 1.48, 0.26, 12);
    cyl(g, cream, 0, 0.3, 0, 1.45, 0.12, 12);
    if (theme === 'music') {
      const disc = group(g, 0, 1.68, 0);
      disc.rotation.x = PI / 2;
      for (const [r, y, c] of [
        [1.38, 0, '#37303f'],
        [1.2, 0.04, '#51485b'],
        [1.02, 0.08, '#292534'],
        [0.52, 0.12, color],
        [0.13, 0.16, cream],
      ])
        cyl(disc, c, 0, y, 0, r, 0.08, 32);
    } else if (theme === 'city') {
      for (const [x, h, c] of [
        [-0.72, 2.4, '#dc8160'],
        [0, 3.7, color],
        [0.72, 1.7, '#fab456'],
      ]) {
        box(g, c, x, h / 2 + 0.36, 0, 0.7, h, 1);
        for (let i = 0.66; i < h + 0.18; i += 0.49) lit(g, x, i, 0.51, 0.37, 0.22, 0.04);
      }
    } else if (theme === 'pets') {
      box(g, '#db985c', 0, 1.19, 0, 1.88, 1.66, 1.57);
      for (const s of [-1, 1]) box(g, color, s * 0.58, 2.3, 0, 1.54, 0.24, 2.04, 0, 0, -s * 0.62);
      box(g, bark, 0, 0.94, 0.79, 1, 1.2, 0.06);
      for (let s of [-1, 1]) box(g, cream, s * 0.66, 0.87, 1.05, 0.3, 0.28, 0.32);
      box(g, cream, 0, 0.88, 1.05, 1.3, 0.17, 0.17);
    } else if (theme === 'garden') {
      cyl(g, '#547743', 0, 1.42, 0, 0.13, 2.2);
      for (let j = 0; j < 8; j++)
        rock(g, color, 0.7 * sin((j * PI) / 4), 2.39 + 0.7 * cos((j * PI) / 4), 0, 0.48, 0.48, 0.35, j);
      rock(g, '#ffcf55', 0, 2.4, 0.26, 0.56, 0.56, 0.36);
    } else {
      cyl(g, cream, 0, 1.7, 0, 0.84, 2.7, 10, 0.7);
      cyl(g, '#cc543e', 0, 1.55, 0, 0.75, 0.6, 10, 0.94);
      lit(g, 0, 3.25, 0, 0.8, 0.62, 0.8);
      weather.lamp(g, 0, 3.25, 0.42, 3.6);
      for (const s of [-1, 1]) cyl(g, bark, s * 0.45, 3.25, 0.4, 0.05, 0.7, 6);
      box(g, bark, 0, 0.84, 0.8, 0.51, 0.96, 0.1);
      cyl(g, bark, 0, 2.91, 0, 1.01, 0.12, 10);
      cyl(g, '#bf5135', 0, 3.77, 0, 0.94, 0.52, 10, 0.15);
    }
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
    block(x, z, 1.6 * size, 1.44 * size);
  }
  cottage(-11.54, 2.85, 0.68, '#bd5240', 1.13, true);
  cottage(10.85, 3.66, -0.64, '#397e7b', 1.1);
  cottage(3.26, 9.09, -0.42, '#da6641', 0.92);
  cottage(-2.44, -10.16, 0.4, '#548887', 0.88);
  for (const [x, z, h] of [
    [-13.56, -1.35, 3.55], [-12.43, -2.28, 2.42], [-11.2, -5.39, 3.4],
    [12.2, -2.84, 3.74], [13.47, -1.56, 2.62], [10.33, -7.16, 3.36],
    [-9.1, 6.63, 3.62], [-8.25, 7.97, 2.21], [-1.07, 9.46, 2.5],
    [0.02, 10.44, 1.74], [7.95, 8.43, 3.24], [8.94, 7.58, 2.27], [2.19, -10.29, 2.94],
  ]) {
    pine(land, x, z, h);
    block(x, z, 0.4);
    bush(land, x - 0.54, z + 0.58, 0.8);
    flowers(land, x + 0.5, z + 0.7, accent);
  }
  const lx = 0.24, lz = -6.75;
  landmark(land, isle.theme, lx, lz, 1.36);
  block(lx, lz, 1.9);
  for (let s of [-1, 1]) {
    for (let j = 0; j < 7; j++) {
      const x = s * (2.13 + 0.32 * sin(j)),
        z = j * 0.48 - 5.42;
      if (isle.theme === 'garden') flowers(land, x, z, j % 2 ? accent : '#ffda6a');
      if (isle.theme === 'music') {
        const h = 0.4 + sin(j * 1.55) * 0.24;
        box(land, j % 2 ? '#9b84d4' : accent, x, h * 0.5, z, 0.24, h, 0.26);
        lit(land, x, h, z, 0.24, 0.06, 0.26);
      }
      if (isle.theme === 'pets' && j % 2 === 0) {
        const g = group(land, s * 1.37, 0.041, z, s * 0.3);
        cyl(g, '#ce9354', 0, 0, 0, 0.139, 0.012, 10);
        for (const x of [-1, 0, 1]) cyl(g, '#ce9354', x * 0.131, 0, -0.21 + 0.04 * abs(x), 0.056, 0.012, 8);
      }
      if (isle.theme === 'city') box(land, '#fbf2da', s * 0.75, 0.032, z, 0.14, 0.018, 0.26);
    }
  }
  // Neighbour route convention: the first three islands form a triangle; later islands
  // extend a chain from the third. Local geometry stays crisp, while bridges are pickable.
  const currentIndex = world.islands.findIndex(i => i.id === isle.id);
  const neighbours = [];
  const labels = [];
  function destination(index, x, z) {
    const info = world.islands[index];
    if (!info) return;
    const [turf, , hue] = themes[info.theme];
    const g = group(land, x, 0, z);
    const node = { id: info.id, x, z, rx: 8.8, rz: 7.48 };
    neighbours.push(node);
    for (const [radius, height, level, color] of [
      [10.51, 0.1, -1.73, '#65d8d0'], [9.96, 0.1, -1.72, '#86e5d6'], [9.61, 0.1, -1.71, cream],
      [9.47, 0.46, -1.59, '#fcc98c'], [9.24, 0.53, -1.14, '#d5946a'], [9, 0.9, -0.25, '#b67051'], [8.8, 0.26, 0, turf],
    ]) terr(g, 0, 0, radius, radius * 0.85, height, level, color);
    terr(g, -3, -1.63, 2.22, 1.98, 0.61, 0.54, '#87ad53', 1);
    terr(g, 0, 0, 2.42, 2.08, 0.04, 0.029, '#efd390', 1);
    landmark(g, info.theme, 0, 0, 1.58);
    // 远岛的沙石路从地标向桥头延伸，便于从全景判断每座桥通往何处。
    const towardHome = atan2(-z, -x);
    for (let i = 0; i < 8; i++) {
      const r = 2 + i * 0.63;
      cyl(g, '#efd390', r * cos(towardHome), 0.014, r * sin(towardHome), 0.84, 0.016, 8);
    }
    for (const [px, pz, h, elev] of [[-3.57, -1.84, 3, 0.54], [-2.64, -0.91, 2, 0.54], [3.42, -1.94, 3.37], [4.47, -1.2, 2.03], [3.76, 2.37, 2.29], [-4.49, 1.51, 2.31]]) pine(g, px, pz, h, elev);
    for (let j = 0; j < 14; j++) {
      const a = j * TAU / 14, px = cos(a) * 6.27, pz = sin(a) * 5.48;
      if (abs(pz) < 1 || (pz > 0 && abs(px + x * 0.22) < 1.35)) continue;
      bush(g, px, pz, 0.64); flowers(g, px, pz + 0.52, hue);
    }
    hit(g, { bridge: node }, 0, 1, 0, 13.1, 4, 10.3);
    const label = document.createElement('canvas'); label.width = 480; label.height = 96;
    const ctx = label.getContext('2d');
    if (ctx) { ctx.fillStyle = '#382a28eb'; ctx.roundRect(2, 2, 476, 92, 46); ctx.fill(); ctx.fillStyle = '#fff3cf'; ctx.font = 'bold 58px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(info.name + ' ›', 240, 52, 416); }
    const map = new T.CanvasTexture(label); map.colorSpace = T.SRGBColorSpace;
    const badge = new T.Sprite(new T.SpriteMaterial({ map, fog: false, depthTest: false, depthWrite: false }));
    badge.scale.set(12, 2.4, 1);
    labels.push(badge);
    targetList.push(badge);
    badge.position.set(0, 7.6, -5.6); badge.renderOrder = 4; badge.userData.destination = { bridge: node }; g.add(badge);
  }
  if (currentIndex < 3) {
    const other = [0, 1, 2].filter(i => i !== currentIndex);
    destination(other[0], -16, -27.6); destination(other[1], 16, -27.6);
    if (currentIndex === 2) destination(3, 33, 0);
  } else { destination(currentIndex - 1, -16, -27.6); destination(currentIndex + 1, 16, -27.6); }
  // 沿连线求两岸的椭圆半径，再套用与地形相同的岸线扰动。木板、桩、行走共用两端。
  const home = { id: isle.id, x: 0, z: 0, rx: 15.4, rz: 12.4 };
  function shore(node, heading) {
    const x = cos(heading) / node.rx, z = sin(heading) / node.rz;
    return coast(1, atan2(z, x)) / hypot(x, z) - 1.04;
  }
  const arch = 0.2;
  function bridge(from, to) {
    const dx = to.x - from.x, dz = to.z - from.z, heading = atan2(dz, dx);
    const g = group(land, from.x, 0, from.z, -heading);
    const start = shore(from, heading), end = hypot(dx, dz) - shore(to, heading + PI);
    const length = end - start, count = Math.ceil(length / 0.42), width = length / count;
    // 桥下的投影与桩脚都落在浅滩高度，避免横跨水面时看成悬梯。
    const shade = new T.Mesh(unit('shade', () => new T.PlaneGeometry(1, 1)), ao);
    shade.rotation.x = -PI / 2;
    shade.position.set(start + length / 2, -1.67, 0.46);
    shade.scale.set(length, 2.38, 1);
    g.add(shade);
    for (let k = 0; k <= count; k++) {
      const u = k / count, x = start + k * width, h = 0.1 + arch * sin(PI * u);
      const slope = atan2(arch * PI * cos(PI * u), length);
      box(g, k % 2 ? '#c6834f' : '#dca063', x, h, 0, width * 0.97, 0.16, 2.1, 0, 0, slope);
      for (const side of [-1, 1]) {
        const z = side * 1.02;
        box(g, wood, x, h + 0.72, z, width * 1.08, 0.11, 0.11, 0, 0, slope);
        if (k !== count && (k % 5 !== 0 || count - k < 3)) continue;
        cyl(g, bark, x, (h - 0.79) / 2, z, 0.14, h + 2.71, 8);
        cyl(g, cream, x, h + 0.9, z, 0.16, 0.12, 8);
        if (k % 10 === 0 || k === count) {
          lit(g, x, h + 1.09, z, 0.26, 0.29, 0.26);
          weather.lamp(g, x, h + 1.09, z, 1.52, h + 0.13);
        }
      }
    }
    const ends = from === home ? [to] : [from, to];
    ends.forEach((node, i) => hit(g, { bridge: node }, start + (i + 0.5) * length / ends.length, 0.55, 0, length / ends.length, 2, 3.45));
    return { start, end, heading };
  }
  for (const node of neighbours) {
    const span = bridge(home, node);
    node.span = span;
    const x = span.start * cos(span.heading), z = span.start * sin(span.heading);
    if (node.z < 0) {
      const s = Math.sign(x);
      road([[s * 1.6, -1.6], [s * 3.9, -3.69], [s * 5.52, -6.66], [x, z]], 0.84);
    } else road([[10.94, 0.68], [x, z]], 0.84);
  }
  bake(path, false);
  if (currentIndex < 3 && neighbours.length >= 2) bridge(neighbours[0], neighbours[1]);
  const left = min(-18, ...neighbours.map(n => n.x - 11)), right = max(18, ...neighbours.map(n => n.x + 11));
  const atlasCenter = new V((left + right) / 2, 0.55, neighbours.length ? -9.6 : 0);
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
  {
    picnic(3.66, -2.75);
    bush(park, 4.23, -3.98, 0.8);
    bush(park, 4.99, -3.4, 0.6);
    flowers(park, 4.41, -3.65, '#fa9f87');
  }

  {
    bush(park, -4.61, -2.27, 0.85);
    flowers(park, -4, -2, '#fff3e6');
  }
  for (let [x, z] of [
    [-7.62, 1.81],
    [-6.92, 3.04],
    [7.81, 2.88],
    [5.41, 4.96],
    [1.9, -6.37],
    [-5.96, -4.88],
    [-2.86, -4.76],
    [-2.6, 5.63],
    [1.92, 5.24],
    [-4, 6.62],
  ]) {
    for (let i = 0; i < 3; i++)
      rock(
        park,
        ['#acb3a3', '#ccc6a7', '#8f9e8b'][i],
        x + 0.24 * i,
        0.14,
        z + sin(i * 4) * 0.28,
        0.31,
        0.26,
        0.31,
        i,
        true,
      );
  }
  for (let [x, z] of [
    [-1.13, 1.63],
    [1.12, 2.18],
    [3.91, 3.72],
    [-2.88, 2.76],
    [2.74, 4.12],
    [-0.2, -2.61],
    [1.11, -1.53],
    [-1.79, -0.18],
    [-2.57, 1.65],
    [-3.61, -1.63],
  ])
    for (let i = 0; i < 5; i++) tuft(park, x + range(-0.28, 0.26), z + range(-0.32, 0.3), range(0.1, 0.287));
  const hasTree = slots.some(s => s.kind === 'tree');
  for (let i = 0; i < 35; i++) {
    const x = range(-5.4, -1.79),
      z = range(-2.59, 1.23);
    if (hasTree)
      box(park, pick(['#ffc636', '#ffd05c', '#f8ad43']), x, 0.047, z, 0.121, 0.022, 0.08, R() * PI);
  }
  // 草甸边的野花和树荫让空岛也有可探索的角落，中央留给新收藏。
  for (const [x, z] of [[-5.4, 4.5], [4.1, 4.75], [4.2, -5], [-3.08, -4.32], [2.1, 7.9]]) {
    for (let j = 0; j < 4; j++) {
      flowers(park, x + range(-0.72, 0.72), z + range(-0.44, 0.44), j % 2 ? '#fff1b6' : accent);
    }
  }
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

  const assetLife = new AbortController(), prints = [], assets = [];
  const remote = process.env.NEXT_PUBLIC_SNAPISLE_FIXTURES !== '1';
  const { sites, omitted, valid } = layoutFor(slots, world.places.filter(p => p.island === isle.id), blocks, edge);
  const actors = new Map(), friends = [];
  const drafts = new Map();
  function trimGarden() {
    const objects = [...actors.values()];
    for (const { x, z, r, g } of foliage) {
      g.visible = !objects.some(({ root, site }) =>
        hypot(x - root.position.x, z - root.position.z) < r + 0.7 * site.radius);
    }
  }
  function photoStand(frame, { photo, memory }) {
    box(frame, wood, 0, 0.55, 0, 0.15, 1.1, 0.15);
    box(frame, cream, 0, 1.48, 0, 1.42, 1.62, 0.11);
    box(frame, '#ed7248', 0, 2.29, 0, 0.2, 0.23, 0.16);

    const texture = new T.TextureLoader().load(photo, (t) => {
      if (assetLife.signal.aborted) return;
      const { width, height } = t.image,
        rx = min(1, height / width),
        ry = min(1, width / height);
      t.repeat.set(rx, ry);
      t.offset.set((1 - rx) / 2, (1 - ry) / 2);
    });
    texture.colorSpace = T.SRGBColorSpace;
    const print = new T.Mesh(new T.PlaneGeometry(1.24, 1.24), new T.MeshBasicMaterial({ map: texture }));
    print.position.set(0, 1.56, 0.063);
    const back = print.clone();
    back.rotation.y = PI;
    back.position.z = -print.position.z;
    frame.add(print, back);
    prints.push(print);
    if (!remote) return;
    loadKeepsake(memory, assetLife.signal).then(asset => {
      if (assetLife.signal.aborted) return asset.dispose();
      assets.push(asset);
      print.visible = false;
      asset.mesh.position.set(0, 1.54, 0.16);
      asset.mesh.scale.setScalar(0.644);
      frame.add(asset.mesh);
    }).catch(() => { /* Keep the original photo. */ });
  }
  function assemble(model, root) {
    const groups = [root],
      primitives = { box, rock, cyl, lit };
    for (const { op, parent, args } of model.parts) {
      if (op === 'group') groups.push(group(groups[parent], ...args));
      else primitives[op](groups[parent], ...args);
    }
    const { head, tail, ears, limbs } = model.joints;
    return {
      head: groups[head],
      tail: groups[tail],
      ears: ears.map((i) => groups[i]),
      limbs: limbs.map(({ g, p }) => ({ g: groups[g], p })),
      canopy: model.canopy,
    };
  }
  function disposeMesh(mesh) {
    mesh.removeFromParent();
    mesh.traverse(child => {
      if (allgeo.delete(child.geometry)) child.geometry.dispose();
    });
  }
  // The palette endpoint uses the same parts and joint hierarchy. Transfer colours only;
  // the active animation, loaded model and selection may all have changed in the meantime.
  async function tint(base, memory) {
    const model = await tintedModel(memory, assetLife.signal);
    if (assetLife.signal.aborted) return;
    const sample = new T.Group();
    assemble(model, sample);
    bake(sample);
    const colors = [];
    sample.traverse(child => {
      if (child instanceof T.Mesh && child.geometry.attributes.color) colors.push(child.geometry.attributes.color);
    });
    base.traverse(child => {
      const color = child.geometry?.attributes.color;
      if (!color) return;
      const next = colors.shift();
      if (next?.count === color.count) {
        color.copyArray(next.array);
        color.needsUpdate = true;
      }
    });
    disposeMesh(sample);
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
  function display(actor, next) {
    const old = actor.current;
    if (old) {
      old.layer.visible = false;
      if (old !== actor.base) {
        occluders.splice(occluders.indexOf(old.mask), 1);
        old.mask.fade.dispose();
        disposeMesh(old.layer);
      }
    }
    next.layer.visible = true;
    next.layer.userData.actorId = actor.site.id;
    actor.body.add(next.layer);
    next.layer.add(actor.hit);
    actor.hit.position.copy(next.center);
    actor.hit.scale.copy(next.size);
    actor.current = next;
    if (old && old !== next && !reduced) actor.pulse = 0.24;
  }
  function swapModel(id, spec) {
    const actor = actors.get(id);
    if (!spec) return display(actor, actor.base);
    if (spec.version !== 1 || !spec.primitives.length || spec.primitives.length > 160) return;
    const bounds = new T.Box3(new V(...spec.bounds.min), new V(...spec.bounds.max));
    const detail = appearance(detailedModel(spec), bounds, spec.hitBox, actor.site,
      actor.length, spec.animation);
    display(actor, detail);
  }
  function ambient(actor) {
    const { site, base, joints } = actor;
    const tree = site.slot.kind === 'tree';
    if (!tree && site.slot.kind !== 'cafe') return;
    // Particles are local to the base; they move with the item and hide on replacement.
    const particles = group(base.layer);
    const count = tree ? 10 : 4;
    for (let i = 0; i < count; i++) {
      const piece = group(particles);
      if (tree) box(piece, pick(joints.canopy), 0, 0, 0, 0.14, 0.035, 0.086);
      else rock(piece, '#fff6e4', 0, 0, 0, 0.223, 0.196, 0.187, i, true);
      const x = range(-1.75, 1.75), z = range(-1, 1);
      anim.push(t => {
        const u = (t * (tree ? 0.21 : 0.29) + i / count) % 1;
        if (tree) {
          piece.position.set(x + u * 0.88 + 0.31 * sin(t * 2 + i), 3.5 - u * 3.44, z + 0.5 * cos(i + t));
          piece.rotation.set(t + i, t * 2, i + t * 1.72);
        } else {
          piece.position.set(1.16 + 0.86 * u, 4.05 + u * 1.85, -1.38);
          piece.scale.setScalar(sin(PI * u));
        }
      });
    }
    bake(particles, false);
  }
  for (const site of sites.values()) {
    const { slot, id, x, z, rotationY } = site;
    const root = group(scene, x, 0, z, rotationY), body = group(root);
    const mesh = new T.Group();
    const model = slot.model ?? buildModel(slot.kind);
    const joints = assemble(model, mesh);
    if (model.parts.length === 0) photoStand(mesh, slot);
    else if (remote) tint(mesh, slot.memory).catch(() => { /* Local palette remains visible. */ });
    bake(mesh);
    const bounds = new T.Box3().setFromObject(mesh, true);
    const size = bounds.getSize(new V());
    const pet = joints.limbs.length > 0;
    const length = clamp(max(size.x, size.y, size.z), 1.8, 4.9);
    const base = appearance(mesh, bounds, null, site, length, 'NONE');
    const actor = { site, root, body, base, joints, length, hit: hit(body, { id }, 0, 0, 0, 1, 1, 1),
      stride: 0, route: [], walk: 0, turn: rotationY, wait: 0, next: range(3, 7), phase: R() * TAU, pulse: 0 };
    display(actor, base);
    shadow(root, 0, 0, min(0.72, site.radius * 0.65), pet ? 0.72 : 0.45);
    ambient(actor);
    actors.set(id, actor);
    if (pet) friends.push(actor);
  }
  trimGarden();
  const cafe = [...actors.values()].find(a => a.site.slot.kind === 'cafe');
  if (cafe) {
    lantern(0, 0, 0, 4.9);
    cafe.root.add(nightLamps.at(-1));
    nightLamps.at(-1).position.set(-0.48, 1.1, 1.38);
  }
  if (remote) watchModels([...sites.values()].map(s => s.slot), swapModel, assetLife.signal);

  const step = 0.36;
  /** @param {{root: T.Group}} [mover] */
  function free(x, z, mover = hero) {
    if (!edge(x, z, 0.685) || blocks.some(b => abs(x - b.x) < b.w + 0.31 && abs(z - b.z) < b.d + 0.31))
      return false;
    for (const actor of actors.values()) {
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
    focus, previous, follow = false, lookAtArrival = Boolean(arrival),
    focusAt = new V(0, 0, -0.15),
    pitch = 0.732, targetPitch = 0.732,
    span = 15, baseSpan = 15, first = true, aspect;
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

  const defaultPitch = () => aspect < 0.9 ? 0.815 : 0.72;
  const editZoom = () => baseSpan / max(30, 30 / aspect);
  function fit() {
    const w = max(1, canvas.clientWidth), h = max(1, canvas.clientHeight);
    aspect = w / h;
    renderer.setSize(w, h, false);
    baseSpan = aspect < 0.83 ? clamp(15.6 / aspect, 20, 34) : max(22.4, 17.2 / aspect);
    if (first) pitch = targetPitch = defaultPitch();
    if (wide && !focus) overview(true);
    if (editing) wantedZoom = editZoom();
  }
  function anchor(id) {
    const actor = actors.get(id);
    if (dead || !actor) return null;
    const top = actor.hit.localToWorld(new V(0, 0.5, 0)).project(cam);
    const rect = canvas.getBoundingClientRect();
    return { x: rect.left + (1 + top.x) * rect.width / 2, y: rect.top + (1 - top.y) * rect.height / 2 };
  }
  function focusItem(id) {
    if (crossing || editing || dead || focus === id) return;
    blur();
    previous ??= { wantedZoom, wantedYaw, targetPitch, follow, wide, lookAtArrival };
    focus = id;
    const actor = actors.get(id);
    if (!actor) return;
    wide = follow = false;
    wantedYaw = yaw;
    targetPitch = clamp(pitch, 0.6, 0.88);
    wantedZoom = max(zoom, actor.length < 3 ? 1.8 : 1.43);
    if (!reduced && !(actor === arrival && landing)) {
      actor.pulse = 0.24;
      heart(actor.root.position.x, actor.root.position.z, actor.current.height + 0.15);
    }
  }
  function release() {
    if (!previous) return;
    blur();
    ({ wantedZoom, wantedYaw, targetPitch, follow, wide, lookAtArrival } = previous);
    previous = focus = undefined;
  }
  // 桥上沿木板拱度走，镜头跟到对岸才交接下一座岛的细节。
  let crossing;
  function cross(id) {
    if (crossing || editing || focus) return;
    const node = neighbours.find(n => n.id === id);
    if (!node) return;
    if (reduced) return visit(id);
    blur();
    disk.visible = follow = lookAtArrival = wide = false;
    const { start, end, heading } = node.span;
    const direction = new V(cos(heading), 0, sin(heading));
    const foot = direction.clone().multiplyScalar(start);
    route(hero, foot.x, foot.z);
    const approach = [hero.root.position.clone(), ...hero.route.map(p => new V(p.x, 0, p.z)), foot];
    hero.route = [];
    crossing = { node, approach, foot, end: direction.multiplyScalar(end + 0.65), at: performance.now() };
    wantedZoom = baseSpan / max(21, 14 / aspect);
    targetPitch = 0.82;
  }
  function walkBridge(now) {
    const { node, approach, foot, end, at } = crossing;
    const u = clamp((now - at) / 2350, 0, 1);
    const pos = hero.root.position;
    if (u < 0.43) {
      const step = (approach.length - 1) * u / 0.43;
      const i = Math.floor(step), a = approach[i], b = approach[i + 1];
      pos.lerpVectors(a, b, step - i);
      hero.root.rotation.y = atan2(b.x - a.x, b.z - a.z);
    } else {
      const t = (u - 0.43) / 0.57;
      pos.lerpVectors(foot, end, t);
      const progress = clamp(pos.distanceTo(foot) / (node.span.end - node.span.start), 0, 1);
      pos.y = 0.18 + arch * sin(PI * progress);
      hero.root.rotation.y = atan2(node.x, node.z);
    }
    for (const { g, p } of hero.limbs) g.rotation.x = sin(u * 49) * p * 0.8;
    hero.body.position.y = abs(sin(u * 49)) * 0.16;
    if (u === 1) {
      crossing = undefined;
      visit(node.id);
    }
  }
  function overview(enabled) {
    if (crossing || focus || editing) return;
    wide = enabled;
    lookAtArrival = follow = false;
    wantedYaw = 0;
    targetPitch = enabled ? 0.9 : defaultPitch();
    wantedZoom = enabled ? baseSpan / max(55, (right - left + 1) / aspect) : 1;
  }
  const markers = group(scene);
  const rings = [...actors.values()].map(actor => {
    const m = new T.Mesh(
      unit('rim', () => new T.RingGeometry(0.88, 1, 40)),
      new T.MeshBasicMaterial({ color: '#fffeea', side: T.DoubleSide }),
    );
    m.rotation.x = -PI / 2;
    m.scale.setScalar(actor.site.radius);
    markers.add(m);
    return { m, actor };
  });
  markers.visible = false;
  function place(actor, pose) {
    actor.root.position.set(pose.x, 0, pose.z);
    actor.root.rotation.y = actor.turn = pose.rotationY;
  }
  function edit(enabled) {
    if (crossing || focus || editing === enabled) return;
    blur();
    editing = markers.visible = enabled;
    landing = affection = 0;
    love.visible = false;
    wide = lookAtArrival = follow = disk.visible = false;
    hero.route = [];
    hero.root.position.set(0.18, 0, 1.35);
    drafts.clear();
    for (const actor of actors.values()) {
      actor.route = [];
      place(actor, actor.site);
      if (enabled) drafts.set(actor.site.id, { ...actor.site });
    }
    trimGarden();
    wantedYaw = 0;
    targetPitch = enabled ? 1.08 : defaultPitch();
    wantedZoom = enabled ? editZoom() : 1;
  }
  function reset() {
    if (crossing || focus || carrying) return;
    if (editing) {
      wantedZoom = editZoom();
      return;
    }
    overview(false);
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
    if (wantedZoom > 1.5) wantedZoom = 1.24;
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
          speed = (pet ? 2.29 : 3.67) * dt;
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
      const { head, limbs } = pet ? a.joints : a;
      if (!pet) {
        a.bounce = max(0, a.bounce - dt);
        const jump = reduced ? 0 : 0.375 * sin((a.bounce * PI) / 0.52);
        a.body.position.y = jump + abs(swing) * 0.099 + 0.013 * sin(3 * clock);
      } else {
        const { tail, ears } = a.joints;
        a.stride = abs(swing) * 0.099;
        const dog = a.site.slot.kind === 'dog';
        tail.rotation.z = (dog ? 0.48 : 0.27) * sin((dog ? 9 : 3) * clock);
        tail.rotation.x = -0.35 + sin(clock * 5) * 0.095;
        ears[0].rotation.z = 0.08 * sin(clock * 4);
      }
      const t = clock + (pet ? a.phase : 0);
      head.rotation.x = 0.038 * sin(t * 2) + (pet ? -0.14 : -0.18);
      head.rotation.y = 0.145 * sin(t * 1.6) * (go ? 0.2 : 1);
      for (const { g, p } of limbs) g.rotation.x = swing * p * 0.666;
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
  // 收起只影响目标摆件。共享的地形材质保持不变，离场时回收临时材质。
  const departing = new Map();
  function depart(id) {
    const actor = actors.get(id);
    if (!actor || reduced || dead) return Promise.resolve();
    const materials = new Set();
    actor.root.traverse(child => {
      if (child instanceof T.Mesh && child.material.visible) {
        child.material = child.material.clone();
        child.material.transparent = true;
        materials.add(child.material);
      }
    });
    return new Promise(resolve => {
      departing.set(actor, { start: performance.now(), materials, resolve });
    });
  }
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
      const leaving = departing.get(actor);
      if (leaving) {
        const u = clamp((performance.now() - leaving.start) / 320, 0, 1);
        body.position.y = 0.8 * u;
        body.scale.setScalar(1 - u * u);
        for (const material of leaving.materials) material.opacity = (1 - u) ** 2;
        if (u === 1) leaving.resolve();
        continue;
      }
      actor.pulse = max(0, actor.pulse - dt);
      const u = actor === arrival ? landing / 1.1 : 0;
      const drop = max(0, (u - 0.32) / 0.68);
      const bounce = u < 0.32 ? sin(PI * u / 0.32) : 0;
      const tap = sin(PI * actor.pulse / 0.24);
      body.position.y = (editing ? 0 : actor.stride ?? 0) + 2.7 * drop * drop + 0.23 * bounce + 0.18 * tap;
      body.scale.setScalar(1 - 0.36 * drop + 0.05 * tap);
      body.scale.y *= 1 + 0.08 * bounce;
      if (!reduced && !focus && !editing) {
        if (current.animation === 'BREATHE') current.layer.scale.y = current.layer.scale.x * (1 + 0.028 * sin(clock * 2));
        if (current.animation === 'SWAY') current.layer.rotation.z = 0.04 * sin(clock * 1.8);
      }
    }
    if (editing) for (const { m, actor } of rings) {
      m.position.copy(actor.root.position).setY(0.085);
      m.material.color.set(carrying?.actor === actor ? carrying.valid ? '#00fff2' : '#ff5438' : '#fffcec');
    }
  }
  function cameraStep(dt) {
    if (carrying) return;
    const approaching = intro && clock < 0.95 && !focus && !wide && !editing && !crossing;
    const a = reduced ? 1 : 1 - Math.exp(-dt * (approaching ? 3.2 : 7.2));
    yaw += (wantedYaw - yaw) * a;
    zoom += (wantedZoom - zoom) * a;
    pitch += (targetPitch - pitch) * a;
    span = baseSpan / zoom;
    const subject = actors.get(focus) ?? (lookAtArrival ? arrival : null);
    const look = crossing ? hero.root.position.clone() : subject ? subject.root.position.clone() : follow ? hero.root.position.clone()
      : wide ? atlasCenter.clone() : new V(0, 0, editing ? 0 : aspect < 0.83 ? -0.42 : -2.27);
    if (!subject && follow) {
      look.x *= 0.84;
      look.z *= 0.82;
    }
    // Leave headroom for the card. This depends only on the saved footpoint, so
    // an asynchronous model response cannot pull the camera out from under it.
    const offset = focus && subject ? -span * 0.18 : 0;
    look.x += offset * sin(yaw);
    look.z += offset * cos(yaw);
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
    for (const label of labels) label.visible = wide;
    first = false;
  }
  // 正交镜头没有天然的地平线。用最远岸线在屏幕上的高度限制天空，
  // 放大、旋转或过桥时海面可以延伸到画面顶端，桥不会穿入天空。
  const shores = [home, ...neighbours];
  function horizon() {
    let level = 0.86;
    const sx = sin(yaw), sz = cos(yaw);
    for (const { x, z, rx, rz } of shores) {
      const depth = (focusAt.x - x) * sx + (focusAt.z - z) * sz;
      const radius = hypot(rx * sx, rz * sz);
      const far = (depth + 1.33 * radius) * sin(pitch) - (1.73 + focusAt.y) * cos(pitch);
      const grass = (depth + 1.11 * radius) * sin(pitch) - focusAt.y * cos(pitch);
      level = max(level, 0.526 + max(far, grass) / span);
    }
    return min(1.22, level);
  }
  const probe = new T.Raycaster(),
    eye = new V(),
    tmp = new V();

  function keepInSight(dt) {
    cam.updateMatrixWorld();
    eye.set(0, 0, 1).transformDirection(cam.matrixWorld);
    const selected = actors.get(focus);
    const center = selected?.root.position ?? hero.root.position;
    for (const { fade, list, windows, root } of occluders) {
      if (!root.visible || departing.has(actors.get(root.userData.actorId))) continue;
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
    if (!focus && !editing) {
      update(dt);
      if (crossing) walkBridge(t);
    }
    for (const fn of anim) fn(clock);
    feedback(dt);
    cameraStep(dt);
    weather.update(dt, clock, aspect, horizon());
    scene.updateMatrixWorld();
    keepInSight(dt);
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
      if (!reduced) actor.pulse = 0.16;
    }
    place(actor, draft);
    trimGarden();
    carrying = null;
  }
  function blur() {
    drop(true);
    keys.clear();
    const pointers = [...active.keys()];
    active.clear();
    for (const id of pointers) if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    origin = drag = null;
    canvas.style.cursor = 'grab';
  }
  function zoomBy(value) {
    if (!crossing && !carrying) wantedZoom = clamp(value, min(0.28, editZoom()), 2.34);
  }
  function outsidePointer(e) {
    if (active.size && e.target !== canvas) blur();
  }
  canvas.onpointerdown = e => {
    if (crossing || e.button > 0) return;
    if (focus && !e.isPrimary) return blur();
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
    const actor = actors.get(hit?.id);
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
      // The tag tracks the pinch across both the card and the scene.
      if (editing || focus) return;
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
      if (point) {
        point.add(offset);
        actor.root.position.set(point.x, 0.33, point.z);
      }
      carrying.valid = point && valid(draft.id, point, draft.radius, drafts.values());
    } else if (!editing) {
      canvas.style.cursor = 'grabbing';
      wantedYaw = drag.angle - x * 0.008;
      targetPitch = clamp(drag.pitch + y * 0.004, 0.44, 1.21);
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
    if (focus) {
      release();
      onBlank();
      return;
    }
    const { hit, point } = cast(e);
    if (hit?.bridge) return cross(hit.bridge.id);
    if (wide) return visit(isle.id);
    if (hit) {
      focusItem(hit.id);
      onPick(hit.id);
    } else if (point) {
      onBlank();
      moveTo(point.x, point.z);
    }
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
      if (focus) {
        release();
        onBlank();
      }
      return;
    }
    if (editing || focus || crossing) return;
    const k = { ArrowLeft: 'a', ArrowDown: 's', ArrowRight: 'd', ArrowUp: 'w' }[e.key] || e.key.toLowerCase();
    if (!['w', 'a', 's', 'd'].includes(k)) return;
    e.preventDefault();
    if (e.type === 'keydown') {
      keys.add(k);
      onBlank();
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
  window.addEventListener('keydown', key, { signal });
  window.addEventListener('keyup', key, { signal });
  window.addEventListener('blur', blur, { signal });
  window.addEventListener('pointerdown', outsidePointer, { capture: true, signal });
  document.addEventListener('visibilitychange', visibility, { signal });
  function destroy() {
    if (dead) return;
    dead = true;
    blur();
    for (const { materials, resolve } of departing.values()) {
      for (const material of materials) material.dispose();
      resolve();
    }
    for (const { m } of rings) m.material.dispose();
    assetLife.abort();
    for (const asset of assets) asset.dispose();
    cancelAnimationFrame(raf);
    resize.disconnect();
    for (let g of [...allgeo, ...Object.values(geo), oct, stone]) g.dispose();
    for (let m of [solid, glow, ao, ...targetList.map((o) => o.material)]) m.dispose();
    for (let obj of occluders) obj.fade.dispose();
    for (const label of labels) label.material.map.dispose();
    weather.dispose();
    sun.shadow.dispose();
    for (const p of prints) {
      p.material.map.dispose();
      p.material.dispose();
      p.geometry.dispose();
    }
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
    weather.update(Infinity, 0, aspect);
    loop(performance.now());
    entered = true;
  } catch (error) {
    destroy();
    throw error;
  }
  return {
    depart, cross, overview, edit, focusItem, anchor, day: weather.day, release, reset, destroy,
    positions: () => [...(editing ? drafts : sites).values()].map(({ id, x, z, rotationY, behavior }) => ({ id, x, z, rotationY, behavior })),
    omitted: () => [...omitted],
    zoom: k => zoomBy(wantedZoom * k),
  };
}

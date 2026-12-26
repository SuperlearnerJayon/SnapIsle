// Procedural terrain and low-poly actors, ported from the team's original island prototype.
import { loadKeepsake } from './keepsake';
import * as T from 'three';
export function createWalk(canvas, slots, onPick, onBlank, atNight) {
  const items = slots.map((item) => item.slot);
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: false,
    antialias: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false,
  });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.setPixelRatio(Math.min(1.75, devicePixelRatio));
  const { sin, cos, PI, abs, sqrt, max, min, atan2, hypot } = Math,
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
    objlist = [],
    targetList = [],
    anim = [],
    blocks = [],
    fx = [],
    allgeo = new Set();
  function group(p, x = 0, y = 0, z = 0, a = 0) {
    let g = new T.Group();
    g.position.set(x, y, z);
    g.rotation.y = a;
    p.add(g);
    return g;
  }
  const land = group(scene);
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
    m.index = i;
    targetList.push(m);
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
    occluders.push({ fade, list, windows });
  }
  const nightLamps = [];
  function lantern(x, y, z, size) {
    let l = new T.PointLight('#ff9b39', 0, size, 1.4);
    l.position.set(x, y, z);
    scene.add(l);
    nightLamps.push(l);
  }
  function day(n) {
    sky.color.set(n ? '#849cf6' : '#fff6ed');
    sky.groundColor.set(n ? '#9e789e' : '#dac8cf');
    sky.intensity = n ? 1.26 : 1.65;
    sun.color.set(n ? '#829df8' : '#ffe6be');
    sun.intensity = n ? 1.22 : 2.16;
    fill.color.set(n ? '#8776cb' : '#dae8ff');
    fill.intensity = n ? 0.55 : 0.38;
    glow.color.set(n ? '#ffdf90' : '#f6db9c');
    nightLamps.forEach((l) => (l.intensity = n ? 7 : 0));
    atNight = n;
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

  function coast(radius, a) {
    return (1 + 0.035 * cos(7 * a) + 0.023 * sin(9 * a + 1) + 0.041 * sin(4 * a)) * radius;
  }
  function edge(x, z, m = 0.6) {
    let a = atan2(z / 9.5, x / 11.8);
    return hypot(x / 11.8, z / 9.5) < coast(1, a) - m * 0.105;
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
  const sea = group(scene),
    base = group(scene);
  box(sea, '#50c8cb', 0, -1.84, 0, 160, 0.2, 160);
  for (const [sc, c, y] of [
    [1.22, '#65d8d0', -1.73],
    [1.14, '#86e5d6', -1.72],
    [1.104, '#e0fbe1', -1.71],
    [1.088, '#f8dc9c', -1.68],
    [1.055, '#dc996b', -1.21],
    [1.035, '#b67051', -0.84],
    [1.02, '#da8b56', -0.64],
    [1, '#aa753c', -0.28],
    [1.007, '#aecf65', 0],
  ])
    terr(base, 0, 0, 11.8 * sc, 9.5 * sc, 0.53, y, c);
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
  bake(sea, false);
  bake(base);
  const ripples = group(scene);
  for (let i = 0; i < 560; i++) {
    let x = range(-25, 25),
      z = range(-21, 21);
    if (!edge(x, z, -0.85))
      box(
        ripples,
        pick(['#9ee7d8', '#b4f2db', '#77dfd4']),
        x,
        -1.685,
        z,
        range(0.12, 1.03),
        0.022,
        range(0.026, 0.09),
        range(-0.06, 0.06),
      );
  }
  bake(ripples, false);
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
  bake(path, false);
  function tuft(p, x, z, h, y = 0.01) {
    let c = pick(['#669439', '#91ac3e', '#6b9f43', '#b5cb56']);
    for (let i = -1; i <= 1; i++)
      box(
        p,
        c,
        x + i * 0.064,
        y + h * 0.37,
        z + i * 0.018,
        0.052,
        h * (i ? 0.79 : 1),
        0.05,
        0,
        0,
        -i * 0.44,
      );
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
  function bush(p, x, z, r, y = 0) {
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
    p = group(scene);
    box(p, bark, x, y + h * 0.22, z, 0.17, h * 0.44, 0.17);
    for (let j = 0; j < 3; j++)
      cyl(
        p,
        ['#38765a', '#50965a', '#79ae59'][j],
        x,
        y + h * (0.42 + j * 0.18),
        z,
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
  for (let i = 0; i < 770; i++) {
    let x = range(-11.8, 11.8),
      z = range(-9.5, 9.5);
    if (!edge(x, z, 0.28)) continue;
    const radius = hypot(x, z);
    box(
      land,
      pick(['#b8d56c', '#a1c95c', '#b6d96e', '#aace5d']),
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
      x = 10.76 * cos(a),
      z = 8.53 * sin(a);
    if (z > 6.5 || abs(x) < 1.92 || !edge(x, z, 0.6)) continue;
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
  fence(land, -6.3, -5.38, 3, 0.2);
  fence(land, 2, -6.32, 3, -0.06);
  bench(land, -4.8, -0.25, 0.56);
  function lamp(x, z) {
    const post = group(scene);
    cyl(post, '#475354', x, 0.83, z, 0.067, 1.7, 6);
    cyl(post, '#344545', x, 0.14, z, 0.17, 0.28, 6, 0.78);
    box(post, '#40504c', x, 1.7, z, 0.39, 0.092, 0.39);
    lit(post, x, 1.96, z, 0.295, 0.46, 0.295);
    cyl(post, '#354642', x, 2.28, z, 0.39, 0.22, 4, 0.16, 0, PI / 4);
    lantern(x, 1.75, z, 3.65);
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
      x = 13 * cos(a),
      z = 10.7 * sin(a);
    rock(land, '#97a098', x, -1.54, z, 0.52, 0.44, 0.56, R() * 3, true);
  }
  const deck = group(land, -3.02, 0, 7.54, -0.48);
  for (let j = 0; j < 11; j++)
    box(deck, j % 2 ? '#c4864e' : '#d69758', 0, 0.079, j * 0.315, 2.48, 0.15, 0.297);
  for (let x of [-1.12, 1.12])
    for (let j of [0, 1.6, 3.1]) {
      cyl(deck, wood, x, -0.61, j, 0.124, 2.22, 7);
      cyl(deck, '#ffdc96', x, 0.49, j, 0.128, 0.097, 7);
    }
  const boat = group(land, 4.17, -1.64, 10.54, -0.67);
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
    let g = group(land, 1.6 + j * 0.68, 0, -7.76 + j * 0.27);
    rock(g, '#a7ad89', 0, 0.24, 0, 0.52, 0.48, 0.56, j, true);
  }
  bake(land);

  const targets = [],
    effects = group(scene);
  const park = group(scene);
  function picnic(x, z) {
    let g = group(park, x, 0, z, 0.15);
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
  if (!items.includes(2)) {
    picnic(3.66, -2.75);
    bush(park, 4.23, -3.98, 0.8);
    bush(park, 4.99, -3.4, 0.6);
    flowers(park, 4.41, -3.65, '#fa9f87');
  }
  if (!items.includes(4)) {
    bush(park, 0.46, -7.13, 0.85);
    bush(park, -0.63, -6.45, 0.64);
    flowers(park, 0.3, -6.31, '#fff5c9');
  }
  if (!items.includes(1)) {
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
    for (let i = 0; i < 5; i++)
      tuft(park, x + range(-0.28, 0.26), z + range(-0.32, 0.3), range(0.1, 0.287));
  for (let i = 0; i < 35; i++) {
    const x = range(-5.4, -1.79),
      z = range(-2.59, 1.23);
    if (items.includes(1))
      box(park, pick(['#ffc636', '#ffd05c', '#f8ad43']), x, 0.047, z, 0.121, 0.022, 0.08, R() * PI);
  }
  bake(park);
  // Materialize server-supplied parts without evaluating code from the response.
  function assemble(index, root) {
    const model = slots.find((slot) => slot.slot === index).model;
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
  function entity(i, x, z, a = 0) {
    let g = group(scene, x, 0, z, a);
    targets[i] = g;
    return g;
  }
  if (items.includes(1)) {
    const tree = entity(1, -4.28, -2.6, 0.4);
    block(-4.28, -2.6, 0.51);
    const { canopy } = assemble(1, tree);
    hit(tree, 1, 0, 2.78, 0, 3.8, 4.25, 3);
    bake(tree);
    maskFor(tree);
    for (let i = 0; i < 18; i++) {
      const leaf = group(effects);
      box(leaf, pick(canopy), 0, 0, 0, 0.14, 0.035, 0.086);
      let u = range(-1.75, 1.75),
        w = range(-1, 1);
      anim.push((t) => {
        let h = (t * 0.21 + i * 0.279) % 1;
        leaf.position.set(
          -4 + u + h * 0.88 + 0.31 * sin(t * 2 + i),
          3.5 - h * 3.44,
          -2.5 + w + 0.5 * cos(i + t),
        );
        leaf.rotation.set(t + i, t * 2, i + t * 1.72);
      });
    }
  }
  if (items.includes(2)) {
    const cafe = entity(2, 4.2, -3.36, -0.48);
    assemble(2, cafe);
    hit(cafe, 2, 0, 1.75, 0.12, 3.96, 3.55, 3.26);
    bake(cafe);
    maskFor(cafe);
    lantern(3.36, 1.5, -1.28, 4.9);
    let table = new V(1, 0, 2.86);
    cafe.localToWorld(table);
    block(table.x, table.z, 0.84, 0.54);
    for (let i = 0; i < 4; i++) {
      let puff = group(effects);
      rock(puff, '#fff6e4', 0, 0, 0, 0.223, 0.196, 0.187, i, true);
      anim.push((t) => {
        const u = (t * 0.29 + i * 0.25) % 1;
        puff.position.set(5.54 + 0.86 * u, 4.05 + u * 1.85, -3.43);
        puff.scale.setScalar(sin(PI * u));
      });
    }
  }
  if (items.includes(4)) {
    const tower = entity(4, -0.1, -7.16, 0.27);
    block(0, -7.1, 1.19, 0.98);
    assemble(4, tower);
    hit(tower, 4, 0, 2.38, 0, 2.42, 4.77, 2.42);
    bake(tower);
    maskFor(tower);
  }
  // Extra or unmodelled memories get a physical photo stand, not another animal's ID.
  const prints = [],
    assets = [],
    assetLife = new AbortController();
  for (const { slot, photo, memory } of slots) {
    if (slot < 5) continue;
    const [x, z] = [
      [-2.8, 2.95],
      [3.05, 3.12],
      [0.4, -2.9],
      [-4.1, 0.25],
      [4.3, 0.22],
      [0.32, 4.72],
    ][slot - 5];
    const frame = entity(slot, x, z);
    box(frame, wood, 0, 0.55, 0, 0.15, 1.1, 0.15);
    box(frame, cream, 0, 1.48, 0, 1.42, 1.62, 0.11);
    box(frame, '#ed7248', 0, 2.29, 0, 0.2, 0.23, 0.16);
    shadow(frame, 0, 0, 0.5);
    const texture = new T.TextureLoader().load(photo, (t) => {
      const { width, height } = t.image,
        rx = min(1, height / width),
        ry = min(1, width / height);
      t.repeat.set(rx, ry);
      t.offset.set((1 - rx) / 2, (1 - ry) / 2);
    });
    texture.colorSpace = T.SRGBColorSpace;
    const print = new T.Mesh(new T.PlaneGeometry(1.24, 1.24), new T.MeshBasicMaterial({ map: texture }));
    print.position.set(0, 1.56, 0.063);
    frame.add(print);
    prints.push(print);
    hit(frame, slot, 0, 1.41, 0, 1.45, 1.8, 0.34);
    bake(frame);
    block(x, z, 0.38);
    anim.push(() => {
      frame.rotation.y = yaw;
      frame.rotation.x = -pitch * 0.38;
    });
    if (process.env.NEXT_PUBLIC_SNAPISLE_FIXTURES !== '1')
      loadKeepsake(memory, assetLife.signal)
        .then((asset) => {
          if (assetLife.signal.aborted) {
            asset.dispose();
            return;
          }
          assets.push(asset);
          print.visible = false;
          asset.mesh.position.set(0, 1.54, 0.16);
          asset.mesh.scale.setScalar(0.644);
          frame.add(asset.mesh);
        })
        .catch(() => {
          /* Keep the original photo stand if shading is unavailable. */
        });
  }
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
  function walker(i, x, z, yaw) {
    let root = group(scene, x, 0, z),
      body = group(root),
      limbs = [],
      head,
      tail,
      ears = [];
    const pet = i >= 0;
    if (pet) {
      targets[i] = root;
      ({ head, tail, ears, limbs } = assemble(i, body));
      hit(root, i, 0, 0.76, 0, 1.4, 1.68, 1.65);
    } else {
      const skin = '#f1ad71',
        hair = '#57372c',
        shirt = '#508c87';
      box(body, shirt, 0, 0.942, 0, 0.685, 0.799, 0.47);
      box(body, '#405264', 0, 0.61, 0, 0.64, 0.194, 0.456);
      head = group(body, 0, 1.598, 0.02);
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
    }
    shadow(root, 0, pet ? -0.025 : 0, pet ? 0.54 : 0.49, pet ? 0.79 : 0.348);
    bake(root);
    const sc = pet ? 1.09 : 1.04;
    root.scale.setScalar(sc);
    root.rotation.y = yaw;
    return {
      root,
      i,
      body,
      head,
      tail,
      ears,
      limbs,
      route: [],
      walk: 0,
      bounce: 0,
      next: 3.8 + i * 0.46,
      turn: yaw,
      wait: 0,
    };
  }
  const hero = walker(-1, 0.18, 1.35, -0.65),
    friends = [];
  if (items.includes(0)) friends.push(walker(0, -1.5, 0.65, 0.68));
  if (items.includes(3)) friends.push(walker(3, 2, 1.07, -0.82));
  const people = [hero, ...friends];
  const step = 0.36,
    free = (x, z) => {
      if (!edge(x, z, 0.685) || blocks.some((b) => abs(x - b.x) < b.w + 0.31 && abs(z - b.z) < b.d + 0.31))
        return false;
      if (items.includes(2)) {
        let u = (x - 4.2) * cos(0.48) + (z + 3.36) * sin(0.48),
          v = -(x - 4.2) * sin(0.48) + (z + 3.36) * cos(0.48);
        if (abs(u) < 2.21 && abs(v) < 1.67) return false;
      }
      return true;
    };
  function route(m, tx, tz) {
    let pos = m.root.position;
    const queue = [{ x: pos.x, z: pos.z, j: 0, k: 0, prev: null }],
      marked = new Set([0]);
    let best = queue[0],
      dist = Infinity;
    for (let n = 0; n < queue.length && n < 4200; n++) {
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
        if (!free(x, z) || (dx * dz && (!free(b.x, z) || !free(x, b.z)))) continue;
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
  let yaw = 0,
    wantedYaw = 0,
    zoom = 1,
    wantedZoom = 1,
    focus = -1,
    follow = false,
    focusAt = new V(0, 0, -0.15),
    pitch = 0.732,
    targetPitch = 0.732,
    span = 15,
    baseSpan = 15,
    first = true,
    aspect;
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
  function fit() {
    let w = max(1, canvas.clientWidth),
      h = max(1, canvas.clientHeight);
    aspect = w / h;
    renderer.setSize(w, h, false);
    baseSpan = max(15.6, 12.6 / aspect);
    if (aspect < 0.83) baseSpan = clamp(10.15 / aspect, 17, 24);
    targetPitch = aspect < 0.9 ? 0.815 : 0.72;
    if (first) pitch = targetPitch;
  }
  function focusItem(i) {
    if (!targets[i]) return;
    focus = i;
    follow = false;
    wantedZoom = aspect < 0.85 ? 1.36 : 1.43;
    const m = friends.find((v) => v.i === i);
    if (m) {
      m.bounce = 0.52;
      m.turn = wantedYaw - 0.18;
      m.route = [];
      m.next = clock + 4;
    }
    const pos = targets[i].position;
    if (m) {
      const side = i === 3 ? -1 : 1;
      route(
        hero,
        pos.x + side * 1.84 * cos(wantedYaw) + 0.6 * sin(wantedYaw),
        pos.z - side * 1.84 * sin(wantedYaw) + 0.6 * cos(wantedYaw),
      );
      wantedZoom = aspect < 0.85 ? 1.64 : 1.94;
    } else if (i === 1) route(hero, pos.x + 1.41, pos.z + 1.53);
    else route(hero, pos.x - 0.86, pos.z + 1.6);
    heart(pos.x, pos.z, m ? 1.82 : i === 4 ? 5.1 : 4.1);
  }
  function reset() {
    wantedYaw = 0;
    targetPitch = aspect < 0.9 ? 0.815 : 0.72;
    wantedZoom = 1;
    focus = -1;
    follow = false;
    route(hero, 0.18, 1.35);
    disk.visible = false;
    for (let f of friends) {
      route(f, f.i === 0 ? -1.5 : 2, 0.66);
      f.next = clock + 6;
    }
  }
  function moveTo(x, z) {
    focus = -1;
    follow = true;
    let d = route(hero, x, z);
    disk.position.set(d.x, 0, d.z);
    disk.visible = hero.route.length > 0;
    if (hero.route.length === 0) hero.bounce = 0.4;
    if (wantedZoom > 1.5) wantedZoom = 1.24;
    for (let a of friends) a.next = clock + 0.34 + R() * 0.55;
  }
  function release() {
    focus = -1;
    follow = true;
    wantedZoom = 1;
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
      fly.visible = atNight;
      if (!atNight) return;
      fly.position.set(
        sin(a) * r + 0.44 * sin(0.9 * t + i),
        1.28 + 0.92 * cos(i + t * 0.69),
        cos(a) * r + 0.77 * cos(i * 0.8 + t),
      );
      fly.scale.setScalar(0.94 + 0.63 * sin(t * 2.9 + i));
    });
  }
  let keys = new Set(),
    clock = 0,
    last,
    raf = 0,
    dead = false;
  function update(dt) {
    let hori = +keys.has('d') - keys.has('a'),
      vert = +keys.has('s') - keys.has('w');
    if (hori || vert) {
      const pos = hero.root.position,
        x = hori * cos(yaw) + vert * sin(yaw),
        z = -hori * sin(yaw) + vert * cos(yaw),
        n = hypot(x, z);
      focus = -1;
      follow = true;
      disk.visible = false;
      hero.route = free(pos.x + (x * 0.24) / n, pos.z + (z * 0.24) / n)
        ? [{ x: pos.x + x / n, z: pos.z + z / n }]
        : [];
    }
    for (let a of people) {
      let pet = a.i >= 0,
        pos = a.root.position,
        go = a.route[0],
        len = 0;
      if (
        pet &&
        focus !== a.i &&
        !go &&
        hypot(pos.x - hero.root.position.x, pos.z - hero.root.position.z) < 1.02
      ) {
        route(a, pos.x + (a.i ? 1 : -1) * 1.24, pos.z + 0.42);
      }
      if (pet && clock > a.next && focus !== a.i) {
        const b = hero.root.position;
        let near = hypot(pos.x - b.x, pos.z - b.z);
        if (near > 3.75 || hero.route.length) {
          route(a, b.x + (a.i ? 1.12 : -1.24), b.z + 1.05);
          a.next = clock + 0.72;
        } else {
          route(a, b.x + (a.i ? 1 : -1) * range(1.36, 2.63), b.z + range(-1.91, 1.64));
          a.next = clock + range(3.1, 6.3);
        }
      }
      if (go) {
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
      if (!go && pet && a.wait > 0.3) a.turn = yaw + (a.i ? -0.65 : 0.59);
      if (!go && focus !== -1 && a === hero) {
        const o = targets[focus].position;
        a.turn = atan2(o.x - pos.x, o.z - pos.z);
      }
      a.wait = go ? 0 : a.wait + dt;
      let dr = a.turn - a.root.rotation.y;
      a.root.rotation.y += atan2(sin(dr), cos(dr)) * (1 - Math.exp(-12 * dt));
      a.bounce = max(0, a.bounce - dt);
      let swing = sin(a.walk) * (go ? 1 : Math.exp(-a.wait * 14)),
        jump = 0.375 * sin((a.bounce * PI) / 0.52);
      a.body.position.y = jump + abs(swing) * 0.099 + 0.013 * sin(3 * clock + a.i);
      a.head.rotation.x = 0.038 * sin(clock * 2 + a.i) + (pet ? -0.14 : -0.18);
      a.head.rotation.y = 0.145 * sin(clock * 1.6 + a.i) * (go ? 0.2 : 1);
      for (let { g, p } of a.limbs) g.rotation.x = swing * p * 0.666;
      if (pet) {
        a.tail.rotation.z = (a.i ? 0.48 : 0.27) * sin((a.i ? 9 : 3) * clock);
        a.tail.rotation.x = -0.35 + sin(clock * 5) * 0.095;
        a.ears[0].rotation.z = 0.08 * sin(clock * 4);
      }
    }
    for (let f of plumes)
      if (f.t > 0) {
        f.t -= dt;
        f.o.visible = f.t > 0;
        f.o.scale.setScalar(max(0.01, f.t * 3));
        f.o.position.y += 0.45 * dt;
      }
    if (affection > 0) {
      affection -= dt;
      love.position.y += dt * 0.8;
      love.scale.setScalar(max(0, min(1.2, (1.42 - affection) * 9, affection * 3)));
      love.rotation.y = yaw;
      love.rotation.x = -pitch * 0.69;
      love.visible = affection > 0;
    }
    disk.rotation.y += dt * 1.8;
    ripples.position.x = 0.16 * sin(clock * 1.37);
    for (let fn of anim) fn(clock);
  }
  function cameraStep(dt) {
    const a = first ? 1 : 1 - Math.exp(-dt * 6.4);
    yaw += (wantedYaw - yaw) * a;
    zoom += (wantedZoom - zoom) * a;
    pitch += (targetPitch - pitch) * a;
    span = baseSpan / zoom;
    let look =
      focus >= 0
        ? targets[focus].position.clone()
        : follow
          ? hero.root.position.clone()
          : new V(0, 0, aspect < 0.83 ? -0.42 : -2.27);
    if (focus === -1 && follow) {
      look.x *= 0.84;
      look.z *= 0.82;
    }
    let off = focus >= 0 ? span * 0.112 : 0;
    look.x += off * sin(yaw);
    look.z += off * cos(yaw);
    look.y = focus >= 0 ? ([0.97, 2.08, 1.68, 0.96, 2.7][focus] ?? 1.3) : 0.55;
    focusAt.lerp(look, first ? 1 : 1 - Math.exp(-dt * 4.45));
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
  const probe = new T.Raycaster(),
    eye = new V(),
    tmp = new V();
  function keepInSight(dt) {
    cam.updateMatrixWorld();
    eye.set(0, 0, 1).transformDirection(cam.matrixWorld);
    for (const { fade, list, windows } of occluders) {
      let hide = false;
      for (const h of [1.86, 1.13, 0.59]) {
        let point = tmp.copy(hero.root.position);
        point.y = h;
        probe.set(point.addScaledVector(eye, 36), eye.clone().negate());
        probe.far = 35.8;
        if (probe.intersectObjects(list, false).length) {
          hide = true;
          break;
        }
      }
      fade.opacity += ((hide ? 0.19 : 1) - fade.opacity) * (1 - Math.exp(-dt * 11));
      for (let o of windows) o.visible = fade.opacity > 0.58;
      for (let o of list) o.material = fade.opacity > 0.98 ? solid : fade;
    }
  }
  function loop(t) {
    if (dead) return;
    if (last && t - last < 1000 / 45) {
      raf = requestAnimationFrame(loop);
      return;
    }
    const dt = min(0.065, (t - (last ?? t)) / 1000);
    last = t;
    clock += dt;
    update(dt);
    cameraStep(dt);
    keepInSight(dt);
    renderer.render(scene, cam);
    raf = requestAnimationFrame(loop);
  }
  const plane = new T.Plane(new V(0, 1, 0), 0);
  function cast(e) {
    const rect = canvas.getBoundingClientRect();
    ray.setFromCamera(
      { x: (2 * (e.clientX - rect.x)) / rect.width - 1, y: 1 - (2 * (e.clientY - rect.top)) / rect.height },
      cam,
    );
    const near = ray.intersectObjects(targetList, false)[0],
      point = ray.ray.intersectPlane(plane, new V());
    return { hit: near?.object.index, point };
  }
  const active = new Map();
  let drag, origin;
  const gap = () => {
    let [a, b] = [...active.values()];
    return hypot(a.x - b.x, a.y - b.y);
  };
  canvas.onpointerdown = (e) => {
    if (e.button > 0) return;
    canvas.setPointerCapture(e.pointerId);
    active.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (active.size === 1)
      drag = { x: e.clientX, y: e.clientY, angle: wantedYaw, pitch: targetPitch, skip: false };
    else {
      drag.skip = true;
      origin = { gap: gap(), zoom: wantedZoom };
    }
  };
  canvas.onpointermove = (e) => {
    if (!active.has(e.pointerId)) {
      if (e.pointerType === 'mouse') canvas.style.cursor = cast(e).hit !== undefined ? 'pointer' : 'grab';
      return;
    }
    active.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (active.size >= 2) {
      wantedZoom = clamp((origin.zoom * gap()) / max(1, origin.gap), 0.56, 2.34);
      return;
    }
    if (origin) return;
    let x = e.clientX - drag.x,
      y = e.clientY - drag.y;
    if (hypot(x, y) > 6) drag.skip = true;
    if (drag.skip) {
      canvas.style.cursor = 'grabbing';
      wantedYaw = drag.angle - x * 0.008;
      targetPitch = clamp(drag.pitch + y * 0.004, 0.44, 1.21);
    }
  };
  canvas.onpointerup = (e) => {
    if (!active.has(e.pointerId)) return;
    active.delete(e.pointerId);
    if (active.size) return;
    origin = null;
    canvas.style.cursor = 'grab';
    if (drag.skip) return;
    const { hit, point } = cast(e);
    if (hit !== undefined) {
      focusItem(hit);
      onPick(slots.find((item) => item.slot === hit).id);
    } else if (point) {
      onBlank();
      moveTo(point.x, point.z);
    }
  };
  canvas.onpointercancel = canvas.onlostpointercapture = (e) => {
    if (active.has(e.pointerId)) {
      active.clear();
      origin = null;
    }
  };
  canvas.onwheel = (e) => {
    e.preventDefault();
    wantedZoom = clamp(wantedZoom * Math.exp(-e.deltaY * 0.0017), 0.56, 2.34);
  };
  function key(e) {
    if (document.querySelector('dialog[open]') || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) {
      keys.clear();
      return;
    }
    let k = { ArrowLeft: 'a', ArrowDown: 's', ArrowRight: 'd', ArrowUp: 'w' }[e.key] || e.key.toLowerCase();
    if (!['w', 'a', 's', 'd'].includes(k)) return;
    e.preventDefault();
    if (e.type === 'keydown') {
      keys.add(k);
      onBlank();
    } else keys.delete(k);
  }
  function blur() {
    keys.clear();
    active.clear();
    origin = null;
  }
  const resize = new ResizeObserver(fit);
  resize.observe(canvas);
  window.addEventListener('keydown', key);
  window.addEventListener('keyup', key);
  window.addEventListener('blur', blur);
  fit();
  day(atNight);
  loop(performance.now());
  return {
    focusItem(id) {
      const item = slots.find((item) => item.id === id);
      if (item) focusItem(item.slot);
    },
    day,
    release,
    reset,
    zoom: (k) => (wantedZoom = clamp(wantedZoom * k, 0.56, 2.34)),
    destroy() {
      dead = true;
      assetLife.abort();
      for (const asset of assets) asset.dispose();
      cancelAnimationFrame(raf);
      resize.disconnect();
      window.removeEventListener('keydown', key);
      window.removeEventListener('keyup', key);
      window.removeEventListener('blur', blur);
      for (let g of [...allgeo, ...Object.values(geo), oct, stone]) g.dispose();
      for (let m of [solid, glow, ao, ...targetList.map((o) => o.material)]) m.dispose();
      for (let obj of occluders) obj.fade.dispose();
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
      renderer.forceContextLoss();
    },
  };
}

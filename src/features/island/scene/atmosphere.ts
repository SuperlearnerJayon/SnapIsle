import * as T from 'three';

import { radiusAt, seaLevel, shore } from './coast';
import type { Light } from './three.js';

// 正交投影没有天然消失线。用俯仰角计算远景的消失线，且不能穿过外海物件。
export function seaHorizon(pitch: number, yaw: number, span: number, focus: T.Vector3, farRadius: number) {
  const far = farRadius + focus.x * Math.sin(yaw) + focus.z * Math.cos(yaw);
  const waterline = (far * Math.sin(pitch) + (seaLevel - focus.y) * Math.cos(pitch)) / span;
  return 0.5 + Math.max(0.39 * Math.tan(pitch), waterline + 0.012);
}

const seaFragment = `
  varying vec2 screen;
  uniform vec3 ocean, skyTop, haze, reflection;
  uniform float time, aspect, stars, horizon, yaw, pitch, viewSpan;
  uniform vec3 focusAt;
  uniform sampler2D outline;
  uniform vec2 coastSize;
  uniform float halfTexel, beach, seaLevel;
  float random(vec2 p) { return fract(sin(dot(p,vec2(12.3,78.9))) * 4358.21); }
  float noise2(vec2 point) {
    vec2 i = floor(point), f = fract(point);
    f = f*f*(3.-2.*f);
    return mix(mix(random(i), random(i + vec2(1.,0.)), f.x),
               mix(random(i + vec2(0.,1.)), random(i+1.), f.x), f.y);
  }
  void main() {
    float y = screen.y;
    float span = 3.2;
    float x = (screen.x - .5) * aspect;
    float skyU = x - yaw * (span / 6.28318530718);
    float azimuth = mod(skyU + .12 + span * .5, span) - span * .5;
    float height = y - horizon;
    vec2 sun = vec2(azimuth, height - .038);
    float r = length(sun);
    vec3 sky = mix(haze, skyTop, smoothstep(-.025, .15, height));
    sky += reflection * (.45 * exp(-7.2*r) + .74 * (1.-smoothstep(.032,.035,r)));
    // 星空随 yaw 环绕移动
    float starU = mod(skyU, span);
    vec2 cell = vec2(starU, height) * 42.;
    float seed = random(floor(cell));
    float dotLight = 1. - smoothstep(.01, .083, length(fract(cell)-.5));
    sky += stars * dotLight * step(.81,seed) * (.75+.24*sin(time*2.+seed*51.));
    float distanceToHorizon = max(0., -height);
    // 反投影正交相机的每个像素，与船底所在的海平面求交。
    vec2 right = vec2(cos(yaw), -sin(yaw));
    vec2 toward = vec2(sin(yaw), cos(yaw));
    float depth = ((.5-y) * viewSpan - (focusAt.y - seaLevel) * cos(pitch)) / sin(pitch);
    vec2 seaPoint = focusAt.xz + right * (x * viewSpan) + toward * depth;
    // 在世界空间用两组交叉波叠加低频水色，避免旋转时出现整排平行亮条。
    vec2 p = seaPoint;
    float swell = noise2(p * .31 + vec2(time * .06, 0.));
    vec2 drift = vec2(swell, noise2(p * .47 - vec2(0., time * .09)));
    float crest = noise2(p * vec2(.92, 1.26) + drift * 1.4 + time * .18);
    float ripples = noise2(vec2(p.x + p.y, p.y - p.x) * 1.9 + drift - time * .24);
    float light = .58 * crest + .42 * ripples;
    float glints = smoothstep(.78, .88, light);
    float beam = exp(-abs(azimuth + (swell-.5)*.16) / (.042 + distanceToHorizon*.18));
    vec3 deep = ocean * vec3(.68, .39, .46);
    vec3 sea = mix(deep, ocean, .15 + swell*.45 + .08 * smoothstep(.48,.55,crest));
    sea *= .94 + .12 * light + .045 * smoothstep(.56,.65,light);

    // 取和沙滩网格一致的径向采样，岸边浅水、碎浪会随潮汐起落。
    vec2 uv = p / coastSize;
    float angle = atan(uv.y, uv.x) / 6.28318530718;
    float radius = .8 + .4 * texture2D(outline, vec2(angle + halfTexel, .5)).r;
    float shoreDistance = (length(uv) - radius * beach) * coastSize.y;
    float tide = shoreDistance + .16 * sin(time * 1.45 + 9. * swell) + .36 * (light-.5);
    float shallow = 1. - smoothstep(-.35, 3.25, tide + 1.2 * (swell-.5));
    vec3 lagoon = mix(ocean * vec3(1.05,1.17,1.12), haze, .13 + .12 * swell);
    sea = mix(sea, lagoon, shallow);
    float foam = 1. - smoothstep(.035,.17,abs(tide - .26));
    foam += .55 * (1. - smoothstep(.03,.12,abs(tide - .77))) * smoothstep(.38,.74,ripples);
    sea = mix(sea, reflection, foam * smoothstep(.2,.62,crest) * (.70 - .42*stars));
    sea = mix(sea, haze, .72 * exp(-distanceToHorizon * 10.));
    sea += reflection * (glints * (.25 - .16 * stars) + beam * (.025 + .36 * smoothstep(.63,.84,light)) * max(0.,1.-distanceToHorizon*2.));
    gl_FragColor = vec4(mix(sea, sky, smoothstep(-.006, .004, height)), 1.);
    #include <colorspace_fragment>
  }`;

interface Lighting {
  sky: T.HemisphereLight;
  sun: T.DirectionalLight;
  fill: T.DirectionalLight;
  glow: T.MeshBasicMaterial;
  lamps: T.PointLight[];
  ao: T.MeshBasicMaterial;
}

export function atmosphere(scene: T.Scene, water: string, { sky, sun, fill, glow, lamps, ao }: Lighting, initial: Light, reduced: boolean) {
  const phases = {
    day: {
      top: '#f6ae84', haze: '#fff1c0', sea: water, reflection: '#fff4d0',
      dome: '#fff3db', ground: '#e3b5a0', sun: '#ffe1ac', rim: '#ffe3c5', window: '#f9e6bd',
      ambient: 1.65, key: 2.16, edge: 0.38, lamp: 0, stars: 0, shadow: 0.135,
      position: new T.Vector3(-9, 16, 7),
    },
    sunset: {
      top: '#b76580', haze: '#ffac72', sea: '#cb6066', reflection: '#ffb347',
      dome: '#ffdabf', ground: '#cb879b', sun: '#ff984a', rim: '#ffbd6e', window: '#ffda80',
      ambient: 1.22, key: 2.56, edge: 0.88, lamp: 3.5, stars: 0, shadow: 0.21,
      position: new T.Vector3(-17, 7, -9),
    },
    night: {
      top: '#231939', haze: '#985f7a', sea: '#513867', reflection: '#ffbf8f',
      dome: '#c2a2ed', ground: '#bc7790', sun: '#ffc2a0', rim: '#ff9981', window: '#ffda7c',
      ambient: 1.05, key: 1.08, edge: 0.57, lamp: 7, stars: 1, shadow: 0.24,
      position: new T.Vector3(-10, 14, -8),
    },
  };
  const samples = Uint8Array.from({ length: shore.segments }, (_, i) =>
    Math.round((radiusAt(i * 2 * Math.PI / shore.segments) - .8) * 255 / .4));
  const outline = new T.DataTexture(samples, shore.segments, 1, T.RedFormat);
  outline.wrapS = T.RepeatWrapping;
  outline.minFilter = outline.magFilter = T.LinearFilter;
  outline.needsUpdate = true;
  const uniforms = {
    outline: { value: outline }, halfTexel: { value: .5 / shore.segments },
    coastSize: { value: new T.Vector2(shore.x, shore.z) }, beach: { value: shore.sand }, seaLevel: { value: seaLevel },
    ocean: { value: new T.Color() }, skyTop: { value: new T.Color() },
    haze: { value: new T.Color() }, reflection: { value: new T.Color() },
    horizon: { value: 1 }, time: { value: 0 }, stars: { value: 0 }, aspect: { value: 1 },
    yaw: { value: 0 }, pitch: { value: 0.8 }, viewSpan: { value: 30 }, focusAt: { value: new T.Vector3() },
  };
  const backdrop = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
    uniforms, depthWrite: false,
    vertexShader: `varying vec2 screen;
      void main() { screen = uv; gl_Position = vec4(position.xy, 1., 1.); }`,
    fragmentShader: seaFragment,
  }));
  backdrop.frustumCulled = false;
  backdrop.renderOrder = -1;
  scene.add(backdrop);
  const fog = new T.Fog('#ffffff', 50, 96);
  scene.fog = fog;

  // Share a tiny radial texture across lantern halos and pools of warm light.
  const size = 48, bytes = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const distance = Math.hypot(i % size - 23.5, Math.floor(i / size) - 23.5) / 24;
    bytes.set([255, 255, 255, 255 * Math.max(0, 1 - distance) ** 2], i * 4);
  }
  const map = new T.DataTexture(bytes, size, size);
  map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  const warm = { map, transparent: true, depthWrite: false, color: '#ff9f37', blending: T.AdditiveBlending };
  const halo = new T.SpriteMaterial(warm), pool = new T.MeshBasicMaterial(warm);
  const patch = new T.PlaneGeometry(1, 1);
  function lamp(parent: T.Object3D, x: number, y: number, z: number, radius: number, floor?: number) {
    const sprite = new T.Sprite(halo);
    sprite.position.set(x, y, z);
    sprite.scale.setScalar(radius);
    parent.add(sprite);
    if (floor === undefined) return;
    const light = new T.Mesh(patch, pool);
    light.rotation.x = -Math.PI / 2;
    light.position.set(x, floor, z);
    light.scale.setScalar(radius * 1.65);
    parent.add(light);
  }

  let target = phases[initial];
  const color = new T.Color();
  function update(dt: number, clock: number, aspect: number, horizon: number, yaw: number, pitch: number, viewSpan: number, focusAt: T.Vector3) {
    uniforms.horizon.value = horizon;
    uniforms.yaw.value = yaw;
    uniforms.pitch.value = pitch;
    uniforms.viewSpan.value = viewSpan;
    uniforms.focusAt.value.copy(focusAt);
    const a = reduced ? 1 : 1 - Math.exp(-5.6 * dt);
    const blend = (c: T.Color, key: 'sea' | 'top' | 'haze' | 'reflection' | 'dome' | 'ground' | 'sun' | 'rim' | 'window') => c.lerp(color.set(target[key]), a);
    const approach = (current: number, key: 'stars' | 'ambient' | 'key' | 'edge' | 'shadow' | 'lamp') => current + (target[key] - current) * a;
    uniforms.aspect.value = aspect;
    uniforms.time.value = clock;
    uniforms.stars.value = approach(uniforms.stars.value, 'stars');
    blend(uniforms.ocean.value, 'sea');
    blend(uniforms.skyTop.value, 'top');
    blend(uniforms.haze.value, 'haze');
    blend(uniforms.reflection.value, 'reflection');
    fog.color.copy(uniforms.haze.value);
    blend(sky.color, 'dome');
    blend(sky.groundColor, 'ground');
    blend(sun.color, 'sun');
    blend(fill.color, 'rim');
    blend(glow.color, 'window');
    sun.position.lerp(target.position, a);
    sky.intensity = approach(sky.intensity, 'ambient');
    sun.intensity = approach(sun.intensity, 'key');
    fill.intensity = approach(fill.intensity, 'edge');
    ao.opacity = approach(ao.opacity, 'shadow');
    for (const l of lamps) l.intensity = approach(l.intensity, 'lamp');
    halo.opacity = approach(halo.opacity * 7, 'lamp') / 7;
    pool.opacity = halo.opacity * 0.68;
  }
  function dispose() {
    for (const resource of [outline, map, patch, halo, pool, backdrop.geometry, backdrop.material]) resource.dispose();
  }
  return { day: (light: Light) => { target = phases[light]; }, update, lamp, dispose,
    get dusk() { return halo.opacity; } };
}

import * as T from 'three';

// The orthographic camera never sees the horizon of a horizontal plane. Paint a
// distant sky and a reflected strip of light behind the solid, terraced shores.
const seaFragment = `
  varying vec2 screen;
  uniform vec3 ocean, skyTop, haze, reflection;
  uniform float time, aspect, stars, horizon;
  float random(vec2 p) { return fract(sin(dot(p,vec2(12.3,78.9))) * 4358.21); }
  void main() {
    float y = screen.y;
    float x = (screen.x - .31) * aspect;
    float height = y - horizon;
    vec2 sun = vec2(x, height - .036);
    float r = length(sun);
    vec3 sky = mix(haze, skyTop, smoothstep(-.025, .14, height));
    sky += reflection * (.43 * exp(-7.5*r) + .72 * (1.-smoothstep(.033,.035,r)));
    vec2 cell = vec2(x, y) * 42.;
    float seed = random(floor(cell));
    float dotLight = 1. - smoothstep(.01, .083, length(fract(cell)-.5));
    sky += stars * dotLight * step(.81,seed) * (.75+.24*sin(time*2.+seed*51.));
    float distanceToHorizon = max(0., -height);
    float row = floor(distanceToHorizon * 132.);
    float glitter = random(vec2(row, 2.));
    float drift = sin(time*1.2 + row*9.4) * .027;
    float width = .03 + .24 * distanceToHorizon;
    float beam = exp(-abs(x + drift + (glitter-.5)*width) / width);
    // 高光随波面漂移，只在地平线下绘制。分段打散长直反射。
    vec2 tile = vec2(x * 9. + time * .09 + glitter * 17., distanceToHorizon * 132.);
    vec2 pt = fract(tile) - .5;
    float glint = random(floor(tile));
    float wave = (1.-smoothstep(.05, .22, abs(pt.y))) * (1.-smoothstep(.05, .5, abs(pt.x)));
    float pulse = .6 + .4 * sin(glint * 46. + time * 1.6);
    vec3 sea = mix(ocean, haze, .76*exp(-distanceToHorizon*8.));
    sea += reflection * beam * (.08 + wave * glitter*.68) * max(0., 1.-distanceToHorizon);
    sea += reflection * wave * smoothstep(.76, 1., glint) * pulse * (.36 - .26 * stars);
    gl_FragColor = vec4(mix(sea, sky, smoothstep(-.012, .01, height)), 1.);
    #include <colorspace_fragment>
  }`;

export function atmosphere(scene, water, { sky, sun, fill, glow, lamps, ao }, initial, reduced) {
  const phases = {
    day: {
      top: '#77cafa', haze: '#fffad7', sea: water, reflection: '#fffae1',
      dome: '#fff6ed', ground: '#dac8cf', sun: '#ffe6be', rim: '#dae8ff', window: '#f9e6bd',
      ambient: 1.65, key: 2.16, edge: 0.38, lamp: 0, stars: 0, shadow: 0.135,
      position: new T.Vector3(-9, 16, 7),
    },
    sunset: {
      top: '#b577b2', haze: '#ffc185', sea: '#805c91', reflection: '#ffb347',
      dome: '#ffdabf', ground: '#b495d7', sun: '#ff984a', rim: '#ffbd6e', window: '#ffda80',
      ambient: 1.22, key: 2.56, edge: 0.88, lamp: 3.5, stars: 0, shadow: 0.21,
      position: new T.Vector3(-17, 7, -9),
    },
    night: {
      top: '#101539', haze: '#445290', sea: '#123259', reflection: '#adcffa',
      dome: '#8da7ff', ground: '#a77aaf', sun: '#87afff', rim: '#bd9afb', window: '#ffda7c',
      ambient: 1.05, key: 1.08, edge: 0.57, lamp: 7, stars: 1, shadow: 0.24,
      position: new T.Vector3(-10, 14, -8),
    },
  };
  const uniforms = {
    ocean: { value: new T.Color() }, skyTop: { value: new T.Color() },
    haze: { value: new T.Color() }, reflection: { value: new T.Color() },
    horizon: { value: 0.86 }, time: { value: 0 }, stars: { value: 0 }, aspect: { value: 1 },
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
  scene.fog = new T.Fog('#ffffff', 46, 91);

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
  function lamp(parent, x, y, z, radius, floor) {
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

  const initialPhase = typeof initial === 'string' && initial in phases ? initial : 'day';
  let target = phases[initialPhase];
  const color = new T.Color();
  function update(dt, clock, aspect, horizon = 0.86) {
    uniforms.horizon.value = horizon;
    const a = reduced ? 1 : 1 - Math.exp(-5.6 * dt);
    const blend = (c, key) => c.lerp(color.set(target[key]), a);
    const approach = (current, key) => current + (target[key] - current) * a;
    uniforms.aspect.value = aspect;
    uniforms.time.value = clock;
    uniforms.stars.value = approach(uniforms.stars.value, 'stars');
    blend(uniforms.ocean.value, 'sea');
    blend(uniforms.skyTop.value, 'top');
    blend(uniforms.haze.value, 'haze');
    blend(uniforms.reflection.value, 'reflection');
    scene.fog.color.copy(uniforms.haze.value);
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
    for (const resource of [map, patch, halo, pool, backdrop.geometry, backdrop.material]) resource.dispose();
  }
  return { day: light => { target = phases[light]; }, update, lamp, dispose,
    get dusk() { return halo.opacity; } };
}

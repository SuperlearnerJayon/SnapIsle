import * as T from 'three';
import type { Daylight } from '@/features/island/Lighting';

/** 三个室外视角共用一层天空。镜头升高后海面退场，浮尘逐渐变成远近不同的星点。 */
export type SkyFrame = { archive: number; capture: number; me: number };

export function lightscape(renderer: T.WebGLRenderer) {
  const sky = new T.Scene();
  const lens = new T.PerspectiveCamera(56, 1, .1, 80);
  const uniforms = {
    aspect: { value: 1 }, clock: { value: 0 }, mixSky: { value: new T.Vector3() },
    sunset: { value: 0 }, night: { value: 0 }, density: { value: 1 },
  };
  const backdrop = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
    uniforms, transparent: true, depthTest: false, depthWrite: false,
    vertexShader: `varying vec2 st;
      void main(){ st = uv; gl_Position = vec4(position.xy, 0., 1.); }`,
    fragmentShader: `varying vec2 st;
      uniform vec3 mixSky;
      uniform float aspect, sunset, night;
      float rand(vec2 p){
        vec3 p3 = fract(vec3(p.xyx)*.1031);
        p3 += dot(p3, p3.yzx+33.33);
        return fract((p3.x+p3.y)*p3.z);
      }
      float noise(vec2 p){
        vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(rand(i),rand(i+vec2(1,0)),f.x),mix(rand(i+vec2(0,1)),rand(i+1.),f.x),f.y);
      }
      void main(){
        vec2 p=(st-.5)*vec2(aspect,1.);
        float a = dot(mixSky,vec3(1.));
        vec3 weights = mixSky / max(.001,a);
        float dust = rand(gl_FragCoord.xy)-.5;
        vec3 col=vec3(0.);
        if(weights.x>0.) {
          vec2 uv=p*vec2(3.,4.)+10.;
          float cloud=noise(uv)*.55+noise(uv*2.31)*.26+noise(uv*5.1)*.13+noise(uv*11.)*.06;
          float veil=p.y-.45*p.x-.23*(cloud-.5);
          float band=exp(-veil*veil*12.);
          vec3 dusk=vec3(.53,.26,.19)+sunset*vec3(.16,.015,.02)-night*vec3(.17,.04,.015);
          vec3 stars=vec3(.055,.056,.12)+vec3(.11,.10,.19)*(1.-st.y);
          stars+=band*(vec3(.052,.026,.076)+pow(cloud,2.)*dusk*.8);
          stars+=dusk*.45*exp(-length((p-vec2(-.25,-.24))*vec2(2.,3.)));
          col+=stars*weights.x;
        }
        if(weights.y>0.) {
          vec2 eye=vec2(-.05,.22)+(1.-weights.y)*vec2(.48,-.28);
          float r=length(p-eye);
          vec3 ink=vec3(.12,.085,.16)-night*.04;
          vec3 light=vec3(.91,.48,.33)+sunset*vec3(.06,-.1,0.)-night*vec3(.29,.14,-.02);
          vec3 halo=mix(light,ink,smoothstep(.025,.57,r));
          halo+=vec3(.18,.13,.17)*exp(-15.*abs(length(p-vec2(.07,.14))-.23));
          halo+=vec3(.06,.04,.07)*exp(-45.*abs(r-.36));
          col+=weights.y*halo;
        }
        if(weights.z>0.) {
          float rise=smoothstep(.26,1.1,st.y-.125*sin(p.x*4.+(1.-weights.z)*4.));
          vec3 blush=mix(vec3(1.,.96,.91),vec3(.96,.58,.40)+sunset*vec3(.0,-.1,.035),rise);
          vec3 plum=mix(vec3(.12,.095,.16),vec3(.54,.32,.37),rise);
          col+=weights.z*(mix(blush,plum,night)+vec3(.16,.12,.075)*exp(-7.*length(p-vec2(-.16,.28))));
        }
        gl_FragColor=vec4(col+dust*.017,a);
      }`,
  }));
  backdrop.frustumCulled = false;
  backdrop.renderOrder = -1;
  sky.add(backdrop);

  const dots = new T.BufferGeometry();
  const coords = [], power = [];
  let seed = 13671;
  const next = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 2400; i++) {
    const distance = 3 + next() * 40;
    coords.push((next() - .5) * distance * 2.6, (next() - .5) * distance * 1.6, -distance);
    power.push(next() ** 5);
  }
  dots.setAttribute('position', new T.Float32BufferAttribute(coords, 3));
  dots.setAttribute('power', new T.Float32BufferAttribute(power, 1));
  const points = new T.Points(dots, new T.ShaderMaterial({
    uniforms, transparent: true, blending: T.AdditiveBlending, depthTest: false, depthWrite: false,
    vertexShader: `attribute float power;
      uniform float clock, density;
      uniform vec3 mixSky;
      varying float glow, strength;
      void main(){
        vec4 local=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*local;
        strength=power;
        glow=(.33+.6*power)*(.83+.17*sin(clock*1.4+position.x*5.))*mixSky.x;
        gl_PointSize=density*(2.8+power*6.+power*20./max(1.,-local.z));
      }`,
    fragmentShader: `varying float glow, strength;
      void main(){
        float r=length(gl_PointCoord-.5);
        float a=(1.-smoothstep(.025,.16,r))+.32*(1.-smoothstep(0.,.5,r));
        gl_FragColor=vec4(mix(vec3(.86,.89,1.),vec3(1.,.79,.56),strength),glow*a);
      }`,
  }));
  sky.add(points);
  function render(frame: SkyFrame, seconds: number, time: Daylight) {
    const { archive, capture, me } = frame;
    uniforms.mixSky.value.set(archive, capture, me);
    uniforms.clock.value = seconds;
    uniforms.density.value = renderer.getPixelRatio();
    uniforms.night.value = Number(time === 'night');
    uniforms.sunset.value = Number(time === 'sunset');
    const aspect = innerWidth / innerHeight;
    if (aspect !== lens.aspect) {
      uniforms.aspect.value = lens.aspect = aspect;
      lens.updateProjectionMatrix();
    }
    points.visible = archive > 0;
    lens.position.set(.13 * Math.sin(seconds * .16), (archive - 1) * 3, 10 * (1 - archive));
    lens.rotation.x = -.26 * (1 - archive) + .006 * Math.sin(seconds * .1);
    lens.rotation.z = .12 * (archive - 1) + seconds * .0018;
    renderer.autoClear = false;
    renderer.render(sky, lens);
    renderer.autoClear = true;
  }
  return { render, destroy() {
    for (const layer of [points, backdrop]) { layer.geometry.dispose(); layer.material.dispose(); }
  } };
}

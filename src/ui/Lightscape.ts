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
      uniform float aspect, sunset, night, clock;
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
        // The horizon, sunlight and reflected path belong to the island, even in the album.
        float h=.245-.10*weights.z;
        vec2 sun=vec2(.76-.26*weights.y,.735+.03*weights.x);
        float distanceToSun=length((st-sun)*vec2(aspect,1.));
        vec3 top=mix(vec3(.946,.743,.575),vec3(.92,.48,.41),sunset);
        top=mix(top,vec3(.056,.068,.16),night);
        vec3 mist=mix(vec3(1.,.964,.824),vec3(1.,.846,.655),sunset);
        mist=mix(mist,vec3(.42,.30,.39),night);
        vec3 col=mix(mist,top,smoothstep(h,1.12,st.y));
        vec2 uv=st*vec2(aspect*4.,14.)+vec2(clock*.007,0.);
        float cloud=noise(uv)*.6+noise(uv*1.9)*.25+noise(uv*4.1)*.15;
        col+=.095*(1.-night*.7)*smoothstep(.44,.74,cloud);
        // A soft diagonal ribbon of dusk stays behind the album at night.
        float ribbon=p.y-.37*p.x+.07*(cloud-.5);
        col+=night*vec3(.15,.065,.12)*exp(-ribbon*ribbon*14.)*(cloud+.32);
        vec3 sunshine=mix(vec3(1.,.89,.61),vec3(1.,.79,.64),night);
        col+=sunshine*exp(-8.*distanceToSun)*.39;
        col=mix(col,vec3(1.,.994,.89),(1.-weights.y)*(1.-smoothstep(.037,.039,distanceToSun)));
        float distant=.018+noise(vec2(4.*p.x+1.7,1.))*.071+noise(vec2(28.*p.x,1.))*.009;
        col=mix(col,mix(mist,top,.32)-.025,1.-smoothstep(h+distant,h+distant+.005,st.y));
        float ridge=noise(vec2(5.*p.x,0.))*.045+noise(vec2(32.*p.x,2.))*.008;
        col=mix(col,mix(mist,top,.56)-.05,1.-smoothstep(h+ridge,h+ridge+.003,st.y));
        if(st.y<h) {
          float d=(h-st.y)/h;
          vec3 sea=mix(vec3(.975,.701,.523),vec3(.83,.416,.397),sunset);
          sea=mix(sea,vec3(.135,.153,.26),night);
          float wave=noise(vec2(p.x*40.+clock*.12,st.y*460.+sin(p.x*9.+clock*.51)*.63));
          float glow=exp(-abs(st.x-sun.x)*aspect*8.);
          col=mix(mist,sea,.44+.56*sqrt(d));
          col+=sunshine*(.04+.15*glow+smoothstep(.70,.94,wave)*(.10+.44*glow));
        }
        // Keep the lens in a pool of reflected light rather than changing scenes.
        col += weights.y*vec3(.08,.042,.015)*exp(-4.*length(p-vec2(0.,.24)));
        col *= 1.-.11*pow(length(st-.5)*1.3,2.);
        gl_FragColor=vec4(col+dust*.021,a);
      }`,
  }));
  backdrop.frustumCulled = false;
  backdrop.renderOrder = -1;
  sky.add(backdrop);

  const dots = new T.BufferGeometry();
  const coords = [], power = [];
  let seed = 13671;
  const next = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 1050; i++) {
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
        glow=(.23+.56*power)*(.83+.17*sin(clock*1.4+position.x*5.))*(mixSky.x+mixSky.y*.55);
        gl_PointSize=density*(2.8+power*6.+power*20./max(1.,-local.z));
      }`,
    fragmentShader: `varying float glow, strength;
      void main(){
        float r=length(gl_PointCoord-.5);
        float a=(1.-smoothstep(.025,.16,r))+.32*(1.-smoothstep(0.,.5,r));
        gl_FragColor=vec4(mix(vec3(1.,.92,.65),vec3(1.,.79,.56),strength),glow*a);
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
    points.visible = archive + capture > 0;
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

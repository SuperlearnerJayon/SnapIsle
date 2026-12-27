import type { Mesh } from 'three';

type Contact = { x:number; y:number; startX:number; startY:number };
const clamp = (n:number) => Math.min(1, Math.max(-1, n));

// Coordinates use the orthographic camera's world units, independent of display size.
export function softTouch(el: HTMLCanvasElement, fx: HTMLElement, mesh: Mesh,
  spring:number, draw: () => void) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const contacts = new Map<number, Contact>();
  const position = mesh.geometry.getAttribute('position');
  const rest = position.array.slice();
  const weight = new Float32Array(position.count);
  let frame = 0, last = 0, heldUntil = 0;
  let x = 0, y = 0, dx = 0, dy = 0, pinch = 0;
  let ux = 1, uy = 0;
  function wake() {
    if (!frame) frame = requestAnimationFrame(render);
  }
  function axis() {
    let value = 0, speed = 0;
    return (target:number, dt:number) => {
      if (reduce.matches) { speed = 0; return value = target * .35; }
      // Substeps keep the spring stable when a slower phone drops a frame.
      const n = Math.ceil(dt / .65), step = dt / n;
      for (let i=0;i<n;i++) {
        speed = (speed + (target-value) * spring * 1.55 * step) * (contacts.size ? .65 : .77) ** step;
        value += speed * step;
      }
      if (Math.abs(target-value) + Math.abs(speed) < .001) {
        speed = 0;
        return value = target;
      }
      wake();
      return value;
    };
  }
  const pressure = axis(), horizontal = axis(), vertical = axis(), squeeze = axis();
  function render(time:number) {
    frame = 0;
    const dt = Math.min(2.2, Math.max(.15,(time-last)/16.67));
    last = time;
    // A tap can begin and end between two animation frames.
    const tap = !contacts.size && time < heldUntil;
    if (tap) wake();
    const k = pressure(contacts.size || tap ? 1 : 0, dt);
    const pullX = horizontal(dx, dt), pullY = vertical(dy, dt);
    const p = squeeze(pinch, dt);
    for (let i=0;i<position.count;i++) {
      const a = rest[i*3], b = rest[i*3+1], c = rest[i*3+2], w = weight[i];
      const along = a*ux+b*uy, across = a*uy-b*ux;
      // Compress along the two fingertips and bulge perpendicular to their axis.
      position.setXYZ(i,
        a*(1+.085*k) + w*(pullX-.19*k*(a-x)) + p*(-.38*along*ux+.19*across*uy),
        b*(1-.13*k) + w*(pullY-.19*k*(b-y)) + p*(-.38*along*uy-.19*across*ux),
        c*(1-.48*k*w+.2*p) - .105*k*w);
    }
    position.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
    mesh.rotation.set(-.12-pullY*.32,-.13+pullX*.42,.04*k);
    draw();
  }
  function pop(px:number,py:number,release:boolean) {
    if (reduce.matches) return;
    const u = 50+px*100/2.84, v = 50-py*100/2.84;
    function mote(kind:string) {
      const node = document.createElement('i');
      node.className = kind;
      node.style.left = u+'%';
      node.style.top = v+'%';
      fx.append(node);
      if (fx.childElementCount > 36) fx.firstElementChild?.remove();
      return node;
    }
    if (!release) {
      const ring = mote('touchRing');
      ring.animate([{transform:'scale(.32)',opacity:1},{transform:'scale(1.8)',opacity:0}],
        {duration:400,easing:'ease-out'}).onfinish = () => ring.remove();
      return;
    }
    for (let i=0;i<9;i++) {
      const node = mote(i%3 ? 'heartMote' : 'shineMote');
      const angle = i/9*Math.PI*2 + Math.random()*.3;
      const d = 42 + Math.random()*52, tx = Math.cos(angle)*d, ty = Math.sin(angle)*d;
      const tilt = 55*Math.cos(angle);
      node.style.color = ['#ffe693','#ff867c','#ef5357'][i%3];
      node.animate([
        {transform:'scale(.15)',opacity:0},
        {transform:'translate('+tx*.5+'px,'+ty*.5+'px) scale(1.1) rotate('+tilt+'deg)',opacity:1,offset:.27},
        {transform:'translate('+tx+'px,'+(ty-56)+'px) scale(.48) rotate('+(-tilt)+'deg)',opacity:0},
      ],{duration:610+Math.random()*310,easing:'ease-out',fill:'both'}).onfinish = () => node.remove();
    }
  }
  function press(a:number,b:number) {
    x = clamp(a); y = clamp(b);
    for (let i=0;i<weight.length;i++) weight[i] = Math.exp(-2.6*((rest[i*3]-x)**2+(rest[i*3+1]-y)**2));
    heldUntil = performance.now()+92;
    dx = dy = pinch = 0;
    pop(x,y,false);
    if (!reduce.matches) navigator.vibrate?.(9);
    wake();
  }
  function point(e:PointerEvent) {
    const r = el.getBoundingClientRect();
    return {x:((e.clientX-r.left)/r.width-.5)*2.84,y:(.5-(e.clientY-r.top)/r.height)*2.84};
  }
  function begin(id:number,a:number,b:number) {
    contacts.set(id, { x:a,y:b,startX:a,startY:b });
    if (contacts.size === 1) press(a,b);
    else {
      for (const c of contacts.values()) { c.startX=c.x; c.startY=c.y; }
      dx = dy = 0;
      pop(a,b,false);
      wake();
    }
  }
  function move(e:PointerEvent) {
    const c = contacts.get(e.pointerId);
    if (!c) return;
    Object.assign(c, point(e));
    const [a,b] = [...contacts.values()];
    if (b) {
      const base = Math.hypot(b.startX-a.startX,b.startY-a.startY);
      const len = Math.hypot(b.x-a.x,b.y-a.y);
      if (len > .01) { ux=(b.x-a.x)/len; uy=(b.y-a.y)/len; }
      pinch = Math.tanh((base-len)*1.65);
    } else {
      const vx = a.x-a.startX, vy = a.y-a.startY;
      const len = Math.max(.001, Math.hypot(vx,vy));
      const scale = .64*Math.tanh(len*1.9)/len;
      dx = vx*scale; dy = vy*scale;
    }
    wake();
  }
  function finish(id:number,emit:boolean) {
    const c = contacts.get(id);
    if (!c || !contacts.delete(id)) return;
    dx = dy = pinch = 0;
    if (contacts.size) {
      const [a] = contacts.values();
      a.startX = a.x; a.startY = a.y;
    } else if (emit) {
      pop(clamp(c.x),clamp(c.y),true);
      if (!reduce.matches) navigator.vibrate?.(7);
    }
    wake();
  }
  function reset() {
    contacts.clear();
    heldUntil = dx = dy = pinch = 0;
    wake();
  }
  el.onpointerdown = e => {
    if (e.button !== 0 || contacts.size >= 2) return;
    el.setPointerCapture(e.pointerId);
    const a = point(e);
    begin(e.pointerId,a.x,a.y);
  };
  el.onpointermove = move;
  el.onpointerup = e => finish(e.pointerId,true);
  el.onpointercancel = el.onlostpointercapture = e => finish(e.pointerId,false);
  el.onkeydown = e => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!e.repeat && !contacts.size) begin(-1,0,0);
    }
  };
  el.onkeyup = e => { if (e.key === 'Enter' || e.key === ' ') finish(-1,true); };
  el.onblur = reset;
  window.addEventListener('blur',reset);
  reduce.addEventListener('change',reset);
  render(performance.now());
  return () => {
    window.removeEventListener('blur',reset);
    reduce.removeEventListener('change',reset);
    cancelAnimationFrame(frame);
    fx.replaceChildren();
    el.onpointerdown = el.onpointermove = el.onpointerup = el.onpointercancel = el.onlostpointercapture = null;
    el.onkeydown = el.onkeyup = el.onblur = null;
  };
}

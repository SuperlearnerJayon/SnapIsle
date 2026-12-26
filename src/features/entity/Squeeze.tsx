'use client';
import { useEffect, useRef, useState } from 'react';
import { Hand, Heart, Sparkle } from 'lucide-react';
import './squeeze.css';
import { Loading } from '@/ui/common';
type Source = { memoryId: string } | { contributionId: string };

export function ToyButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="storyToy" aria-label="捏捏乐" onClick={onClick}>
      <Hand size={23} />
      捏捏乐
    </button>
  );
}

export default function Squeeze(source: Source) {
  const isPublic = 'contributionId' in source;
  const id = isPublic ? source.contributionId : source.memoryId;
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [phase, set] = useState<'loading' | 'error' | 'ready'>('loading');
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const el = canvas.current!,
      controller = new AbortController();
    let release = () => {};
    set('loading');
    async function start() {
      const [T, { loadKeepsake, loadPublicKeepsake }] = await Promise.all([
        import('three'),
        import('../island/scene/keepsake'),
      ]);
      if (controller.signal.aborted) return;
      const load = isPublic ? loadPublicKeepsake : loadKeepsake;
      const asset = await load(id, controller.signal);
      if (controller.signal.aborted) {
        asset.dispose();
        return;
      }
      const { mesh, spring } = asset;
      release = asset.dispose;
      const renderer = new T.WebGLRenderer({ canvas: el, antialias: true, alpha: true });
      renderer.setSize(600, 600, false);
      const scene = new T.Scene(),
        camera = new T.OrthographicCamera(-1.42, 1.42, 1.42, -1.42, 0.1, 10);
      camera.position.z = 4;
      const key = new T.DirectionalLight(0xfff4df, 2.5);
      key.position.set(-3, 4, 5);
      scene.add(key, new T.HemisphereLight(0xfffdea, 0xffdbc3, 2), mesh);
      const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
      const attr = mesh.geometry.getAttribute('position');
      const rest = attr.array.slice();
      const weights = new Float32Array(attr.count);
      const pad = stage.current!;
      const pointers = new Map<number, [number, number]>();
      let down = false,
        dx = 0,
        dy = 0,
        x = 0,
        y = 0,
        pinch = 0,
        gap = 0,
        frame = 0,
        last = 0;
      // Integrate in short substeps so release feels the same at 60 and 120 Hz.
      function axis() {
        let value = 0,
          velocity = 0;
        return {
          kick(amount: number) {
            if (!motion.matches) velocity += amount;
          },
          step(target: number, dt: number) {
            if (motion.matches) {
              velocity = 0;
              return (value = target * 0.22);
            }
            const h = dt / 3;
            for (let i = 0; i < 3; i++) {
              velocity =
                (velocity + (target - value) * spring * (down ? 2.6 : 1.55) * h) *
                Math.pow(down ? 0.52 : 0.76, h);
              value += velocity * h;
            }
            if (Math.abs(target - value) + Math.abs(velocity) < 0.001) {
              velocity = 0;
              value = target;
            } else wake();
            return value;
          },
        };
      }
      const pressure = axis(),
        dragX = axis(),
        dragY = axis(),
        stretch = axis();
      function wake() {
        if (!frame) frame = requestAnimationFrame(render);
      }
      function render(t: number) {
        frame = 0;
        const dt = Math.min(1.6, Math.max(0.1, (t - last) / 16.67));
        last = t;
        const k = pressure.step(down ? 1 : 0, dt);
        const pullX = dragX.step(down ? dx : 0, dt),
          pullY = dragY.step(down ? dy : 0, dt);
        const squash = stretch.step(down ? pinch : 0, dt);
        const sx = 1 + 0.107 * k + 0.16 * squash,
          sy = 1 - 0.145 * k - 0.16 * squash;
        for (let i = 0; i < attr.count; i++) {
          const a = rest[i * 3],
            b = rest[i * 3 + 1],
            c = rest[i * 3 + 2],
            w = weights[i];
          // Push material away from the finger and carry nearby vertices with it.
          attr.setXYZ(
            i,
            a * sx + (pullX + (a - x) * 0.21 * k) * w,
            b * sy + (pullY + (b - y) * 0.21 * k) * w,
            c * (1 + 0.19 * k - 0.65 * k * w),
          );
        }
        attr.needsUpdate = true;
        mesh.geometry.computeVertexNormals();
        mesh.rotation.set(-0.1 - pullY * 0.41, -0.1 + pullX * 0.54, 0.04 * k);
        renderer.render(scene, camera);
      }
      function point(e: PointerEvent): [number, number] {
        const r = el.getBoundingClientRect();
        return [((e.clientX - r.left) / r.width - 0.5) * 2.84, (0.5 - (e.clientY - r.top) / r.height) * 2.84];
      }
      function glint() {
        pad.style.setProperty('--glint-x', 50 + (x + 0.75 * dx) * 35 + '%');
        pad.style.setProperty('--glint-y', 50 - (y + 0.75 * dy) * 35 + '%');
      }
      function press(a: number, b: number) {
        const radius = Math.max(1, Math.hypot(a, b) / 0.93);
        x = a / radius;
        y = b / radius;
        for (let i = 0; i < attr.count; i++) {
          weights[i] = Math.exp(-2.5 * ((rest[i * 3] - x) ** 2 + (rest[i * 3 + 1] - y) ** 2));
        }
        dx = dy = pinch = 0;
        down = true;
        glint();
        pad.dataset.pressed = 'true';
        if (!motion.matches) navigator.vibrate?.(8);
        wake();
      }
      function loose(emit: boolean) {
        if (!down) return;
        down = false;
        delete pad.dataset.pressed;
        if (emit && !motion.matches) {
          // Even a very short tap between frames should leave a soft bounce.
          pressure.kick(0.22);
          stretch.kick(0.12);
          navigator.vibrate?.(10);
          pad.querySelectorAll<HTMLElement>('.gelBits svg').forEach((bit, i) => {
            bit.getAnimations().forEach((a) => a.cancel());
            const a = i * Math.PI * 0.25;
            const u = Math.cos(a) * (72 + 12 * (i % 3)),
              v = Math.sin(a) * 62 - 55;
            bit.animate(
              [
                { opacity: 0, transform: 'scale(.3)' },
                {
                  opacity: 1,
                  transform: 'translate(' + u * 0.65 + 'px,' + (v * 0.65 - 18) + 'px) scale(1.1)',
                  offset: 0.32,
                },
                {
                  opacity: 0,
                  transform: 'translate(' + u + 'px,' + v + 'px) rotate(' + u * 0.65 + 'deg) scale(.5)',
                },
              ],
              { duration: 650 + 25 * i, easing: 'ease-out' },
            );
          });
        }
        wake();
      }
      el.onpointerdown = (e) => {
        if (e.button !== 0 || pointers.size >= 2) return;
        e.preventDefault();
        el.setPointerCapture(e.pointerId);
        const pos = point(e);
        pointers.set(e.pointerId, pos);
        if (pointers.size === 1) press(...pos);
        else {
          const [a, b] = Array.from(pointers.values());
          gap = Math.hypot(a[0] - b[0], a[1] - b[1]);
        }
      };
      el.onpointermove = (e) => {
        if (!pointers.has(e.pointerId)) return;
        pointers.set(e.pointerId, point(e));
        const [a, b] = Array.from(pointers.values());
        if (b) pinch = Math.tanh((gap - Math.hypot(a[0] - b[0], a[1] - b[1])) * 1.7);
        const u = a[0] - x,
          v = a[1] - y,
          r = Math.hypot(u, v);
        const pull = (0.54 * Math.tanh(2 * r)) / (r || 1);
        dx = u * pull;
        dy = v * pull;
        glint();
        wake();
      };
      el.onlostpointercapture =
        el.onpointerup =
        el.onpointercancel =
          (e) => {
            if (!pointers.delete(e.pointerId)) return;
            if (pointers.size === 0) loose(e.type === 'pointerup');
            else press(...Array.from(pointers.values())[0]);
          };
      el.onkeydown = (e) => {
        if (['Enter', ' '].includes(e.key)) {
          e.preventDefault();
          if (!e.repeat && !down) press(0, 0);
        }
      };
      el.onkeyup = (e) => {
        if (!pointers.size && ['Enter', ' '].includes(e.key)) loose(true);
      };
      function reset() {
        pointers.clear();
        loose(false);
      }
      el.onblur = reset;
      motion.addEventListener('change', wake);
      window.addEventListener('blur', reset);
      release = () => {
        motion.removeEventListener('change', wake);
        window.removeEventListener('blur', reset);
        cancelAnimationFrame(frame);
        delete pad.dataset.pressed;
        asset.dispose();
        renderer.dispose();
        el.onpointerdown =
          el.onpointermove =
          el.onlostpointercapture =
          el.onpointerup =
          el.onpointercancel =
          el.onkeydown =
          el.onkeyup =
          el.onblur =
            null;
      };
      render(performance.now());
      set('ready');
    }
    start().catch(() => {
      if (!controller.signal.aborted) set('error');
    });
    return () => {
      controller.abort();
      release();
    };
  }, [id, isPublic, attempt]);
  return (
    <div className="squeeze">
      <div className="gelPad" ref={stage}>
        <canvas
          ref={canvas}
          hidden={phase !== 'ready'}
          tabIndex={0}
          role="button"
          aria-label="按住揉捏纪念章"
        />
        <div className="gelBits" aria-hidden="true">
          {Array.from({ length: 8 }, (_, i) =>
            i % 2 ? (
              <Sparkle key={i} size={16} fill="currentColor" />
            ) : (
              <Heart key={i} size={13 + i} fill="currentColor" />
            ),
          )}
        </div>
      </div>
      {phase === 'ready' ? (
        <small>按住拖一拖，松手让它弹回来</small>
      ) : (
        <Loading
          error={
            phase === 'error'
              ? isPublic
                ? '捏捏乐暂时打不开，照片可能已撤回。'
                : '这枚纪念章暂时打不开，原片仍在。'
              : undefined
          }
          retry={() => retry((n) => n + 1)}
        />
      )}
    </div>
  );
}

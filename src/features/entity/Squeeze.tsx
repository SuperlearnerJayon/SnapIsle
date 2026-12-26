'use client';
import { useEffect, useRef, useState } from 'react';
import { Hand } from 'lucide-react';
import { Loading } from '@/ui/common';
type Source = { memoryId: string } | { contributionId: string };

export function ToyButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="storyToy" aria-label="捏捏乐" onClick={onClick}>
      <Hand size={23} />捏捏乐
    </button>
  );
}

export default function Squeeze(source: Source) {
  const isPublic = 'contributionId' in source;
  const id = isPublic ? source.contributionId : source.memoryId;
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
      let down = false, dx = 0, dy = 0, frame = 0, last = 0;

      // Each axis keeps its own momentum when the finger changes direction or lifts.
      function axis() {
        let value = 0, velocity = 0;
        return (target: number, dt: number) => {
          if (motion.matches) {
            velocity = 0;
            value = target * 0.32;
            return value;
          }
          velocity = (velocity + (target - value) * spring * dt) * Math.pow(down ? 0.64 : 0.72, dt);
          value += velocity * dt;
          if (Math.abs(target - value) + Math.abs(velocity) < 0.001) {
            value = target;
            velocity = 0;
          } else wake();
          return value;
        };
      }
      const pressure = axis(), dragX = axis(), dragY = axis();
      function render(t: number) {
        frame = 0;
        const dt = Math.min(1.5, Math.max(0.1, (t - last) / 16.67));
        last = t;
        const k = pressure(down ? 1 : 0, dt);
        const pullX = dragX(down ? dx : 0, dt), pullY = dragY(down ? dy : 0, dt);
        for (let i = 0; i < attr.count; i++) {
          const a = rest[i * 3], b = rest[i * 3 + 1], c = rest[i * 3 + 2];
          const weight = weights[i];
          attr.setXYZ(i,
            a * (1 + k * 0.1) + pullX * weight,
            b * (1 - k * 0.14) + pullY * weight,
            c * (1 - 0.55 * k * weight),
          );
        }
        attr.needsUpdate = true;
        mesh.geometry.computeVertexNormals();
        mesh.rotation.set(-0.12 - pullY * 0.46, -0.13 + pullX * 0.6, 0.05 * k);
        renderer.render(scene, camera);
      }
      function wake() {
        if (!frame) frame = requestAnimationFrame(render);
      }
      function press(x: number, y: number) {
        for (let i = 0; i < attr.count; i++) {
          weights[i] = Math.exp(-2.2 * ((rest[i * 3] - x) ** 2 + (rest[i * 3 + 1] - y) ** 2));
        }
        down = true;
        dx = dy = 0;
        wake();
      }
      function point(e: PointerEvent): [number, number] {
        const r = el.getBoundingClientRect();
        return [
          ((e.clientX - r.left) / r.width - 0.5) * 2.84,
          (0.5 - (e.clientY - r.top) / r.height) * 2.84,
        ];
      }
      let x = 0, y = 0;
      el.onpointerdown = (e) => {
        if (!e.isPrimary || e.button !== 0) return;
        el.setPointerCapture(e.pointerId);
        [x, y] = point(e);
        press(x, y);
        if (!motion.matches) navigator.vibrate?.(9);
      };
      el.onpointermove = (e) => {
        if (down && e.isPrimary) {
          const [a, b] = point(e);
          dx = 0.5 * Math.tanh(2 * (a - x));
          dy = 0.5 * Math.tanh(2 * (b - y));
          wake();
        }
      };
      el.onlostpointercapture =
        el.onpointerup =
        el.onpointercancel =
          (e) => {
            if (e.isPrimary) {
              down = false;
              wake();
            }
          };
      el.onkeydown = (e) => {
        if (['Enter', ' '].includes(e.key)) {
          e.preventDefault();
          if (!e.repeat) press(0, 0);
        }
      };
      function reset() {
        down = false;
        wake();
      }
      el.onkeyup = (e) => {
        if (e.key === 'Enter' || e.key === ' ') reset();
      };
      el.onblur = reset;
      motion.addEventListener('change', wake);
      window.addEventListener('blur', reset);
      release = () => {
        motion.removeEventListener('change', wake);
        window.removeEventListener('blur', reset);
        cancelAnimationFrame(frame);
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
      <canvas
        ref={canvas}
        hidden={phase !== 'ready'}
        tabIndex={0}
        role="button"
        aria-label="按住揉捏纪念章"
      />
      {phase === 'ready' ? (
        <small>按住拖一拖，松手让它弹回来</small>
      ) : (
        <Loading
          error={phase === 'error'
            ? isPublic ? '捏捏乐暂时打不开，照片可能已撤回。' : '这枚纪念章暂时打不开，原片仍在。'
            : undefined}
          retry={() => retry((n) => n + 1)}
        />
      )}
    </div>
  );
}

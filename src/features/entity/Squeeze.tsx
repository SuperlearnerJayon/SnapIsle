'use client';
import { useEffect, useRef, useState } from 'react';
import { Loading } from '@/ui/common';
type Source = { memoryId: string } | { contributionId: string };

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
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const attr = mesh.geometry.getAttribute('position'),
        rest = attr.array.slice();
      let x = 0,
        y = 0,
        dx = 0,
        dy = 0,
        down = false,
        k = 0,
        speed = 0,
        frame = 0,
        last = 0;
      function render(t: number) {
        const dt = Math.min(1.5, (t - last) / 16.67 || 1);
        last = t;
        speed = reduced ? 0 : (speed + ((down ? 1 : 0) - k) * spring * dt) * Math.pow(0.73, dt);
        k = reduced ? (down ? 0.32 : 0) : k + speed * dt;
        const moving = !reduced && Math.abs(k - (down ? 1 : 0)) + Math.abs(speed) > 0.002;
        if (!moving && !down) k = speed = 0;
        for (let i = 0; i < attr.count; i++) {
          const a = rest[i * 3],
            b = rest[i * 3 + 1],
            c = rest[i * 3 + 2];
          const weight = Math.exp(-2.2 * ((a - x) ** 2 + (b - y) ** 2));
          attr.setXYZ(
            i,
            a * (1 + k * 0.09) + dx * weight * k,
            b * (1 - k * 0.12) + dy * weight * k,
            c * (1 - 0.53 * k * weight),
          );
        }
        attr.needsUpdate = true;
        mesh.geometry.computeVertexNormals();
        mesh.rotation.set(-0.12 - dy * 0.46 * k, -0.13 + dx * 0.6 * k, 0.05 * k);
        renderer.render(scene, camera);
        frame = moving ? requestAnimationFrame(render) : 0;
      }
      function wake() {
        if (!frame) {
          last = performance.now();
          frame = requestAnimationFrame(render);
        }
      }
      function point(e: PointerEvent) {
        const r = el.getBoundingClientRect();
        return [
          ((e.clientX - r.left) / r.width - 0.5) * 2.84,
          (0.5 - (e.clientY - r.top) / r.height) * 2.84,
        ];
      }
      el.onpointerdown = (e) => {
        if (!e.isPrimary || e.button !== 0) return;
        el.setPointerCapture(e.pointerId);
        down = true;
        [x, y] = point(e);
        dx = dy = 0;
        if (!reduced) navigator.vibrate?.(9);
        wake();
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
          down = true;
          wake();
        }
      };
      function reset() {
        down = false;
        wake();
      }
      el.onkeyup = el.onblur = reset;
      window.addEventListener('blur', reset);
      release = () => {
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

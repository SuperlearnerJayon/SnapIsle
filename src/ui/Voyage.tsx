'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { useDaylight } from '@/features/island/Lighting';
import type { coast, Port } from './Voyage.scene';
import styles from './Voyage.module.css';

function port(path: string): Port | undefined {
  switch (path) {
    case '/': return 'island';
    case '/map': return 'map';
    case '/capture': return 'capture';
    case '/archive': return 'archive';
    case '/me': return 'me';
    default: if (path.startsWith('/visit/')) return 'visit';
  }
}

/** 路由由 Next 管理。镜头跟随已生效的地址，不拦截链接、手势或浏览器返回。 */
export function Voyage() {
  const path = usePathname();
  const { light } = useDaylight();
  const surface = useRef<HTMLCanvasElement>(null);
  const scene = useRef<ReturnType<typeof coast> | null>(null);
  const here = useRef(port(path));
  const sky = useRef(light);
  useLayoutEffect(() => {
    const next = port(path);
    if (next === 'visit' && !here.current) scene.current?.arrive('me', false);
    if (!next && here.current === undefined) return;
    scene.current?.arrive(next, !document.hidden);
    here.current = next;
  }, [path]);
  useEffect(() => {
    sky.current = light;
    scene.current?.weather(light);
  }, [light]);
  useEffect(() => {
    const canvas = surface.current!;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let closed = false;
    function stop() {
      scene.current?.destroy();
      scene.current = null;
    }
    async function start() {
      if (motion.matches || closed || scene.current) return;
      try {
        const { coast } = await import('./Voyage.scene');
        if (motion.matches || closed || scene.current) return;
        const context = canvas.getContext('webgl2', { antialias: true, powerPreference: 'low-power' });
        if (!context || context.isContextLost()) return;
        const view = coast(canvas, context);
        scene.current = view;
        view.weather(sky.current);
        view.arrive(here.current, false);
      } catch (error) {
        stop();
        console.warn('[SnapIsle] 无法绘制转场，使用静态背景', error);
      }
    }
    function preference() { if (motion.matches) stop(); else void start(); }
    function resize() { scene.current?.refresh(); }
    function visibility() { if (!document.hidden) scene.current?.arrive(here.current, false); }
    function lost(event: Event) { event.preventDefault(); stop(); }
    const life = new AbortController();
    const { signal } = life;
    motion.addEventListener('change', preference, { signal });
    window.addEventListener('resize', resize, { signal });
    document.addEventListener('visibilitychange', visibility, { signal });
    canvas.addEventListener('webglcontextlost', lost, { signal });
    canvas.addEventListener('webglcontextrestored', start, { signal });
    void start();
    return () => { closed = true; life.abort(); stop(); };
  }, []);
  return <canvas className={styles.sky} aria-hidden="true" ref={surface} />;
}

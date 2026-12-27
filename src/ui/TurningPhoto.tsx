'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { paper } from './paper';
import styles from './TurningPhoto.module.css';

type Props = {
  src: string;
  alt: string;
  index: number;
  sources: string[];
  onLoad?: (ok: boolean) => void;
};

/** 只有仍在当前相册的前一张照片可以翻过来。没有 WebGL 时仍可直接翻阅、放大原片。 */
export function TurningPhoto({ src, alt, index, sources, onLoad }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<ReturnType<typeof paper>>(undefined);
  const previous = useRef<{ image: HTMLImageElement; index: number } | null>(null);
  const [failed, fail] = useState('');
  const list = sources.join('\n');
  useLayoutEffect(() => {
    engine.current?.stop();
    previous.current = null;
  }, [list]);
  useEffect(() => {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const stop = () => engine.current?.stop();
    motion.addEventListener('change', stop);
    return () => {
      motion.removeEventListener('change', stop);
      engine.current?.destroy();
      engine.current = undefined;
    };
  }, []);
  useEffect(() => {
    if (sources.length < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let cancelled = false;
    void import('./paper').then(({ paper }) => {
      if (!cancelled && canvas.current && !engine.current) engine.current = paper(canvas.current);
    }).catch(() => { /* 网络或显卡受限时保留原生照片 */ });
    return () => { cancelled = true; };
  }, [sources.length]);
  return <span className={styles.print}>
    {failed === src ? <span role="img" aria-label="照片暂不可见">照片暂不可见</span> : (
      <img key={src} src={src} alt={alt} draggable={false} onError={() => {
        engine.current?.stop();
        fail(src);
        onLoad?.(false);
      }} onLoad={event => {
        const before = previous.current;
        previous.current = { image: event.currentTarget, index };
        onLoad?.(true);
        if (before && before.index !== index && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
          engine.current?.flip(before.image, Math.sign(index - before.index));
        }
      }} />
    )}
    <canvas ref={canvas} hidden aria-hidden="true" />
  </span>;
}

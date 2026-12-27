import { useEffect, useLayoutEffect, useRef } from 'react';
import { ArrowUpRight, Rotate3D, X } from 'lucide-react';
import { dateText } from '@/ui/common';
import type { Scene } from './scene/three.js';
import type { IslandPiece } from './scene/model';

type Props = {
  item: IslandPiece;
  scene: Scene;
  date?: string;
  fresh?: boolean;
  open: () => void;
  close: () => void;
};

export function Keepsake({ item, scene, date, fresh, open, close }: Props) {
  const card = useRef<HTMLDivElement>(null);
  const face = useRef<HTMLDivElement>(null);
  const hold = useRef<number | undefined>(undefined);
  const origin = useRef({ x:0, y:0 });
  const pointers = useRef(new Map<number, {x: number; y: number}>()).current;
  const angles = useRef({ x: -10, y: -17 }).current;
  const entrance = useRef(0);
  const stop = () => window.clearTimeout(hold.current);
  const gap = () => {
    const [a,b] = [...pointers.values()];
    return Math.max(1, Math.hypot(a.x-b.x, a.y-b.y));
  };
  function rotate() {
    face.current!.style.setProperty('--glint', 50 + 67 * Math.sin(angles.y * Math.PI / 180) + '%');
    face.current!.style.transform = 'rotateX(' + angles.x + 'deg) rotateY(' + angles.y + 'deg)';
  }
  useLayoutEffect(() => {
    scene.attach(item.id, card.current!);
    return () => { stop(); scene.attach(); };
  }, [item, scene]);
  useLayoutEffect(() => {
    const start = performance.now();
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    function arrive(time: number) {
      const t = still ? 1 : Math.min(1, Math.max(0, (time - start) / 950));
      const turn = (1 - t) ** 2 * Math.cos(4.2 * t);
      angles.x = -10 + 23 * turn;
      angles.y = -17 + 61 * turn;
      rotate();
      if (t < 1) entrance.current = requestAnimationFrame(arrive);
    }
    arrive(start);
    return () => cancelAnimationFrame(entrance.current);
  }, [item.id]);
  useEffect(() => {
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [close]);
  return <div className="isleTag" ref={card} onWheel={e => scene.zoomByRatio(Math.exp(-e.deltaY * .0017))}>
    <div className="tagBody">
      <button className="tagClose" aria-label="收起名牌" onClick={close}><X size={15}/></button>
      <div className="tagRotor" role="group" aria-label={item.title + '，拖动旋转，长按查看档案'} tabIndex={0}
        onContextMenu={e => e.preventDefault()}
        onKeyDown={e => {
          if (e.key === 'Enter') return open();
          if (!e.key.startsWith('Arrow')) return;
          e.preventDefault();
          cancelAnimationFrame(entrance.current);
          angles.y += e.key === 'ArrowLeft' ? -20 : e.key === 'ArrowRight' ? 20 : 0;
          angles.x += e.key === 'ArrowUp' ? 20 : e.key === 'ArrowDown' ? -20 : 0;
          rotate();
        }}
        onPointerDown={e => {
          if (e.button !== 0) return;
          cancelAnimationFrame(entrance.current);
          e.currentTarget.setPointerCapture(e.pointerId);
          pointers.set(e.pointerId, { x:e.clientX, y:e.clientY });
          stop();
          if (pointers.size === 1) {
            origin.current = { x:e.clientX, y:e.clientY };
            hold.current = window.setTimeout(open, 550);
          }
        }}
        onPointerMove={e => {
          const last = pointers.get(e.pointerId);
          if (!last) return;
          const dx = e.clientX-last.x, dy = e.clientY-last.y;
          if (dx === 0 && dy === 0) return;
          const distance = pointers.size === 2 ? gap() : 0;
          if (distance || Math.hypot(e.clientX-origin.current.x, e.clientY-origin.current.y) > 5) stop();
          pointers.set(e.pointerId, { x:e.clientX, y:e.clientY });
          if (distance) return scene.zoomByRatio(gap()/distance);
          angles.x -= dy * .48;
          angles.y += dx * .64;
          rotate();
        }}
        onLostPointerCapture={e => { stop(); pointers.delete(e.pointerId); }}
        onPointerUp={e => { stop(); pointers.delete(e.pointerId); }}
        onPointerCancel={e => { stop(); pointers.delete(e.pointerId); }}>
        <div ref={face} className="tagFaces">
          {[-3,-2,-1,0,1,2,3].map(z => <i key={z} style={{ transform: 'translateZ(' + z + 'px)' }} aria-hidden/>)}
          <div><Rotate3D className="tagGrip" size={15} aria-hidden/><img src={item.cover} draggable={false} alt="" />
            <span><b>{item.title}</b><small>{fresh ? '有人拍到了它' : date ? dateText(date) : '岛上的珍藏'}</small></span>
          </div>
          <div className="tagReverse"><img src="/favicon.svg" alt="" draggable={false} />
            <span><b>{item.title}</b><small>{item.entityId ? '大家也见过' : '只留给自己'}</small></span>
          </div>
        </div>
      </div>
      <button className="tagLink" onClick={open}>查看档案 <ArrowUpRight size={14}/></button>
    </div>
  </div>;
}

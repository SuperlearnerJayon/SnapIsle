'use client';

import Link from 'next/link';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { ArrowUpRight, Feather, Images, LockKeyhole, MapPin, Rotate3D, X } from 'lucide-react';
import { api } from '@/client/api';
import { useResource } from '@/client/useResource';
import type { PersonalEntity } from '@/contracts/types';
import { dateText, Photo } from '@/ui/common';
import styles from './MemoryTag.module.css';

type Point = { x: number; y: number };
type Props = {
  item: PersonalEntity;
  /** Scene projection in client CSS pixels; null for the photo directory. */
  anchor: () => Point | null;
  close: () => void;
  open: () => void;
};

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max));

function position(point: Point | null, w: number, h: number) {
  const { innerWidth: width, innerHeight: height } = window;
  if (!point) return { x: (width - w) / 2, y: (height - h) / 2 };
  const edge = 14, gap = 32;
  point = { x: clamp(point.x, 0, width), y: clamp(point.y, 0, height) };
  const x = clamp(point.x - w / 2, edge, width - w - edge);
  const above = point.y - h - gap;
  // Keep the tag above the subject when only the thread needs shortening.
  if (point.y >= edge + h + 12) return { x, y: Math.max(edge, above) };
  // A short landscape viewport can fit the tag beside the keepsake instead.
  const y = clamp(point.y - h / 2, edge, height - h - edge);
  if (point.x + gap + w <= width - edge) return { x: point.x + gap, y };
  if (point.x - gap - w >= edge) return { x: point.x - gap - w, y };
  if (point.y + gap + h <= height - edge) return { x, y: point.y + gap };
  return { x, y: point.y > height / 2 ? edge : height - h - edge };
}

function useProjection(anchor: Props['anchor']) {
  const layer = useRef<HTMLDivElement>(null);
  const tag = useRef<HTMLDivElement>(null);
  const thread = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = layer.current!, el = tag.current!, line = thread.current!;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame: number;
    let previous: Point | null | undefined;
    let placed: Point | undefined;
    let last = performance.now();
    function tick(now: number) {
      frame = requestAnimationFrame(tick);
      const elapsed = Math.max(0, now - last);
      last = now;
      if (el.dataset.dragging) return;
      const p = anchor();
      if (previous !== undefined && p?.x === previous?.x && p?.y === previous?.y) return;
      const w = el.offsetWidth, h = el.offsetHeight;
      let { x, y } = position(p, w, h);
      // Ease across a change of side while the camera is still approaching.
      if (placed && !reduced.matches && Math.hypot(x - placed.x, y - placed.y) > 0.5) {
        const lag = Math.exp(-elapsed / 48);
        x += (placed.x - x) * lag;
        y += (placed.y - y) * lag;
        previous = undefined;
      } else {
        previous = p && { ...p };
      }
      placed = { x, y };
      el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      root.style.transformOrigin = `${p?.x ?? x + w / 2}px ${p?.y ?? y + h / 2}px`;
      line.hidden = !p;
      if (p) {
        const dx = clamp(p.x, x + 20, x + w - 20) - p.x;
        const dy = clamp(p.y, y + 20, y + h - 20) - p.y;
        line.style.width = `${Math.hypot(dx, dy)}px`;
        line.style.transform = `translate(${p.x}px, ${p.y}px) rotate(${Math.atan2(dy, dx)}rad)`;
      }
    }
    const resize = () => { previous = placed = undefined; };
    tick(performance.now());
    window.addEventListener('resize', resize);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
    };
  }, [anchor]);
  return { layer, tag, thread };
}

// The scene also dismisses the tag directly (blank tap or Escape). Let it
// release the camera immediately; only an inert image of the tag fades out.
function retract(layer: HTMLDivElement) {
  const host = layer.parentElement;
  queueMicrotask(() => {
    if (layer.isConnected || !host?.isConnected || document.hidden ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const copy = layer.cloneNode(true) as HTMLDivElement;
    copy.inert = true;
    copy.setAttribute('aria-hidden', 'true');
    host.append(copy);
    const exit = copy.animate([
      { opacity: 1, transform: 'scale(1)' },
      { opacity: 0, transform: 'scale(.38)' },
    ], { duration: 190, easing: 'cubic-bezier(.42,0,.78,.38)', fill: 'forwards' });
    exit.onfinish = exit.oncancel = () => copy.remove();
  });
}

function IslandStamp() {
  return (
    <svg className={styles.stamp} aria-hidden="true" viewBox="0 0 56 56" fill="none" stroke="currentColor" strokeLinecap="round">
      <circle cx="28" cy="28" r="25" strokeDasharray="1 3" />
      <circle cx="28" cy="28" r="22" />
      <circle cx="35" cy="21" r="5" stroke="none" fill="currentColor" />
      <path d="M10 32q10-13 18-6t16 6M14 35q4-3 8 0t8 0 8 0 5 0M21 40q4-3 8 0t8 0M22 24l-1-8m-6 5q2-6 6-5t6 2m-9-6 3 4 3-4" />
    </svg>
  );
}

export default function MemoryTag(props: Props) {
  return <Tag key={props.item.primaryMemoryId} {...props} />;
}

function Tag({ item, anchor, close, open }: Props) {
  const { primaryMemoryId, personalEntityId, ownerUserId } = item;
  const { data, error, reload } = useResource(useCallback(async () => {
    const result = await (await api()).memory(primaryMemoryId);
    const { memory } = result;
    if (
      memory.memoryId !== primaryMemoryId ||
      memory.personalEntityId !== personalEntityId ||
      memory.ownerUserId !== ownerUserId
    ) {
      throw new Error('找不到这次相遇');
    }
    return result;
  }, [primaryMemoryId, personalEntityId, ownerUserId]));
  const memory = data?.memory;
  const current = data?.personalEntity ?? item;
  const { layer, tag, thread } = useProjection(anchor);
  const [turn, setTurn] = useState(0);
  const back = turn % 2 !== 0;
  const drag = useRef<(Point & { id: number; distance: number }) | null>(null);

  const reset = useCallback(() => {
    drag.current = null;
    const el = tag.current;
    if (!el) return;
    delete el.dataset.dragging;
    el.style.removeProperty('--drag');
  }, [tag]);

  useLayoutEffect(() => {
    const trigger = document.activeElement;
    const el = tag.current!;
    const root = layer.current!;
    el.focus({ preventScroll: true });
    return () => {
      retract(root);
      if (el.contains(document.activeElement) && trigger instanceof HTMLElement) trigger.focus({ preventScroll: true });
    };
  }, [layer, tag]);

  useEffect(() => {
    function interrupt(e: globalThis.PointerEvent) {
      if (!drag.current || drag.current.id === e.pointerId) return;
      // The second finger may land directly on the canvas.
      reset();
      e.preventDefault();
      e.stopPropagation();
    }
    function escape(e: KeyboardEvent) {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('dialog[open]')) return;
      e.preventDefault();
      close();
    }
    window.addEventListener('pointerdown', interrupt, true);
    window.addEventListener('blur', reset);
    window.addEventListener('keydown', escape, true);
    document.addEventListener('visibilitychange', reset);
    return () => {
      window.removeEventListener('pointerdown', interrupt, true);
      window.removeEventListener('blur', reset);
      window.removeEventListener('keydown', escape, true);
      document.removeEventListener('visibilitychange', reset);
    };
  }, [close, reset]);

  function flip(direction = 1) {
    tag.current?.focus({ preventScroll: true });
    setTurn(n => n + direction);
    reset();
  }
  function down(e: PointerEvent<HTMLDivElement>) {
    e.stopPropagation();
    if (e.button !== 0 || !e.isPrimary || (e.target as Element).closest('button, a')) return;
    const el = e.currentTarget;
    e.preventDefault();
    el.focus({ preventScroll: true });
    el.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, distance: el.offsetWidth * 0.62 };
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    e.stopPropagation();
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    const el = e.currentTarget;
    if (!el.dataset.dragging) {
      if (Math.hypot(dx, dy) < 7) return;
      if (Math.abs(dy) >= Math.abs(dx)) return reset();
      el.dataset.dragging = 'true';
    }
    el.style.setProperty('--drag', `${clamp(dx / d.distance, -1, 1) * 180}deg`);
  }
  function end(e: PointerEvent<HTMLDivElement>) {
    e.stopPropagation();
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    if (e.type === 'pointerup' && Math.abs(dx) > d.distance * 0.4 && Math.abs(dx) > Math.abs(e.clientY - d.y))
      flip(Math.sign(dx));
    else reset();
  }

  const date = memory ? <time dateTime={memory.takenAt}>{dateText(memory.takenAt)}</time> : error ? (
    <button type="button" onClick={reload}>读取失败，重试</button>
  ) : '正在读相遇…';
  const original = <button type="button" onClick={open}><Images size={16} />查看原片</button>;
  const dismiss = (
    <button className={styles.close} type="button" aria-label="关闭名牌" onClick={close}>
      <X size={18} />
    </button>
  );
  const note = memory ? memory.note.trim() || '那天，只留下一张照片。' : error ? '暂时读不到这页手记' : '';

  return (
    <div className={styles.layer} ref={layer}>
      <div aria-hidden="true" className={styles.thread} ref={thread} />
      <div
        ref={tag}
        className={styles.tag}
        role="dialog"
        aria-label={`${current.privateName}的相遇名牌`}
        tabIndex={-1}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}
        onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) reset(); }}
        onWheel={e => e.stopPropagation()}
        onContextMenu={e => { e.preventDefault(); e.stopPropagation(); }}
        onClick={e => e.stopPropagation()}
        onDragStart={e => e.preventDefault()}
        onKeyDown={e => {
          if (e.key === 'Escape') return;
          e.stopPropagation();
          if (!e.repeat && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
            e.preventDefault();
            flip(e.key === 'ArrowLeft' ? -1 : 1);
          }
        }}
      >
        <div className={styles.lift}>
          <div className={styles.card} style={{ transform: `rotateY(calc(${turn * 180}deg + var(--drag, 0deg)))` }}>
            <div className={styles.paper} aria-hidden="true" />
            <div className={styles.edge} aria-hidden="true" />
            <div className={styles.front} inert={back} aria-hidden={back}>
              <div className={styles.photo}>
                <Photo src={(memory?.media ?? item.coverMedia).thumbUrl} alt={current.privateName} />
              </div>
              {dismiss}
              <div className={styles.caption}>
                <h2 title={current.privateName}>{current.privateName}</h2>
                <div>初遇 · {date}</div>
                <IslandStamp />
              </div>
              <div className={styles.actions}>
                {original}
                <button type="button" className={styles.primary} onClick={() => flip()}><Rotate3D size={17} />翻面</button>
              </div>
            </div>
            <div className={styles.back} inert={!back} aria-hidden={!back}>
              <IslandStamp />
              {dismiss}
              {current.entityId && (
                <button className={styles.original} type="button" aria-label="查看原片" onClick={open}>
                  <Images size={17} />
                </button>
              )}
              <h2><Feather size={17} />相遇手记</h2>
              <div className={styles.date}>{date}</div>
              <p title={memory?.note}>{note}</p>
              <div className={styles.info} title={memory?.location?.zoneLabel}>
                <MapPin size={14} />{memory?.location?.zoneLabel || (memory ? '未记录地点' : '…')}
              </div>
              <div className={styles.info}>
                {current.entityId ? '公共名 · ' + current.publicCurrentName : <><LockKeyhole size={14} />只在我的岛上</>}
              </div>
              <div className={styles.actions}>
                <button type="button" onClick={() => flip(-1)}><Rotate3D size={17} />翻回正面</button>
                {current.entityId ? (
                  <Link className={styles.primary} href={'/e/' + encodeURIComponent(current.entityId)}>
                    翻开档案<ArrowUpRight size={16} />
                  </Link>
                ) : original}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

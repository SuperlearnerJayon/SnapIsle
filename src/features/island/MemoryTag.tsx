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
  if (above >= edge) return { x, y: Math.min(above, height - h - edge) };
  if (point.y + gap + h <= height - edge) return { x, y: Math.max(edge, point.y + gap) };
  // A short landscape viewport can fit the tag beside the keepsake instead.
  const y = clamp(point.y - h / 2, edge, height - h - edge);
  if (point.x + gap + w <= width - edge) return { x: point.x + gap, y };
  if (point.x - gap - w >= edge) return { x: point.x - gap - w, y };
  return { x, y: point.y > height / 2 ? edge : height - h - edge };
}

function useProjection(anchor: Props['anchor']) {
  const tag = useRef<HTMLDivElement>(null);
  const thread = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = tag.current!, line = thread.current!;
    let frame: number;
    let previous: Point | null | undefined;
    function place(force = false) {
      const p = anchor();
      if (!force && previous !== undefined && p?.x === previous?.x && p?.y === previous?.y) return;
      previous = p && { ...p };
      const w = el.offsetWidth, h = el.offsetHeight;
      const { x, y } = position(p, w, h);
      el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      line.hidden = !p;
      if (p) {
        const dx = x + w / 2 - p.x, dy = y + h / 2 - p.y;
        line.style.width = `${Math.hypot(dx, dy)}px`;
        line.style.transform = `translate(${p.x}px, ${p.y}px) rotate(${Math.atan2(dy, dx)}rad)`;
      }
    }
    function tick() {
      place();
      frame = requestAnimationFrame(tick);
    }
    const resize = () => place(true);
    tick();
    window.addEventListener('resize', resize);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
    };
  }, [anchor]);
  return { tag, thread };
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
  const { tag, thread } = useProjection(anchor);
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
    el.focus({ preventScroll: true });
    return () => {
      if (el.contains(document.activeElement) && trigger instanceof HTMLElement) trigger.focus({ preventScroll: true });
    };
  }, [tag]);

  useEffect(() => {
    function interrupt(e: globalThis.PointerEvent) {
      if (!drag.current || drag.current.id === e.pointerId) return;
      // The second finger may land directly on the canvas.
      reset();
      e.preventDefault();
      e.stopPropagation();
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open]')) close();
    }
    window.addEventListener('pointerdown', interrupt, true);
    window.addEventListener('blur', reset);
    window.addEventListener('keydown', escape);
    document.addEventListener('visibilitychange', reset);
    return () => {
      window.removeEventListener('pointerdown', interrupt, true);
      window.removeEventListener('blur', reset);
      window.removeEventListener('keydown', escape);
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
    <>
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
    </>
  );
}

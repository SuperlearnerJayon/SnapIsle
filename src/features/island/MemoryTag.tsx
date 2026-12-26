'use client';

import Link from 'next/link';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { ArrowUpRight, Feather, LockKeyhole, MapPin } from 'lucide-react';
import { api } from '@/client/api';
import { useResource } from '@/client/useResource';
import type { PersonalEntity } from '@/contracts/types';
import { dateText, Photo } from '@/ui/common';
import styles from './MemoryTag.module.css';

type Point = { x: number; y: number };
type Props = {
  item: PersonalEntity;
  contribution?: string;
  /** Scene projection in client CSS pixels; null for the photo directory. */
  anchor: () => Point | null;
  close: () => void;
  zoom: (factor: number) => void;
};

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max));

function position(point: Point | null, w: number, h: number) {
  const width = window.innerWidth,
    height = Math.max(h + 28, window.innerHeight - 98);
  if (!point) return { x: (width - w) / 2, y: (height - h) / 2 };
  const edge = 14,
    gap = 32;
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
    const root = layer.current!,
      el = tag.current!,
      line = thread.current!;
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
      const w = el.offsetWidth,
        h = el.offsetHeight;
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
    const resize = () => {
      previous = placed = undefined;
    };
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
    if (
      layer.isConnected ||
      !host?.isConnected ||
      document.hidden ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      return;
    const copy = layer.cloneNode(true) as HTMLDivElement;
    copy.inert = true;
    copy.setAttribute('aria-hidden', 'true');
    host.append(copy);
    const exit = copy.animate(
      [
        { opacity: 1, transform: 'scale(1)' },
        { opacity: 0, transform: 'scale(.38)' },
      ],
      { duration: 190, easing: 'cubic-bezier(.42,0,.78,.38)', fill: 'forwards' },
    );
    exit.onfinish = exit.oncancel = () => copy.remove();
  });
}

function IslandStamp() {
  return (
    <svg
      className={styles.stamp}
      aria-hidden="true"
      viewBox="0 0 56 56"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
    >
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

function Tag({ item, anchor, close, zoom, contribution }: Props) {
  const { primaryMemoryId, personalEntityId, ownerUserId } = item;
  const { data, error, reload } = useResource(
    useCallback(async () => {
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
    }, [primaryMemoryId, personalEntityId, ownerUserId]),
  );
  const memory = data?.memory;
  const current = data?.personalEntity ?? item;
  const { layer, tag, thread } = useProjection(anchor);
  const [back, face] = useState(false);
  const angles = useRef({ x: 0, y: 0 });
  const drag = useRef<(Point & { id: number }) | null>(null);
  const scale = useRef(zoom);
  scale.current = zoom;
  const draw = useCallback(() => {
    const el = tag.current;
    if (!el) return;
    const { x, y } = angles.current;
    el.style.setProperty('--pitch', x + 'deg');
    el.style.setProperty('--drag', y + 'deg');
    face(Math.cos((x * Math.PI) / 180) * Math.cos((y * Math.PI) / 180) < 0);
  }, [tag]);

  const reset = useCallback(() => {
    const d = drag.current;
    drag.current = null;
    const el = tag.current;
    if (!el) return;
    delete el.dataset.dragging;
    if (!d) return;
    // Settle on the face that was actually visible at release. No flick prediction.
    const a = angles.current;
    const back = Math.cos((a.x * Math.PI) / 180) * Math.cos((a.y * Math.PI) / 180) < 0;
    a.x = 0;
    a.y = back ? 180 : 0;
    draw();
  }, [draw, tag]);

  useLayoutEffect(() => {
    const trigger = document.activeElement;
    const el = tag.current!;
    const root = layer.current!;
    el.focus({ preventScroll: true });
    return () => {
      retract(root);
      if (el.contains(document.activeElement) && trigger instanceof HTMLElement)
        trigger.focus({ preventScroll: true });
    };
  }, [layer, tag]);

  useEffect(() => {
    const el = tag.current!;
    function wheel(event: WheelEvent) {
      // React's passive wheel listener also lets a trackpad pinch zoom the page.
      event.preventDefault();
      scale.current(Math.exp(-event.deltaY * 0.0017));
    }
    el.addEventListener('wheel', wheel, { passive: false });
    const points = new Map<number, Point>();
    let gap = 0;
    function distance() {
      const [a, b] = Array.from(points.values());
      return Math.hypot(a.x - b.x, a.y - b.y);
    }
    function touch(e: globalThis.PointerEvent) {
      if (e.pointerType !== 'touch') return;
      if (e.type === 'pointerdown') {
        if (!(e.target instanceof Element && e.target.closest('.stage, [data-memory-tag]'))) return;
        points.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (points.size === 2) {
          reset();
          gap = distance();
        }
      } else if (e.type === 'pointermove' && points.has(e.pointerId)) {
        points.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (points.size === 2) {
          const next = distance();
          if (gap > 1 && next > 1) scale.current(next / gap);
          gap = next;
        }
      } else if (e.type !== 'pointermove') {
        points.delete(e.pointerId);
        gap = points.size === 2 ? distance() : 0;
      }
    }
    const events = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const;
    function clear() {
      points.clear();
      reset();
    }
    function escape(e: KeyboardEvent) {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('dialog[open]')) return;
      e.preventDefault();
      close();
    }
    events.forEach((type) => window.addEventListener(type, touch, true));
    window.addEventListener('blur', clear);
    window.addEventListener('keydown', escape, true);
    document.addEventListener('visibilitychange', clear);
    return () => {
      el.removeEventListener('wheel', wheel);
      events.forEach((type) => window.removeEventListener(type, touch, true));
      window.removeEventListener('blur', clear);
      window.removeEventListener('keydown', escape, true);
      document.removeEventListener('visibilitychange', clear);
    };
  }, [close, reset, tag]);

  function down(e: PointerEvent<HTMLDivElement>) {
    if (e.button || !e.isPrimary || (e.target as Element).closest('button, a')) return;
    e.preventDefault();
    e.currentTarget.focus({ preventScroll: true });
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y;
    if (!e.currentTarget.dataset.dragging && Math.hypot(dx, dy) < 5) return;
    e.currentTarget.dataset.dragging = 'true';
    // A little over half a card turns the face. Filter unintended diagonal tilt.
    const gain = 168 / e.currentTarget.offsetWidth;
    const distance = Math.hypot(dx, dy) || 1;
    angles.current.x -= (dy * gain * 0.85 * Math.abs(dy)) / distance;
    angles.current.y += (dx * gain * Math.abs(dx)) / distance;
    d.x = e.clientX;
    d.y = e.clientY;
    draw();
  }
  function end(e: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id === e.pointerId) reset();
  }

  const date = memory ? (
    <time dateTime={memory.takenAt}>{dateText(memory.takenAt)}</time>
  ) : error ? (
    <button type="button" onClick={reload}>
      读取失败，重试
    </button>
  ) : (
    '正在读相遇…'
  );
  const action = (
    <div className={styles.actions}>
      <Link
        className={styles.primary}
        href={
          current.entityId
            ? '/e/' +
              encodeURIComponent(current.entityId) +
              '?from=island' +
              (contribution ? '&contribution=' + encodeURIComponent(contribution) : '')
            : '/archive?' + new URLSearchParams({ personal: personalEntityId, from: 'island' })
        }
      >
        查看档案 <ArrowUpRight size={16} />
      </Link>
    </div>
  );
  const note = memory ? memory.note.trim() || '那天，只留下一张照片。' : error ? '暂时读不到这页手记' : '';

  return (
    <div className={styles.layer} ref={layer}>
      <div aria-hidden="true" className={styles.thread} ref={thread} />
      <div
        data-memory-tag=""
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
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) reset();
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        onClick={(e) => e.stopPropagation()}
        onDragStart={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') return;
          e.stopPropagation();
          if (!e.repeat && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
            e.preventDefault();
            angles.current.y = back ? 0 : 180;
            draw();
          }
        }}
      >
        <div className={styles.lift}>
          <div className={styles.card}>
            <div className={styles.paper} aria-hidden="true" />
            <div className={styles.edge} aria-hidden="true" />
            <div className={styles.front} inert={back} aria-hidden={back}>
              <div className={styles.photo}>
                <Photo src={(memory?.media ?? item.coverMedia).thumbUrl} alt={current.privateName} />
              </div>
              <div className={styles.caption}>
                <h2 title={current.privateName}>{current.privateName}</h2>
                <div>初遇 · {date}</div>
                <IslandStamp />
              </div>
              {action}
            </div>
            <div className={styles.back} inert={!back} aria-hidden={!back}>
              <IslandStamp />
              <h2>
                <Feather size={17} />
                相遇手记
              </h2>
              <div className={styles.date}>{date}</div>
              <p title={memory?.note}>{note}</p>
              <div className={styles.info} title={memory?.location?.zoneLabel}>
                <MapPin size={14} />
                {memory?.location?.zoneLabel || (memory ? '未记录地点' : '…')}
              </div>
              <div className={styles.info}>
                {current.entityId ? (
                  '公共名 · ' + current.publicCurrentName
                ) : (
                  <>
                    <LockKeyhole size={14} />
                    只在我的岛上
                  </>
                )}
              </div>
              {action}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

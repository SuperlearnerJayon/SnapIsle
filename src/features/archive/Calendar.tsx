'use client';
import { useRef, useState, type PointerEvent } from 'react';
import Link from 'next/link';
import {
  ChevronLeft,
  ChevronRight,
  Heart,
  MapPin,
  Users,
  MessageCircle,
  Send,
  Plus,
  LockKeyhole,
} from 'lucide-react';
import { Photo, Sheet, Loading, dateText } from '@/ui/common';
import type { Memory, EntityDetailResponse, MediaUrls, EntityName } from '@/contracts/types';
import { api, message, preview } from '@/client/api';
import { useDetail } from '../entity/useDetail';
import { Subscription, Comparison } from '../entity/PhotoTimeline';
import './calendar.css';
import Squeeze from '../entity/Squeeze';
import { Print } from './Print';

// Keep vertical scrolling native, including a diagonal swipe inside the book.
export function useSwipe(advance: (dx: number) => void) {
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const moved = useRef(false);
  return {
    onPointerDown(e: PointerEvent<HTMLElement>) {
      moved.current = false;
      if (!e.isPrimary || e.button !== 0) {
        start.current = null;
        return;
      }
      start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
      if (e.pointerType === 'mouse') (e.target as Element).setPointerCapture(e.pointerId);
    },
    onPointerCancel() {
      start.current = null;
    },
    onPointerUp(e: PointerEvent<HTMLElement>) {
      const p = start.current;
      if (!p || p.id !== e.pointerId) return;
      start.current = null;
      const dx = e.clientX - p.x;
      if (Math.abs(dx) > 32 && Math.abs(dx) > 1.3 * Math.abs(e.clientY - p.y)) {
        moved.current = true;
        advance(dx);
      }
    },
    onClickCapture(e: React.MouseEvent) {
      if (moved.current && e.detail) {
        e.stopPropagation();
        e.preventDefault();
        moved.current = false;
      }
    },
  };
}

type Frame = {
  id: string;
  media: MediaUrls;
  takenAt: string;
  label: string;
  caption: string;
  publicId?: string;
};
function Album({
  frames,
  chosen,
  choose,
  loaded,
  heart,
  liked,
}: {
  heart?: () => void;
  liked?: boolean;
  loaded?: (id: string) => void;
  frames: Frame[];
  chosen?: string | null;
  choose: (id: string) => void;
}) {
  const [large, zoom] = useState(false),
    [toy, squeeze] = useState(false);
  const [dir, setDir] = useState(0);
  const ordered = frames.slice().sort((a, b) => Date.parse(a.takenAt) - Date.parse(b.takenAt));
  const found = ordered.findIndex((p) => p.id === chosen);
  const i = found < 0 ? ordered.length - 1 : found;
  const shot = ordered[i];
  function step(delta: number) {
    if (ordered[i + delta]) {
      setDir(delta);
      choose(ordered[i + delta].id);
    }
  }
  const swipe = useSwipe((dx) => step(Math.sign(dx)));
  if (!shot) return <p className="emptyFilm">还没有公开的照片</p>;
  return (
    <section
      className="calendar"
      aria-label="照片日历"
      tabIndex={0}
      onKeyDown={(e) => {
        if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
          e.preventDefault();
          step(e.key === 'ArrowLeft' ? -1 : 1);
        }
      }}
    >
      <div className="film" {...swipe}>
        <Print
          src={shot.media.originalUrl}
          dir={dir}
          date={shot.takenAt}
          loaded={() => loaded?.(shot.id)}
          title={shot.publicId ? '查看完整公开照片' : '放大照片'}
          open={() => zoom(true)}
          heart={heart}
          liked={liked}
        />
        {ordered.length > 1 && (
          <>
            <button className="filmArrow" aria-label="更早的照片" disabled={i === 0} onClick={() => step(-1)}>
              <ChevronLeft />
            </button>
            <button
              className="filmArrow later"
              aria-label="更新的照片"
              disabled={i === ordered.length - 1}
              onClick={() => step(1)}
            >
              <ChevronRight />
            </button>
          </>
        )}
      </div>
      <div className="filmCaption" aria-live="polite">
        <span>{shot.label}</span>
        {shot.publicId && !preview && <button onClick={() => squeeze(true)}>捏捏乐</button>}
        <span>
          {i + 1} / {ordered.length}
        </span>
      </div>
      {shot.caption && <p className="filmNote">{shot.caption}</p>}
      {toy && shot.publicId && (
        <Sheet title="捏捏乐" close={() => squeeze(false)}>
          <Squeeze key={shot.id} contributionId={shot.publicId} />
          <button className="basic" onClick={() => squeeze(false)}>
            返回照片
          </button>
        </Sheet>
      )}
      {large && (
        <Sheet title="照片" close={() => zoom(false)}>
          <Photo className="expanded" src={shot.media.originalUrl} />
        </Sheet>
      )}
    </section>
  );
}

function privateFrames(items: Memory[]): Frame[] {
  return items.map((m) => ({
    id: m.memoryId,
    takenAt: m.takenAt,
    media: m.media,
    label: '我的相遇 · 仅自己可见',
    caption: m.note,
  }));
}
export function PrivateStory({ memories, name }: { memories: Memory[]; name: string }) {
  const [selected, select] = useState<string>();
  return (
    <article className="almanac">
      <Album frames={privateFrames(memories)} chosen={selected} choose={select} />
      <h2>{name}</h2>
      <small>
        <LockKeyhole size={14} />
        私人档案 · {memories.length} 次相遇
      </small>
    </article>
  );
}
export function BoundStory({ id }: { id: string }) {
  const { data, error, reload } = useDetail(id, null);
  return data ? (
    <PublicStory detail={data} reload={reload} embedded />
  ) : (
    <Loading error={error} retry={reload} />
  );
}

export function PublicStory({
  detail,
  reload,
  initial,
  embedded,
}: {
  detail: EntityDetailResponse;
  reload: () => Promise<void>;
  initial?: string | null;
  embedded?: boolean;
}) {
  const { entity: e, names, comments, viewerPersonal } = detail;
  const id = e.entityId;
  const [selected, select] = useState(initial);
  const [drawer, set] = useState(false),
    [draft, write] = useState(''),
    [adding, add] = useState(false),
    [name, rename] = useState('');
  const [busy, wait] = useState(false),
    [error, warn] = useState('');
  const swipe = useSwipe(() => set(true));
  const frames: Frame[] = detail.contributions
    .filter((c) => c.status === 'ACTIVE')
    .map((c) => ({
      id: c.contributionId,
      publicId: c.contributionId,
      media: c.media,
      takenAt: c.takenAt,
      label: c.authorNickname + ' · 公开照片',
      caption: c.caption,
    }));
  if (embedded && viewerPersonal)
    frames.push(...privateFrames(viewerPersonal.memories.filter((m) => !m.activeContributionId)));
  const [loaded, markLoaded] = useState(''),
    [compare, toggle] = useState(false);
  const latest = frames.slice().sort((a, b) => Date.parse(b.takenAt) - Date.parse(a.takenAt))[0];
  const current = frames.find((f) => f.id === selected) ?? latest;
  const count = (n: EntityName) => n.activeLikes ?? n.totalLikes;
  const [top, ...others] = names.slice().sort((a, b) => count(b) - count(a));
  const recent = comments.slice().sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  async function send(task: () => Promise<unknown>) {
    if (busy) return;
    wait(true);
    warn('');
    try {
      await task();
      await reload();
    } catch (x) {
      warn(message(x));
    } finally {
      wait(false);
    }
  }
  function vote(n?: EntityName) {
    void send(async () => {
      await (
        await api()
      ).vote(id, n ? (n.viewerVoted ? {} : { nameId: n.nameId }) : { newName: name.trim() });
      rename('');
      add(false);
    });
  }
  const publicPhotos = detail.contributions
    .filter((c) => c.status === 'ACTIVE')
    .sort((a, b) => Date.parse(a.takenAt) - Date.parse(b.takenAt));
  const photo = publicPhotos.find((c) => c.contributionId === current?.publicId);
  return (
    <article role="region" className="almanac" aria-label={embedded ? '实体故事' : '公开照片时间线'}>
      <Album
        frames={frames}
        chosen={selected}
        choose={select}
        loaded={markLoaded}
        heart={top && !busy ? () => vote(top) : undefined}
        liked={top?.viewerVoted}
      />
      <div className="entryTitle">
        <h2>{top?.name || e.currentName}</h2>
        <Link href={'/map?entity=' + encodeURIComponent(id)}>
          <MapPin size={16} />
          {e.publicLocation.zoneLabel}
          <ChevronRight size={15} />
        </Link>
      </div>
      <div className="entryPlace">
        {top && (
          <button
            aria-label={'支持' + top.name}
            aria-pressed={top.viewerVoted}
            disabled={busy}
            onClick={() => vote(top)}
          >
            <Heart size={16} fill={top.viewerVoted ? 'currentColor' : 'none'} />
            {count(top) ? count(top) + ' 人喜欢这个名字' : '喜欢这个名字'}
          </button>
        )}
        <span>
          <Users size={16} />
          {e.keeperCount} 人收藏
        </span>
      </div>
      <div className="alsoCalled">
        {others.map((n) => (
          <button key={n.nameId} aria-pressed={n.viewerVoted} disabled={busy} onClick={() => vote(n)}>
            {n.name} <Heart size={13} fill={n.viewerVoted ? 'currentColor' : 'none'} /> {count(n)}
          </button>
        ))}
        <button onClick={() => add(!adding)} aria-expanded={adding}>
          <Plus size={14} />
          我来取名
        </button>
      </div>
      {adding && (
        <form
          className="addAlias"
          onSubmit={(ev) => {
            ev.preventDefault();
            vote();
          }}
        >
          <input
            autoFocus
            aria-label="新名字"
            maxLength={32}
            placeholder="你会怎么叫它？"
            value={name}
            onChange={(ev) => rename(ev.target.value)}
          />
          <button className="basic" disabled={!name.trim() || busy}>
            送一颗心
          </button>
        </form>
      )}
      {error && !drawer && <p role="alert">{error}</p>}
      <button className="commentTrail" {...swipe} onClick={() => set(true)} aria-label="全部评论">
        <MessageCircle size={20} />
        <span>
          <small>{recent[0]?.authorNickname || '还没有留言'}</small>
          <b>{recent[0]?.body || '写下第一句评论'}</b>
        </span>
        <em>{recent.length}</em>
        <ChevronRight size={19} />
      </button>
      {!embedded && !preview && (
        <Subscription
          id={id}
          displayed={
            photo?.contributionId === loaded &&
            photo.authorUserId !== viewerPersonal?.personalEntity.ownerUserId
              ? loaded
              : undefined
          }
          show={select}
          revision={e.updatedAt}
        />
      )}
      {!embedded && publicPhotos.length > 1 && photo && (
        <>
          <button className="textBtn" aria-pressed={compare} onClick={() => toggle(!compare)}>
            {compare ? '收起对照' : '今昔对照'}
          </button>
          {compare && (
            <Comparison
              earlier={publicPhotos[0]}
              later={photo === publicPhotos[0] ? publicPhotos[publicPhotos.length - 1] : photo}
            />
          )}
        </>
      )}
      {drawer && (
        <Sheet title="全部评论" close={() => set(false)}>
          <section className="voices">
            <h2>评论 · {recent.length}</h2>
            {!recent.length && <p>你也遇见过它吗？</p>}
            {recent.map((c) => (
              <article key={c.commentId}>
                <small>
                  {c.authorNickname} · {dateText(c.createdAt)}
                </small>
                <p>{c.body}</p>
              </article>
            ))}
            <form
              onSubmit={(ev) => {
                ev.preventDefault();
                if (draft.trim())
                  void send(async () => {
                    await (await api()).comment(id, draft.trim());
                    write('');
                  });
              }}
            >
              {error && <p role="alert">{error}</p>}
              <textarea
                aria-label="留句话"
                maxLength={240}
                value={draft}
                onChange={(ev) => write(ev.target.value)}
                placeholder="写下你的评论…"
              />
              <button disabled={busy || !draft.trim()} aria-label="发送评论">
                <Send size={18} />
              </button>
            </form>
          </section>
        </Sheet>
      )}
    </article>
  );
}

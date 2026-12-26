import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  LayoutGrid,
  MapPin,
  Search,
  ArrowUpRight,
  Camera,
} from 'lucide-react';
import type { GetMemoryResponse } from '@/contracts/types';
import { Sheet, Photo } from '@/ui/common';
import { InkDate } from './Print';
import { matches } from './Encounters';
import { BoundStory, PrivateStory, useSwipe } from './Calendar';
const Miniature = dynamic(() => import('./Miniature'), { ssr: false });

export function SearchField({ value, change }: { value: string; change: (term: string) => void }) {
  return (
    <label className="archiveSearch">
      <Search size={18} />
      <input
        type="search"
        aria-label="搜索档案"
        placeholder="搜名字、地点、日期或故事"
        value={value}
        onChange={(event) => change(event.target.value)}
      />
    </label>
  );
}

// A little illustrated piece of the island, printed beneath each keepsake.
function Landscape({ entry }: { entry?: GetMemoryResponse }) {
  return (
    <div className="vignette" aria-hidden="true">
      <svg viewBox="0 0 200 110">
        <circle cx="136" cy="43" r="29" fill="#f6c37a" opacity=".72" />
        <path fill="#c2d9ca" d="M16 73 42 51 64 62 105 35 132 54 151 42 186 74Z" />
        <path fill="#8eb3a1" d="M16 74 70 52 121 70 167 52 186 74Z" />
        <path fill="#d6e7dc" d="m12 76 174-2-17 9-35 12-82-2Z" />
        <path fill="#c28e63" d="m34 80 62-15 66 10-4 12-52 12-55-6Z" />
        <path fill="#a6b86c" d="m34 80 17-10 56-10 50 7 5 8-46 16-50-3Z" />
        <path fill="#426855" d="m33 70 12-30 11 30h-9v8h-4v-8zm105-1 10-27 10 27h-8v7h-4v-7Z" />
        <path fill="#6b9163" d="m51 72 8-21 8 21h-6v6h-4v-6zm104-5 12-33 11 33h-9v7h-4v-7Z" />
        <path
          d="M25 31q5-1 9 4 2-6 9-8m5-6q5 0 7 4 2-5 8-6"
          fill="none"
          stroke="#85684a"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
      </svg>
      {entry && <Miniature kind={entry.personalEntity.modelHint} />}
    </div>
  );
}

function Spread({
  entry,
  open,
  direction = 0,
}: {
  entry?: GetMemoryResponse;
  open?: () => void;
  direction?: number;
}) {
  const place = entry?.memory.location?.zoneLabel;
  const name = entry?.personalEntity.privateName;
  return (
    <div className="hardback">
      <div className="spread" key={entry?.memory.memoryId} data-turn={direction}>
        <div className="paperLeaf verso">
          {entry ? <InkDate value={entry.memory.takenAt} /> : <i>SnapIsle</i>}
          <button
            type="button"
            disabled={!entry}
            className="mountedPhoto"
            aria-label="查看私人记录"
            onClick={open}
          >
            <Photo src={entry?.memory.media.originalUrl ?? '/demo/autumn.webp'} alt={name ?? '银杏树样片'} />
          </button>
          <span>
            <MapPin size={14} />
            {place || '拍拍岛'}
          </span>
        </div>
        <div className="paperLeaf recto">
          <Landscape entry={entry} />
          <h2>{name ?? '相遇的序章'}</h2>
          <p>
            {entry
              ? entry.memory.note ||
                (entry.personalEntity.publicCurrentName
                  ? '大家叫它「' + entry.personalEntity.publicCurrentName + '」'
                  : '我和它的第一次相遇。')
              : '第一张照片，留给你想记住的那一刻。'}
          </p>
        </div>
      </div>
    </div>
  );
}

export function EmptyBook({ hasHistory, history }: { hasHistory: boolean; history: () => void }) {
  return (
    <div className="volumeIntro blankBook">
      <h1 className="volumeTitle">相遇绘本</h1>
      <div className="binding">
        <Spread />
      </div>
      {hasHistory ? (
        <button onClick={history}>从拍摄记录中挑一张</button>
      ) : (
        <Link href="/capture">
          <Camera size={16} />
          去拍第一张
        </Link>
      )}
    </div>
  );
}

export function PictureBook({
  entries,
  all,
  page,
  turn,
  open,
}: {
  entries: GetMemoryResponse[];
  all: GetMemoryResponse[];
  page: string | null;
  turn: (id: string) => void;
  open: (entry: GetMemoryResponse) => void;
}) {
  const [indexOpen, show] = useState(false),
    [term, search] = useState('');
  const i = Math.max(
    0,
    entries.findIndex((e) => e.personalEntity.personalEntityId === page),
  );
  const entry = entries[i],
    p = entry.personalEntity;
  const root = useRef<HTMLElement>(null),
    story = useRef<HTMLDivElement>(null);
  const [direction, setDirection] = useState(0);
  function jump(next: number) {
    show(false);
    search('');
    if (!entries[next] || next === i) return;
    setDirection(Math.sign(next - i));
    turn(entries[next].personalEntity.personalEntityId);
  }
  const swipe = useSwipe((dx) => jump(i - Math.sign(dx)));
  useEffect(() => {
    function keys(ev: KeyboardEvent) {
      if (
        ev.altKey ||
        ev.metaKey ||
        ev.ctrlKey ||
        document.querySelector('dialog[open]') ||
        ev.defaultPrevented ||
        window.scrollY > innerHeight * 0.4
      )
        return;
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') {
        ev.preventDefault();
        jump(i + (ev.key === 'ArrowLeft' ? -1 : 1));
      }
    }
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  });
  useEffect(() => {
    const intro = root.current!.firstElementChild as HTMLElement,
      detail = story.current!;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    const clamp = (n: number) => Math.min(1, Math.max(0, n));
    // One progress value drives both pages. Let the browser own momentum and direction.
    const coast = document.querySelector<HTMLElement>('.coastscape');
    let frame = 0;
    function paint() {
      frame = 0;
      const progress = clamp(window.scrollY / Math.max(1, detail.offsetTop - 20));
      const ease = (n: number) => n * n * (3 - 2 * n);
      const exit = reduce.matches ? 0 : ease(clamp(progress / 0.82));
      const enter = reduce.matches ? 1 : ease(clamp((progress - 0.03) / 0.69));
      coast?.style.setProperty('--pale', String(ease(clamp(progress / 0.74))));
      intro.style.opacity = String(1 - exit);
      intro.style.transform = 'translateY(' + -32 * exit + 'px) scale(' + (1 - exit * 0.05) + ')';
      detail.style.opacity = String(enter);
      detail.style.transform = 'translateY(' + (1 - enter) * 26 + 'px)';
      intro.inert = exit >= 0.99;
      detail.style.pointerEvents = enter < 0.1 ? 'none' : '';
    }
    const scroll = () => {
      if (!frame) frame = requestAnimationFrame(paint);
    };
    paint();
    const resize = new ResizeObserver(scroll);
    resize.observe(intro);
    reduce.addEventListener('change', scroll);
    window.addEventListener('scroll', scroll, { passive: true });
    window.addEventListener('resize', scroll);
    return () => {
      coast?.style.removeProperty('--pale');
      resize.disconnect();
      reduce.removeEventListener('change', scroll);
      window.removeEventListener('scroll', scroll);
      window.removeEventListener('resize', scroll);
      cancelAnimationFrame(frame);
    };
  }, []);
  return (
    <section className="pictureBook" ref={root} aria-label="珍藏绘本">
      <div className="volumeIntro">
        <h1 className="volumeTitle">相遇绘本</h1>
        <div className="binding" {...swipe}>
          <Spread entry={entry} direction={direction} open={() => open(entry)} />
          {entries.length > 1 && (
            <>
              {' '}
              <button
                className="filmArrow"
                aria-label="上一页"
                disabled={i === 0}
                onClick={() => jump(i - 1)}
              >
                <ChevronLeft />
              </button>
              <button
                className="filmArrow later"
                aria-label="下一页"
                disabled={i + 1 === entries.length}
                onClick={() => jump(i + 1)}
              >
                <ChevronRight />
              </button>
            </>
          )}{' '}
        </div>
        <div className="pageTurner">
          <button aria-label="目录检索" onClick={() => show(true)}>
            <LayoutGrid size={17} />
            目录
            <span aria-live="polite">
              {i + 1} / {entries.length}
            </span>
          </button>
        </div>
        <button
          className="readBelow"
          onClick={() =>
            window.scrollTo({
              top: (story.current?.offsetTop ?? 20) - 20,
              behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
            })
          }
        >
          上滑查看档案 <ChevronDown size={16} />
        </button>
      </div>
      <div ref={story} className="unfold">
        <div className="storyRibbon">
          <button
            onClick={() =>
              window.scrollTo({
                top: 0,
                behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : 'smooth',
              })
            }
          >
            <ChevronLeft size={16} />
            绘本
          </button>
          {p.entityId && (
            <Link href={'/e/' + encodeURIComponent(p.entityId) + '?from=archive'}>
              公共档案 <ArrowUpRight size={16} />
            </Link>
          )}
        </div>
        {p.entityId ? (
          <BoundStory key={p.entityId} id={p.entityId} />
        ) : (
          <PrivateStory
            key={p.personalEntityId}
            name={p.privateName}
            memories={all
              .filter((x) => x.personalEntity.personalEntityId === p.personalEntityId)
              .map((x) => x.memory)}
          />
        )}
      </div>
      {indexOpen && (
        <Sheet title="绘本目录" close={() => show(false)}>
          <div className="bookIndex">
            <header>
              <h2>
                绘本目录 <small>{entries.length}</small>
              </h2>
              <SearchField value={term} change={search} />
            </header>
            <div className="contactPrints">
              {entries.map(
                (item, n) =>
                  matches(item, term) && (
                    <button
                      key={item.memory.memoryId}
                      aria-current={i === n ? 'page' : undefined}
                      onClick={() => jump(n)}
                    >
                      <Photo src={item.memory.media.thumbUrl} />
                      <small>{String(n + 1).padStart(2, '0')}</small>
                      <strong>{item.personalEntity.privateName}</strong>
                    </button>
                  ),
              )}
            </div>
            {!entries.some((item) => matches(item, term)) && <p>没有找到这一页</p>}
          </div>
        </Sheet>
      )}
    </section>
  );
}

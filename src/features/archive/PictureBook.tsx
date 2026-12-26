import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, ChevronLeft, ChevronRight, List, LockKeyhole, Search, X } from 'lucide-react';
import type { GetMemoryResponse } from '@/contracts/types';
import { dateText, Photo } from '@/ui/common';
import { EncounterRow, matches } from './Encounters';

export function SearchField({ value, change }: { value: string; change: (term: string) => void }) {
  return (
    <label className="archiveSearch">
      <Search size={18} />
      <input type="search" aria-label="搜索档案" placeholder="搜索私名、公共名、日期或故事" value={value}
        onChange={event => change(event.target.value)} />
    </label>
  );
}

export function PictureBook({ entries, page, turn, open }: {
  entries: GetMemoryResponse[];
  page: string | null;
  turn: (id: string) => void;
  open: (entry: GetMemoryResponse) => void;
}) {
  const [indexOpen, showIndex] = useState(false);
  const [term, search] = useState('');
  const [direction, setDirection] = useState<'forward' | 'backward'>();
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const index = Math.max(0, entries.findIndex(e => e.personalEntity.personalEntityId === page));
  const entry = entries[index];
  const { personalEntity: item, memory } = entry;
  const results = indexOpen ? entries
    .map((entry, position) => ({ entry, position }))
    .filter(({ entry }) => matches(entry, term)) : [];

  function jump(next: number) {
    if (!entries[next]) return;
    setDirection(next < index ? 'backward' : 'forward');
    turn(entries[next].personalEntity.personalEntityId);
    showIndex(false);
  }
  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (document.querySelector('dialog[open]') || event.altKey || event.ctrlKey || event.metaKey) return;
      if (indexOpen) {
        if (event.key === 'Escape') showIndex(false);
        return;
      }
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        jump(index + (event.key === 'ArrowLeft' ? -1 : 1));
      }
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  return (
    <section className="pictureBook" aria-label="珍藏绘本">
      <div className="archiveToolbar">
        <span>{indexOpen ? '珍藏目录' : '我的珍藏'} · {entries.length} 件</span>
        <button aria-expanded={indexOpen} onClick={() => showIndex(!indexOpen)}>
          {indexOpen ? <><X size={17} />回到绘本</> : <><List size={18} />目录检索</>}
        </button>
      </div>
      {indexOpen ? (
        <div className="archiveIndex">
          <SearchField value={term} change={search} />
          {results.map(({ entry, position }) => (
            <EncounterRow entry={entry} pageNumber={position + 1} key={entry.memory.memoryId} open={() => {
              jump(position);
              window.scrollTo(0, 0);
            }} />
          ))}
          {!results.length && <p className="archiveHint">没有找到这一页，换个词试试。</p>}
        </div>
      ) : (
        <div className="archiveBinding">
          <span className="archiveSpine" aria-hidden="true" />
          <article key={item.personalEntityId} data-turn={direction} aria-live="polite">
            <button className="archiveLeaf" onClick={event => {
              if (!swiped.current || !event.detail) open(entry);
            }}
              onPointerDown={() => { swiped.current = false; }}
              onTouchStart={event => {
                const touch = event.touches[0];
                swipe.current = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
              }}
              onTouchCancel={() => { swipe.current = null; }}
              onTouchEnd={event => {
                if (!swipe.current) return;
                const touch = event.changedTouches[0];
                const dx = touch.clientX - swipe.current.x;
                const dy = touch.clientY - swipe.current.y;
                swipe.current = null;
                if (Math.abs(dx) > Math.max(45, 1.5 * Math.abs(dy))) {
                  swiped.current = true;
                  jump(index + (dx < 0 ? 1 : -1));
                }
              }}>
              <span className="archivePrint"><Photo src={memory.media.originalUrl} alt={item.privateName} /></span>
              <span className="archiveWriting">
                <small>{dateText(memory.takenAt)}{memory.location?.zoneLabel && ' · ' + memory.location.zoneLabel}</small>
                <strong>{item.privateName}</strong>
                {item.publicCurrentName && <span>大家叫它「{item.publicCurrentName}」</span>}
                {memory.note && <span className="archiveStory">{memory.note}</span>}
                <span className="archiveManage"><LockKeyhole size={14} />查看私人记录 <ChevronRight size={16} /></span>
              </span>
            </button>
            {item.entityId && (
              <Link className="archivePublic" href={'/e/' + encodeURIComponent(item.entityId) + '?from=archive'}>
                翻开公共档案 <ArrowUpRight size={16} />
              </Link>
            )}
          </article>
          <div className="archiveCorners">
            <button aria-label="上一页" disabled={!index} onClick={() => jump(index - 1)}><ChevronLeft /></button>
            <span aria-live="polite">第 {index + 1} / {entries.length} 页</span>
            <button aria-label="下一页" disabled={index + 1 === entries.length} onClick={() => jump(index + 1)}><ChevronRight /></button>
          </div>
        </div>
      )}
    </section>
  );
}

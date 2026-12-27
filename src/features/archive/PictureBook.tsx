import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, List, LockKeyhole, Search, X } from 'lucide-react';
import type { BookEntry } from './Encounters';
import { dateText, PhotoMat } from '@/ui/common';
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
  entries: BookEntry[];
  page: string | null;
  turn: (id: string) => void;
  open: (entry: BookEntry) => void;
}) {
  const [indexOpen, showIndex] = useState(false);
  const [term, search] = useState('');
  const index = Math.max(0, entries.findIndex(e => e.personalEntity.personalEntityId === page));
  const entry = entries[index];
  const { personalEntity: item, memory, other } = entry;
  const results = indexOpen ? entries
    .map((entry, position) => ({ entry, position }))
    .filter(({ entry }) => matches(entry, term)) : [];

  function jump(next: number) {
    if (!entries[next]) return;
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

  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const moved = useRef(false);
  const origin = Math.max(0, index - 2);
  const source = (row: BookEntry) => row.memory?.media ?? row.personalEntity.coverMedia;
  function release(stage: HTMLElement) {
    drag.current = null;
    stage.removeAttribute('data-moving');
    stage.style.removeProperty('--slide');
  }
  return (
    <section className="pictureBook" aria-label="我的收藏照片展">
      <div className="archiveToolbar">
        <button aria-label={indexOpen ? '回到照片展' : '目录检索'} aria-expanded={indexOpen} onClick={() => showIndex(!indexOpen)}>
          {indexOpen ? <><X size={17} />收起</> : <><List size={18} />目录</>}
        </button>
      </div>
      {indexOpen ? (
        <div className="archiveIndex">
          <SearchField value={term} change={search} />
          {results.map(({ entry, position }) => (
            <EncounterRow entry={entry} pageNumber={position + 1} key={entry.personalEntity.personalEntityId} open={() => {
              jump(position);
              window.scrollTo(0, 0);
            }} />
          ))}
          {!results.length && <p className="archiveHint">没有找到这一页，换个词试试。</p>}
        </div>
      ) : (
        <div className="gallery">
          <div className="orbit" onPointerDown={event => {
            if (!event.isPrimary || event.button !== 0) return;
            moved.current = false;
            drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
            const target = event.target instanceof Element && event.target.closest('button');
            if (target) target.setPointerCapture(event.pointerId);
          }} onPointerMove={event => {
            const start = drag.current;
            if (start?.id !== event.pointerId) return;
            const dx = event.clientX - start.x;
            if (!moved.current && Math.abs(dx) <= Math.max(7, Math.abs(event.clientY - start.y))) return;
            moved.current = true;
            const factor = entries[index - Math.sign(dx)] ? .62 : .14;
            event.currentTarget.dataset.moving = 'true';
            event.currentTarget.style.setProperty('--slide', dx * factor + 'px');
          }} onPointerUp={event => {
            const start = drag.current;
            if (start?.id !== event.pointerId) return;
            const dx = event.clientX - start.x;
            release(event.currentTarget);
            if (Math.abs(dx) > Math.max(40, Math.abs(event.clientY - start.y) * 1.3)) {
              moved.current = true;
              jump(index - Math.sign(dx));
            }
          }} onPointerCancel={event => release(event.currentTarget)}>
            {entries.slice(origin, index + 3).map((row, pos) => {
              const offset = pos + origin - index;
              const media = source(row);
              const label = row.personalEntity.privateName;
              return <button key={row.personalEntity.personalEntityId} data-position={offset}
                className={offset ? 'orbitSide' : 'archiveLeaf'} aria-label={offset ? '切换到' + label : '打开' + label}
                tabIndex={offset ? -1 : 0} aria-hidden={offset !== 0}
                onClick={event => {
                  if (moved.current && event.detail) return;
                  if (offset) jump(index + offset);
                  else open(row);
                }}>
                {media ? <>
                  <PhotoMat thumb={media.thumbUrl} />
                  <img draggable={false} src={offset ? media.thumbUrl : media.originalUrl} alt={label} />
                </> : '公开照片已撤回'}
                <span className="inPhoto">
                  <time>{dateText(row.memory?.takenAt ?? row.personalEntity.createdAt)}{row.memory ? ' 拍下' : ' 收藏'}</time>
                  <strong>{label}</strong>
                  {row.personalEntity.publicCurrentName && row.personalEntity.publicCurrentName !== label &&
                    <span>大家叫它「{row.personalEntity.publicCurrentName}」</span>}
                </span>
              </button>;
            })}
          </div>
          <div className="galleryInfo" aria-live="polite">
            <button className="archiveWriting" key={item.personalEntityId} onClick={() => open(entry)}>
              {other ? <span className="pairedPrint">
                {other.media.originalUrl !== source(entry)?.originalUrl && <img src={other.media.thumbUrl} alt="" />}
                <span><b>{other.authorNickname}</b> · {dateText(other.takenAt)}
                  <span>{other.caption || (memory ? '也拍到了它' : '分享了这张照片')}</span>
                </span>
              </span> : memory?.note ? <span className="archiveStory">{memory.note}</span> : null}
              <span className="archiveManage">{item.entityId ? '看看大家的故事' : <><LockKeyhole size={14} />打开私藏</>}<ChevronRight size={16} /></span>
            </button>
            {entries.length > 1 && <div className="archiveCorners">
              <button aria-label="上一页" disabled={!index} onClick={() => jump(index - 1)}><ChevronLeft /></button>
              <span>{index + 1} / {entries.length}</span>
              <button aria-label="下一页" disabled={index + 1 === entries.length} onClick={() => jump(index + 1)}><ChevronRight /></button>
            </div>}
          </div>
        </div>
      )}
    </section>
  );
}

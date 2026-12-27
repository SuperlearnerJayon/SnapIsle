import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Bookmark, ChevronDown, List, LockKeyhole, Search, X } from 'lucide-react';
import type { BookEntry } from './Encounters';
import { EntityDetail } from '../entity/EntityCard';
import { PrivateDetail } from '../entity/PrivateDetail';
import { localDay } from '../capture/image';
import { PageArrows } from '@/ui/PageArrows';
import { bookMotion } from './bookMotion';
import { dateText } from '@/ui/common';
import { matches } from './Encounters';

export function SearchField({ value, change }: { value: string; change: (term: string) => void }) {
  return (
    <label className="archiveSearch">
      <Search size={18} />
      <input type="search" aria-label="搜索档案" placeholder="搜索私名、公共名、日期或故事" value={value}
        onChange={event => change(event.target.value)} />
    </label>
  );
}

export function PictureBook({ entries, page, turn, update, vision }: {
  vision: boolean;
  update: (item: BookEntry['personalEntity'], changed?: BookEntry['memory']) => void;
  entries: BookEntry[];
  page: string | null;
  turn: (id: string) => void;
}) {
  const [indexOpen, showIndex] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const index = Math.max(0, entries.findIndex(e => e.personalEntity.personalEntityId === page));
  const entry = entries[index];
  const { personalEntity: item, memory, other } = entry;
  const binding = useRef<HTMLDivElement>(null);
  const story = useRef<HTMLDivElement>(null);
  const [direction, setDirection] = useState(1);
  const [unfold, expand] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('read') !== '1') return;
    params.delete('read');
    history.replaceState(history.state, '', '/archive?' + params);
    expand(true);
    requestAnimationFrame(() => story.current?.scrollIntoView());
  }, []);
  useEffect(() => {
    const book = binding.current, stream = story.current;
    if (!book || !stream) return;
    return bookMotion(book, stream, () => expand(true));
  }, [item.personalEntityId]);
  function jump(next: number, reading = false) {
    if (!entries[next]) return;
    setDirection(next >= index ? 1 : -1);
    expand(reading);
    turn(entries[next].personalEntity.personalEntityId);
    showIndex(false);
  }
  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (document.querySelector('dialog[open]') || event.altKey || event.ctrlKey || event.metaKey) return;
      if (window.scrollY > innerHeight * .36 || /INPUT|TEXTAREA|SELECT/.test((event.target as HTMLElement).tagName)) return;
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

  const source = memory?.media ?? item.coverMedia;
  function release(stage: HTMLElement) {
    drag.current = null;
    stage.removeAttribute('data-moving');
    stage.style.removeProperty('--tilt');
  }
  return (
    <section className="pictureBook" aria-label="我的相遇绘本">
      <div className="archiveToolbar">
        <button ref={opener} aria-label="目录检索" aria-haspopup="dialog" aria-expanded={indexOpen} onClick={() => showIndex(true)}>
          <List size={18}/>目录
        </button>
      </div>
      {indexOpen && <BookIndex entries={entries} current={index} anchor={opener.current!}
        finish={position => {
          showIndex(false);
          if (position !== undefined && position !== index) jump(position);
        }} />}
        <div className="bookDeck" ref={binding}>
          <div className="turnStage bookStage">
          <div className="binding" onPointerDown={event => {
            if (!event.isPrimary || event.button !== 0) return;
            moved.current = false;
            drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
            event.currentTarget.setPointerCapture(event.pointerId);
          }} onPointerMove={event => {
            const start = drag.current;
            if (start?.id !== event.pointerId) return;
            const dx = event.clientX - start.x;
            if (!moved.current && Math.abs(dx) <= Math.max(7, Math.abs(event.clientY - start.y))) return;
            moved.current = true;
            const factor = entries[index - Math.sign(dx)] ? .62 : .14;
            event.currentTarget.dataset.moving = 'true';
            event.currentTarget.style.setProperty('--tilt', Math.max(-22, Math.min(22, dx * factor * .22)) + 'deg');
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
            <div className="openBook" data-direction={direction} key={item.personalEntityId} aria-live="polite">
              <div className="leftLeaf">
                <div className="mountedPrint">
                  {source ? <img draggable={false} src={source.originalUrl} alt={item.privateName} /> : '照片已撤回'}
                  <time>{localDay(memory?.takenAt ?? item.createdAt).replaceAll('-', ' . ')}</time>
                </div>
                <small>{memory?.location?.zoneLabel || (memory ? '那天，我拍下了它' : '收藏于这一天')}</small>
              </div>
              <div className="rightLeaf">
                <i aria-hidden="true"/>
                {other && other.media.originalUrl !== source?.originalUrl ?
                  <img className="secondPrint" src={other.media.thumbUrl} draggable={false} alt="另一次相遇" />
                  : <img className="bookSeal" src="/favicon.svg" alt="" draggable={false} />}
                <h2>{item.privateName}</h2>
                <p>{other?.caption || (other ? dateText(other.takenAt) + '，也有人拍下了它。' : memory?.note ||
                  (item.publicCurrentName && item.publicCurrentName !== item.privateName
                  ? '大家叫它「' + item.publicCurrentName + '」' : item.entityId ? '等待下一次相遇。' : '这一页，只留给自己。'))}</p>
                <small>{other ? (other.caption ? '— ' : '摄影 · ') + other.authorNickname : item.entityId ? '拍拍岛' : <><LockKeyhole size={12} /> 仅自己可见</>}</small>
              </div>
            </div>
          </div>
          <PageArrows index={index} count={entries.length} go={jump} previous="上一页" next="下一页"/>
          </div>
          <div className="folioCount">{index+1}　/　{entries.length}</div>
          <button className="readMore" onClick={() => {
            expand(true);
            story.current?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
          }}>上滑读{item.entityId ? '大家的故事' : '我的回忆'}<ChevronDown size={18} /></button>
        </div>
        <div className="storyStream" ref={story}>
          {unfold && (item.entityId ?
            <EntityDetail inline update={update} key={item.entityId} id={item.entityId} contribution={null} from="archive" /> :
            item.primaryMemoryId ? <PrivateDetail canName={vision} canTrace={vision} inline update={update} key={item.primaryMemoryId} id={item.primaryMemoryId}
              paging={{ index, count:entries.length, go:next => jump(next,true) }}/> :
            <p>这张原片暂时无法查看。</p>)}
        </div>
    </section>
  );
}

// Keep the spread mounted below the index, including its current page and scroll position.
function BookIndex({ entries, current, anchor, finish }: {
  entries:BookEntry[]; current:number; anchor:HTMLButtonElement; finish:(position?:number) => void;
}) {
  const [term, search] = useState('');
  const modal = useRef<HTMLDialogElement>(null);
  const closing = useRef(false);
  const results = entries.map((entry, position) => ({entry, position})).filter(({entry}) => matches(entry,term));
  useLayoutEffect(() => {
    const el = modal.current!;
    function position() {
      const r = anchor.getBoundingClientRect();
      const top = Math.min(innerHeight * .19, Math.max(10, r.top - 12));
      el.style.top = top+'px';
      el.style.right = Math.max(12,innerWidth-r.right-12)+'px';
      el.style.maxHeight = 'min(660px, calc(100dvh - '+(top+20)+'px))';
    }
    position();
    el.showModal();
    const row = el.querySelector<HTMLElement>('[aria-current=page]');
    if (row) row.parentElement!.scrollTop = row.offsetTop - row.parentElement!.clientHeight / 2;
    window.addEventListener('resize', position);
    return () => {
      window.removeEventListener('resize',position);
      el.close();
    };
  }, [anchor]);

  function close(position?:number) {
    const el = modal.current;
    if (!el || closing.current) return;
    closing.current = true;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return finish(position);
    el.dataset.closing = 'true';
    const fade = el.animate([{opacity:1,transform:'none'}, {opacity:0,transform:'translateY(-4px) scale(.91,.84)'}],
      {duration:195,easing:'cubic-bezier(.48,0,.7,.7)',fill:'forwards'});
    fade.onfinish = () => { if (el.isConnected) finish(position); };
  }
  return <dialog className="bookIndex" aria-label="绘本目录" ref={modal}
    onCancel={e => {e.preventDefault();close();}}
    onClick={e => { if (e.target === e.currentTarget) close(); }}>
    <div className="indexPaper">
      <header><h2>绘本目录</h2><small>共 {entries.length} 页</small>
        <button onClick={() => close()} aria-label="回到绘本"><X size={19}/></button>
      </header>
      <SearchField value={term} change={search}/>
      <div className="indexRows">
        {results.map(({entry,position}) => {
          const item = entry.personalEntity;
          const photo = entry.memory?.media ?? item.coverMedia;
          return <button key={item.personalEntityId} aria-current={position === current ? 'page' : undefined}
            onClick={() => close(position)}>
            {photo ? <img src={photo.thumbUrl} loading="lazy" alt=""/> : <i/>}
            <span>{item.privateName}</span>
            <i className="leader"/>
            {position === current && <Bookmark size={14} fill="currentColor" aria-label="当前页"/>}
            <em>{String(position+1).padStart(2,'0')}</em>
          </button>;
        })}
        {!results.length && <p>没有找到这一页，换个词试试。</p>}
      </div>
    </div>
  </dialog>;
}

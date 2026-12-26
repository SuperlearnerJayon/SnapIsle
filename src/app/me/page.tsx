'use client';
import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowUpRight, BookOpen, Camera, ChevronDown, ChevronRight, LockKeyhole, Mail, Sticker, TreePalm } from 'lucide-react';
import type { ListMyStickersResponse, StickerResponse } from '@/contracts/types';
import { Wishes } from '@/features/actions/Wishes';
import { EntityCard } from '@/features/entity/EntityCard';
import { EncounterRow, isFavorite, loadMemories } from '@/features/archive/Encounters';
import { preview, session } from '@/client/api';
import { useResource } from '@/client/useResource';
import { Photo, Nav, Loading, Sheet, dateText } from '@/ui/common';
import './memories.css';

const loadProfile = () => session(true);

function Coast() {
  return (
    <svg className="profileCoast" aria-hidden="true" viewBox="0 0 240 154" fill="none">
      <circle cx="125" cy="61" r="41" fill="#fff2cc" />
      <circle cx="125" cy="61" r="33" fill="#ffbd71" />
      <path d="M46 73q10-4 15 4 0-9 12-11m-2-19q7-2 11 4 2-6 9-7" stroke="#896342" strokeWidth="2" strokeLinecap="round" />
      <path d="M0 114Q60 83 87 92t61-9q36-18 92-25v96H0" fill="#b5cbb4" />
      <path d="M0 105h240v49H0z" fill="#89b9ae" />
      <path d="M94 109h44m-30 7h25m-57 10h43m-11 11h23" stroke="#fff2c4" strokeWidth="3" strokeLinecap="round" />
      <path d="M127 113q24-32 60-25l53-19v51z" fill="#48766a" />
      <path d="M161 94l6-49h17l6 49" fill="#fffbe9" />
      <path d="M166 55h19l2 15h-23z" fill="#ce684a" />
      <path d="M168 31h15v14h-15z" fill="#ffdf86" stroke="#674f40" strokeWidth="3" />
      <path d="M162 31l13-12 14 12zm0 12h27v5h-27z" fill="#ae5138" />
      <path d="M139 113q53-48 101-14v30z" fill="#759456" />
      <path d="M152 137q50-18 88-16v33H88z" fill="#457469" />
    </svg>
  );
}

function Profile() {
  const { data, error, reload } = useResource(loadProfile);
  if (!data) return <Loading error={error} retry={reload} />;
  const { user } = data;
  return (
    <header>
      <span style={{ backgroundColor: user.avatarColor }}>{Array.from(user.nickname)[0]}</span>
      <div>
        <small>拍拍岛 · 岛主</small>
        <h1>{user.nickname}</h1>
        <small>{dateText(user.createdAt)} 来到拍拍岛</small>
      </div>
    </header>
  );
}

async function loadStickers(): Promise<ListMyStickersResponse> {
  await session();
  const response = await fetch('/api/me/stickers', { cache: 'no-store' });
  if (!response.ok) throw new Error('没能打开贴纸册。');
  return response.json();
}

function Stickers() {
  const { data, error, reload } = useResource(loadStickers);
  const [selected, open] = useState<StickerResponse>();
  return (
    <section id="stickers" className="myStickers">
      <h2><Sticker size={20} />私有贴纸 <small><LockKeyhole size={14} />仅自己可见</small></h2>
      {!data ? <Loading error={error} retry={reload} /> : data.items.length ? (
        <div className="stickerStrip">
          {data.items.map(item => (
            <button key={item.stickerId} onClick={() => open(item)}>
              <Photo src={item.media.thumbUrl} alt={item.caption || '查看贴纸'} />
              <small>{dateText(item.createdAt)}</small>
            </button>
          ))}
        </div>
      ) : <p className="muted">在公共档案里做好的贴纸，会收进这里。</p>}
      {selected && (
        <Sheet title="我的贴纸" close={() => open(undefined)}>
          <Photo className="expanded" src={selected.media.originalUrl} alt={selected.caption || '我的贴纸'} />
          <div className="cardText">
            <p>{selected.caption}</p>
            <small>{dateText(selected.createdAt)} · {selected.coinsSpent} Coins</small>
            <Link className="textBtn" href={'/e/' + encodeURIComponent(selected.entityId)}>打开档案 <ArrowUpRight size={16} /></Link>
          </div>
        </Sheet>
      )}
    </section>
  );
}

function Encounters() {
  const { data, error, reload } = useResource(loadMemories);
  const [view, setView] = useState<'recent' | 'all' | 'favorites'>('recent');
  const params = useSearchParams();
  const memoryId = params.get('memory');
  const personalId = params.get('personal');
  if (!data) return <Loading error={error} retry={reload} />;

  const selected = data.items.find(({ memory, personalEntity }) =>
    memoryId !== null
      ? memory.memoryId === memoryId
      : personalEntity.personalEntityId === personalId && memory.memoryId === personalEntity.primaryMemoryId,
  );
  const expanded = view !== 'recent';
  const collected = data.items.filter(isFavorite);
  const entries = view === 'favorites' ? collected : expanded ? data.items : data.items.slice(0, 1);
  function close(changed: boolean) {
    window.history.replaceState(null, '', '/me');
    if (changed) reload();
  }
  return (
    <section className="encounters">
      {data.items.length > 0 && (
        <div className="myRecordTitle">
          <h2>相遇记录</h2>
          <Link href="/archive?tab=history">搜索全部 <ChevronRight size={16} /></Link>
        </div>
      )}
      {(memoryId !== null || personalId !== null) && !selected && (
        <p role="alert">这里没有找到那次相遇。<button className="textBtn" onClick={() => close(false)}>返回全部记录</button></p>
      )}
      {expanded && (
        <div className="encounterFilters">
          <button aria-pressed={view === 'all'} onClick={() => setView('all')}>全部相遇 {data.items.length}</button>
          <button aria-pressed={view === 'favorites'} onClick={() => setView('favorites')}>我的收藏 {collected.length}</button>
        </div>
      )}
      {view === 'favorites' && !entries.length && (
        <button className="basic" onClick={() => setView('all')}>从相遇记录里挑一张收藏</button>
      )}
      {entries.map(entry => (
        <EncounterRow key={entry.memory.memoryId} entry={entry}
          open={() => window.history.replaceState(null, '', '/me?' + new URLSearchParams({ memory: entry.memory.memoryId }))} />
      ))}
      {data.items.length > 1 && (
        <button className="moreMemories" aria-expanded={expanded} onClick={() => setView(expanded ? 'recent' : 'all')}>
          {expanded ? '收起记录' : '全部相遇 · ' + data.items.length}<ChevronDown size={16} />
        </button>
      )}
      {!data.items.length && (
        <Link className="firstMemory" href="/capture"><Camera size={18} />去拍第一张，或从相册选<ChevronRight size={16} /></Link>
      )}
      {selected && (
        <EntityCard key={selected.memory.memoryId} item={selected.personalEntity}
          memoryId={selected.memory.memoryId} close={close} fromBook />
      )}
    </section>
  );
}

export default function MePage() {
  return (
    <main className="page islandProfile">
      <div className="myPostcard">
        <div className="profileSky">
          <Coast />
          {preview ? <h1>本机样例 · 我的岛</h1> : <Profile />}
        </div>
        <div className="myShortcuts">
          <Link href="/"><TreePalm size={19} />我的空间</Link>
          <Link href="/archive"><BookOpen size={19} />我的珍藏</Link>
          {!preview && <>
            <a href="#letters"><Mail size={19} />心愿回信</a>
            <a href="#stickers"><Sticker size={19} />私有贴纸</a>
          </>}
        </div>
      </div>
      <div className="profileDesk">
        <div className="profileKeepsakes">
          <Suspense fallback={<Loading />}><Encounters /></Suspense>
          {preview ? <p className="muted">新照片仅保存在此浏览器。</p> : <Stickers />}
        </div>
        {!preview && <div id="letters"><Wishes /></div>}
      </div>
      <Nav active="me" />
    </main>
  );
}

'use client';
import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowUpRight, BookOpen, ChevronRight, LockKeyhole, Mail, Sticker, TreePalm } from 'lucide-react';
import type { ListMyStickersResponse, StickerResponse } from '@/contracts/types';
import { Wishes } from '@/features/actions/Wishes';
import { EntityCard } from '@/features/entity/EntityCard';
import { EncounterRow, FirstPhoto, isFavorite, loadMemories } from '@/features/archive/Encounters';
import { preview, session } from '@/client/api';
import { useResource } from '@/client/useResource';
import { Photo, Nav, Loading, Sheet, dateText } from '@/ui/common';
import './memories.css';

const loadProfile = () => session(true);

function Profile() {
  const { data, error, reload } = useResource(loadProfile);
  if (!data) return <Loading error={error} retry={reload} />;
  const { user } = data;
  return (
    <header>
      <span style={{ backgroundColor: user.avatarColor }}><TreePalm size={31} /></span>
      <div>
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
      <h2>私有贴纸 <small><LockKeyhole size={14} />仅自己可见</small></h2>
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
  const [favorites, filter] = useState(false);
  const params = useSearchParams();
  const memoryId = params.get('memory');
  const personalId = params.get('personal');
  if (!data) return <Loading error={error} retry={reload} />;

  const selected = data.items.find(({ memory, personalEntity }) =>
    memoryId !== null
      ? memory.memoryId === memoryId
      : personalEntity.personalEntityId === personalId && memory.memoryId === personalEntity.primaryMemoryId,
  );
  const collected = data.items.filter(isFavorite);
  const entries = favorites ? collected : data.items;
  function close(changed: boolean) {
    window.history.replaceState(null, '', '/me');
    if (changed) reload();
  }
  return (
    <section className="encounters">
      <div className="myRecordTitle">
        <h2>相遇记录</h2>
        <Link href="/archive?tab=history">搜索全部 <ChevronRight size={16} /></Link>
      </div>
      {(memoryId !== null || personalId !== null) && !selected && (
        <p role="alert">这里没有找到那次相遇。<button className="textBtn" onClick={() => close(false)}>返回全部记录</button></p>
      )}
      {data.items.length > 0 && (
        <div className="encounterFilters">
          <button aria-pressed={!favorites} onClick={() => filter(false)}>全部相遇 <em>{data.items.length}</em></button>
          <button aria-pressed={favorites} onClick={() => filter(true)}>我的收藏 <em>{collected.length}</em></button>
        </div>
      )}
      {entries.map(entry => (
        <EncounterRow key={entry.memory.memoryId} entry={entry}
          open={() => window.history.replaceState(null, '', '/me?' + new URLSearchParams({ memory: entry.memory.memoryId }))} />
      ))}
      {!data.items.length ? <FirstPhoto /> : !entries.length && (
        <button className="basic" onClick={() => filter(false)}>从相遇记录里挑一张收藏</button>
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
        {preview ? <h1>本机样例 · 我的岛</h1> : <Profile />}
        <div className="myShortcuts">
          <Link href="/"><TreePalm size={19} />我的空间</Link>
          <Link href="/archive"><BookOpen size={19} />我的珍藏</Link>
          {!preview && <>
            <a href="#letters"><Mail size={19} />心愿回信</a>
            <a href="#stickers"><Sticker size={19} />私有贴纸</a>
          </>}
        </div>
      </div>
      {preview ? <p className="muted">新照片仅保存在此浏览器。</p> : (
        <>
          <div id="letters"><Wishes /></div>
          <Stickers />
        </>
      )}
      <Suspense fallback={<Loading />}><Encounters /></Suspense>
      <Nav active="me" />
    </main>
  );
}

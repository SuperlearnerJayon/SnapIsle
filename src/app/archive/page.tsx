'use client';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { BookOpen, Bookmark, RefreshCw } from 'lucide-react';
import { preview } from '@/client/api';
import { useResource } from '@/client/useResource';
import type { GetMemoryResponse } from '@/contracts/types';
import { dateText, Loading, Nav } from '@/ui/common';
import { EntityCard } from '@/features/entity/EntityCard';
import { EncounterRow, FirstPhoto, isFavorite, loadMemories, matches } from '@/features/archive/Encounters';
import { PictureBook, SearchField } from '@/features/archive/PictureBook';
import { loadUpdates, PaperTab } from '@/features/archive/Updates';
import './archive.css';

const tabs = { updates: '有了后来', book: '我的珍藏', history: '相遇记录' } as const;
const loadSlips = () => preview ? Promise.resolve([]) : loadUpdates();

function Timeline({ entries, open }: { entries: GetMemoryResponse[]; open: (entry: GetMemoryResponse) => void }) {
  const [term, search] = useState('');
  const filtered = entries.filter(entry => matches(entry, term))
    .sort((a, b) => Date.parse(b.memory.takenAt) - Date.parse(a.memory.takenAt));
  return (
    <section aria-label="相遇记录">
      <SearchField value={term} change={search} />
      {filtered.map((entry, index) => {
        const day = dateText(entry.memory.takenAt);
        return (
          <div key={entry.memory.memoryId}>
            {(!index || day !== dateText(filtered[index - 1].memory.takenAt)) && <h2>{day}</h2>}
            <EncounterRow entry={entry} open={() => open(entry)} />
          </div>
        );
      })}
      {!filtered.length && <p className="archiveHint">没有找到那次相遇，换个词试试。</p>}
    </section>
  );
}

function Archive() {
  const params = useSearchParams();
  const section = params.get('tab');
  const tab = section === 'updates' || section === 'history' ? section : 'book';
  const records = useResource(loadMemories);
  const slips = useResource(loadSlips);
  const [selected, open] = useState<GetMemoryResponse>();
  const entries = records.data?.items ?? [];
  const pages = entries.filter(isFavorite);
  const unread = slips.data?.reduce((sum, item) => sum + item.unreadCount, 0);
  const first = slips.data?.find(item => item.unreadCount > 0);

  function select(key: 'tab' | 'page', value: string) {
    const query = new URLSearchParams(params);
    query.set(key, value);
    window.history.replaceState(null, '', '/archive?' + query);
    if (key === 'tab') window.scrollTo(0, 0);
  }
  return (
    <>
      <header>
        <div>
          <small><BookOpen size={17} />{preview ? '本机样例' : '我的相遇绘本'}</small>
          <h1>档案馆</h1>
        </div>
        <button className="circle" aria-label="刷新档案馆" onClick={() => { slips.reload(); records.reload(); }}>
          <RefreshCw size={18} />
        </button>
      </header>
      <div className="archiveTabs" role="group" aria-label="档案馆分册">
        {Object.entries(tabs).map(([key, label]) => (
          <button key={key} aria-pressed={tab === key} onClick={() => select('tab', key)}>
            {label}{key === 'updates' && !!unread && <b>{unread > 99 ? '99+' : unread}</b>}
          </button>
        ))}
      </div>
      {tab === 'updates' ? (
        <section aria-label="订阅纸签">
          {!slips.data ? <Loading error={slips.error} retry={slips.reload} /> : slips.data.length ? (
            slips.data.map(item => <PaperTab item={item} key={item.entityId} />)
          ) : (
            <div className="archiveBlank">
              <Bookmark />
              <h2>想知道它的后来？</h2>
              <p>{preview ? '本机样例不支持订阅。' : '在公共档案里开启订阅。有人留下新照片时，这里会多一张纸签。'}</p>
              <Link className="basic" href="/map">去地图上看看</Link>
            </div>
          )}
        </section>
      ) : !records.data ? <Loading error={records.error} retry={records.reload} /> : tab === 'history' ? (
        entries.length ? <Timeline entries={entries} open={open} /> : <FirstPhoto />
      ) : (
        <>
          {first && <PaperTab item={first} />}
          {pages.length ? (
            <PictureBook entries={pages} page={params.get('page')} turn={id => select('page', id)} open={open} />
          ) : entries.length ? (
            <div className="archiveBlank">
              <BookOpen />
              <h2>把喜欢的那一刻放进绘本</h2>
              <p>打开一张相遇照片，点「加入收藏」，就能在这里翻到它。</p>
              <button className="basic" onClick={() => select('tab', 'history')}>挑一张相遇照片</button>
            </div>
          ) : <FirstPhoto />}
        </>
      )}
      {selected && <EntityCard item={selected.personalEntity} memoryId={selected.memory.memoryId} fromBook
        close={changed => { open(undefined); if (changed) records.reload(); }} />}
    </>
  );
}

export default function ArchivePage() {
  return (
    <main className="page islandArchive">
      <Suspense fallback={<Loading />}><Archive /></Suspense>
      <Nav active="archive" />
    </main>
  );
}

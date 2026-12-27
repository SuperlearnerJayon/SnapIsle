'use client';
import { Suspense, useEffect, useState } from 'react';
import { travel } from '@/ui/travel';
import { archiveUrl } from '@/features/entity/route';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, Images, History, LockKeyhole, Mail, RefreshCw, UsersRound } from 'lucide-react';
import { api } from '@/client/api';
import { useResource } from '@/client/useResource';
import type { GetMemoryResponse, Memory, PersonalEntity } from '@/contracts/types';
import { dateText, Loading, Nav } from '@/ui/common';
import { EncounterRow, FirstPhoto, type BookEntry, loadMemories, matches } from '@/features/archive/Encounters';
import { PictureBook, SearchField } from '@/features/archive/PictureBook';
import { loadUpdates, PaperTab } from '@/features/archive/Updates';
import './archive.css';

const tabs = { updates: '最新动态', book: '相遇绘本', history: '拍摄记录' } as const;
const loadCollection = async () => (await api()).island();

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

// 入库顺序独立于拍摄时间，补记一张旧照片也会有提示。浏览全部拍摄记录才消除。
function useNewShots(latest: GetMemoryResponse | undefined, reading: boolean) {
  const [unread, mark] = useState(false);
  const owner = latest?.memory.ownerUserId;
  const id = latest?.memory.memoryId;
  useEffect(() => {
    if (!owner || !id) return;
    const key = 'snap:history-seen:' + owner;
    try {
      if (reading) localStorage.setItem(key, id);
      mark(localStorage.getItem(key) !== id);
    } catch {
      mark(false);
    }
  }, [owner, id, reading]);
  return !!id && unread;
}

function Archive({ vision }: { vision: boolean }) {
  const params = useSearchParams();
  const section = params.get('tab');
  const tab = section === 'updates' || section === 'history' ? section : 'book';
  const records = useResource(loadMemories);
  const slips = useResource(loadUpdates);
  const router = useRouter();
  const [photoEdits, setPhotoEdits] = useState<Map<string, Memory>>(() => new Map());
  const [edits, setEdits] = useState<Map<string, PersonalEntity>>(() => new Map());
  const entries = (records.data?.items ?? []).map(({ memory, personalEntity }) => ({
    memory: photoEdits.get(memory.memoryId) ?? memory,
    personalEntity: edits.get(personalEntity.personalEntityId) ?? personalEntity,
  }));
  function open(entry: BookEntry) {
    const url = archiveUrl(entry.personalEntity, tab === 'history' || !entry.personalEntity.entityId ? entry.memory?.memoryId : null);
    travel(() => router.push(url), '.storyZoom, .emptyStory');
  }
  const album = useResource(loadCollection);
  const shelf = params.get('shelf');
  function update(item: PersonalEntity, changed?: Memory) {
    if (changed) {
      // 改日期可能让绘本重排。先固定当前页，更新封面及拍摄记录时仍留在手记位置。
      select('page', item.personalEntityId);
      setPhotoEdits(previous => new Map(previous).set(changed.memoryId, changed));
    }
    setEdits(previous => new Map(previous).set(item.personalEntityId, item));
    if (!item.collected) window.scrollTo(0, 0);
  }
  const items = (album.data?.items ?? []).map(p => edits.get(p.personalEntityId) ?? p).filter(p => p.collected);
  const pocket = shelf === 'private' || (shelf !== 'public' && items.length > 0 && items.every(p => !p.entityId));
  const own = new Map(entries.map(entry => [entry.memory.memoryId, entry.memory]));
  const shared = new Map(album.data?.otherPhotos.map(photo => [photo.entityId, photo]));
  const pages: BookEntry[] = items.filter(p => (p.entityId === null) === pocket)
    .map(personalEntity => ({ personalEntity, memory: own.get(personalEntity.primaryMemoryId ?? ''),
      other: personalEntity.entityId ? shared.get(personalEntity.entityId) : undefined }))
    .sort((a, b) => Date.parse(b.memory?.takenAt ?? b.personalEntity.createdAt) - Date.parse(a.memory?.takenAt ?? a.personalEntity.createdAt));
  const newShots = useNewShots(entries[0], tab === 'history');
  const unread = slips.data?.reduce((sum, item) => sum + item.unreadCount, 0);
  useEffect(() => {
    const refresh = () => { if (!document.hidden) slips.reload(); };
    document.addEventListener('visibilitychange', refresh);
    const timer = window.setInterval(refresh, 30000);
    return () => { document.removeEventListener('visibilitychange', refresh); clearInterval(timer); };
  }, [slips.reload]);

  function select(key: 'tab' | 'page' | 'shelf', value: string) {
    const query = new URLSearchParams(params);
    if (key === 'shelf') query.delete('page');
    if (key === 'tab' && value === 'book') query.delete('tab');
    else query.set(key, value);
    window.history.replaceState(null, '', query.size ? '/archive?' + query : '/archive');
    if (key !== 'page') window.scrollTo(0, 0);
  }
  return (
    <>
      <header className="albumHeader">
        {tab === 'book' ? null : (
          <button className="bookBack" aria-label="我的收藏" onClick={() => select('tab', 'book')}><ArrowLeft /></button>
        )}
        <h1>{tabs[tab]}</h1>
        {tab === 'book' ? <div className="paperTools">
          <button aria-label="最新动态" data-new={!!unread} title={unread ? `${unread} 张未读照片` : '最新动态'}
            onClick={() => select('tab', 'updates')}><Mail size={22} /><span>动态</span></button>
          <button aria-label="拍摄记录" data-new={newShots} onClick={() => select('tab', 'history')}>
            <History size={22} /><span>记录</span>
          </button>
        </div> : <button className="bookBack" aria-label="刷新档案馆" onClick={tab === 'updates' ? slips.reload : records.reload}>
          <RefreshCw size={19} />
        </button>}
      </header>
      <div className="archiveChapter" key={tab}>
        {tab === 'updates' ? (
          <section aria-label="订阅纸签">
            {!slips.data ? <Loading error={slips.error} retry={slips.reload} /> : slips.data.length ? (
              slips.data.map(item => <PaperTab item={item} key={item.entityId} />)
            ) : (
              <div className="archiveBlank">
                <span className="emptyOrbit" aria-hidden="true"><Images size={38} /></span>
                <h2>还没有订阅</h2>
                <p>在公共档案里点「订阅后来」，有人分享新照片时就会出现在这里。</p>
              </div>
            )}
          </section>
        ) : !records.data ? <Loading error={records.error} retry={records.reload} /> : tab === 'history' ? (
          entries.length ? <Timeline entries={entries} open={open} /> : <FirstPhoto artwork={<span className="emptyOrbit" aria-hidden="true"><Images size={38} /></span>} />
        ) : (
          <>
            <div className="shelfChoice" role="group" aria-label="我的收藏">
              <button aria-pressed={!pocket} onClick={() => select('shelf', 'public')}><UsersRound size={16} />大家也见过</button>
              <button aria-pressed={pocket} onClick={() => select('shelf', 'private')}><LockKeyhole size={15} />只留给自己</button>
            </div>
            {!album.data ? <Loading error={album.error} retry={album.reload} /> : pages.length ? (
              <PictureBook vision={vision} key={String(pocket)} update={update} entries={pages} page={params.get('page')} turn={id => select('page', id)} />
            ) : <div className="archiveBlank">
              <span className="emptyOrbit" aria-hidden="true"><Images size={38} /></span>
              <h2>{pocket ? '还没有私人档案' : '还没有收藏公共档案'}</h2>
              <p>{pocket ? '拍下想留在身边的东西，只有你能翻看。' : '拍下你喜欢的东西，看看还有谁也见过它。'}</p>
            </div>}
          </>
        )}
      </div>
    </>
  );
}

export default function ArchivePage({ vision }: { vision: boolean }) {
  return (
    <main className="page islandArchive">
      <Suspense fallback={<Loading />}><Archive vision={vision} /></Suspense>
      <Nav active="archive" />
    </main>
  );
}

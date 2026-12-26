'use client';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';

import { BookOpen, Bell, Images, ArrowLeft } from 'lucide-react';
import { preview } from '@/client/api';
import { useResource } from '@/client/useResource';
import type { GetMemoryResponse } from '@/contracts/types';
import { dateText, Loading, Nav } from '@/ui/common';
import { EntityCard } from '@/features/entity/EntityCard';
import { EncounterRow, isFavorite, loadMemories, matches } from '@/features/archive/Encounters';
import { PictureBook, SearchField, EmptyBook } from '@/features/archive/PictureBook';
import { loadUpdates, PaperTab } from '@/features/archive/Updates';
import './archive.css';
import { EntityTop, PrivateJournal } from '@/features/archive/Journal';

const loadSlips = () => (preview ? Promise.resolve([]) : loadUpdates());

function Timeline({
  entries,
  open,
}: {
  entries: GetMemoryResponse[];
  open: (entry: GetMemoryResponse) => void;
}) {
  const [term, search] = useState('');
  const filtered = entries
    .filter((entry) => matches(entry, term))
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
  const slips = useResource(loadSlips, { intervalMs: 12000 });
  const [selected, open] = useState<GetMemoryResponse>();
  const entries = records.data?.items ?? [];
  const pages = entries
    .filter(isFavorite)
    .sort((a, b) => Date.parse(b.memory.takenAt) - Date.parse(a.memory.takenAt));
  const personal = params.get('personal');
  if (personal) {
    const own = entries.filter((item) => item.personalEntity.personalEntityId === personal);
    return (
      <>
        <EntityTop from={params.get('from')} contribution={null} />
        {!records.data ? (
          <Loading error={records.error} retry={records.reload} />
        ) : own[0] ? (
          <PrivateJournal
            key={personal}
            name={own[0].personalEntity.privateName}
            memories={own.map((x) => x.memory)}
          />
        ) : (
          <p>找不到这份私人档案。</p>
        )}
      </>
    );
  }
  const unread = slips.data?.reduce((sum, item) => sum + item.unreadCount, 0);
  function select(key: 'tab' | 'page', value: string) {
    const query = new URLSearchParams(params);
    query.set(key, value);
    window.history.replaceState(null, '', '/archive?' + query);
    if (key === 'tab') window.scrollTo(0, 0);
  }
  return (
    <>
      <header className="folioHeader">
        {tab === 'book' ? (
          <div className="brand">
            <span>
              <BookOpen size={19} />
            </span>
            <div>
              档案馆<small>SNAPISLE</small>
            </div>
          </div>
        ) : (
          <button className="circle" aria-label="回到绘本" onClick={() => select('tab', 'book')}>
            <ArrowLeft />
          </button>
        )}
        <div>
          <button
            className="circle"
            aria-label="最新动态"
            title="最新动态"
            aria-pressed={tab === 'updates'}
            onClick={() => select('tab', tab === 'updates' ? 'book' : 'updates')}
          >
            <Bell size={20} />
            {!!unread && <i aria-label={unread + ' 条未读'} />}
          </button>
          <button
            className="circle"
            aria-label="拍摄记录"
            title="拍摄记录"
            aria-pressed={tab === 'history'}
            onClick={() => select('tab', tab === 'history' ? 'book' : 'history')}
          >
            <Images size={20} />
          </button>
        </div>
      </header>
      {tab === 'book' ? (
        !records.data ? (
          <Loading error={records.error} retry={records.reload} />
        ) : pages.length ? (
          <PictureBook
            entries={pages}
            all={entries}
            page={params.get('page')}
            turn={(id) => select('page', id)}
          />
        ) : (
          <EmptyBook hasHistory={!!entries.length} history={() => select('tab', 'history')} />
        )
      ) : (
        <div className="archiveChapter">
          <h1>{tab === 'updates' ? '最新动态' : '拍摄记录'}</h1>
          {tab === 'updates' ? (
            !slips.data ? (
              <Loading error={slips.error} retry={slips.reload} />
            ) : slips.data.length ? (
              slips.data.map((item) => <PaperTab item={item} key={item.entityId} />)
            ) : (
              <p>在公共档案里订阅它，有新照片时这里会亮起红点。</p>
            )
          ) : !records.data ? (
            <Loading error={records.error} retry={records.reload} />
          ) : entries.length ? (
            <Timeline entries={entries} open={open} />
          ) : (
            <p>拍下的第一张照片会留在这里。</p>
          )}
        </div>
      )}
      {selected && (
        <EntityCard
          item={selected.personalEntity}
          memoryId={selected.memory.memoryId}
          fromBook
          close={(changed) => {
            open(undefined);
            if (changed) records.reload();
          }}
        />
      )}
    </>
  );
}

export default function ArchivePage() {
  return (
    <main className="page islandArchive">
      <Suspense fallback={<Loading />}>
        <Archive />
      </Suspense>
      <Nav active="archive" />
    </main>
  );
}

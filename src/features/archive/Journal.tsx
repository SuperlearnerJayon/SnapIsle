'use client';
import { useState, useEffect } from 'react';
import { ArrowLeft, ChevronRight, Maximize2, Share2 } from 'lucide-react';
import Link from 'next/link';
import { api, preview, message } from '@/client/api';
import type { Memory } from '@/contracts/types';
import { dateText, Photo, Sheet, Loading, Nav } from '@/ui/common';
import { Wishes } from '../actions/Wishes';
import { useDetail } from '../entity/useDetail';
import { PrivateStory, PublicStory } from './Calendar';
import '../entity/story.css';
import './journal.css';

type PageNavigation = {
  currentEntry: NavigationHistoryEntry | null;
  entries(): NavigationHistoryEntry[];
};

export function EntityTop({ from, contribution }: { from: string | null; contribution: string | null }) {
  const pathname = from === 'island' ? '/' : from === 'archive' ? '/archive' : '/map';
  const fallback = from === 'archive' && contribution ? '/archive?tab=updates' : pathname;
  return (
    <header className="journalBack">
      <Link
        className="circle"
        href={fallback}
        aria-label="返回"
        onNavigate={(event) => {
          // When opened from a book page, go back to its exact tab and query, including page ID.
          const nav = (window as Window & { navigation?: PageNavigation }).navigation;
          const previous = nav?.currentEntry && nav.entries()[nav.currentEntry.index - 1]?.url;
          if (
            previous &&
            new URL(previous).origin === location.origin &&
            new URL(previous).pathname === pathname
          ) {
            event.preventDefault();
            window.history.back();
          }
        }}
      >
        <ArrowLeft />
      </Link>
    </header>
  );
}

export function EntityDetail({
  id,
  from,
  contribution,
}: {
  id: string;
  from: string | null;
  contribution: string | null;
}) {
  return (
    <main className="page entityPage">
      <EntityTop from={from} contribution={contribution} />
      <Journal id={id} contribution={contribution} />
      <Nav active="archive" />
    </main>
  );
}

export function PrivateJournal({ memories, name }: { memories: Memory[]; name: string }) {
  return (
    <div className="journal">
      <PrivateStory name={name} memories={memories} />
      <Originals memories={memories} />
    </div>
  );
}

export function Journal({ id, contribution = null }: { id: string; contribution?: string | null }) {
  const { data, error, reload, selected, select } = useDetail(id, contribution);
  if (!data) return <Loading error={error} retry={reload} />;
  return (
    <div className="journal">
      {error && (
        <button className="textBtn" onClick={reload}>
          更新失败，点此重新读取档案
        </button>
      )}
      <PublicStory detail={data} reload={reload} selected={selected} select={select} />
      {!preview && <Wishes entityId={id} name={data.entity.currentName} />}
      <Originals memories={data.viewerPersonal?.memories ?? []} linked={{ id, selected, select, reload }} />
    </div>
  );
}

function Originals({
  memories,
  linked,
}: {
  memories: Memory[];
  linked?: {
    id: string;
    selected: string | null;
    select: (id: string | null) => void;
    reload: () => Promise<void>;
  };
}) {
  const [note, write] = useState(''),
    [shareMemory, setShareMemory] = useState(''),
    [share, showShare] = useState(false),
    [sending, wait] = useState(false),
    [msg, status] = useState(''),
    [large, zoom] = useState('');
  useEffect(() => {
    if (!msg || share) return;
    const timer = setTimeout(() => status(''), 4500);
    return () => clearTimeout(timer);
  }, [msg, share]);
  const sorted = memories.slice().sort((a, b) => Date.parse(b.takenAt) - Date.parse(a.takenAt));
  const available = sorted.find((m) => !m.activeContributionId);
  async function publish() {
    if (!linked) return;
    const { id, select, reload } = linked;
    wait(true);
    status('');
    try {
      const { contribution } = await (
        await api()
      ).publish(id, { memoryId: shareMemory, caption: note.trim() });
      await reload();
      select(contribution.contributionId);
      showShare(false);
      write('');
      setShareMemory('');
      status('这张照片已公开到档案');
    } catch (x) {
      status(message(x));
    } finally {
      wait(false);
    }
  }
  async function revoke(contributionId: string) {
    if (!linked) return;
    const { select, selected, reload } = linked;
    if (!window.confirm('撤回这张公开照片？你的私人原片仍会保留。')) return;
    wait(true);
    try {
      await (await api()).revoke(contributionId);
      if (selected === contributionId) select(null);
      await reload();
      status('照片已从公共档案撤回');
    } catch (x) {
      status(message(x));
    } finally {
      wait(false);
    }
  }
  return (
    <section className="originals" aria-label="我的原片">
      <header className="journalHeading">
        <h2>
          我的原片 <small>{sorted.length}</small>
        </h2>
        {linked && available && (
          <button
            className="journalAction"
            onClick={() => {
              status('');
              write('');
              setShareMemory(available.memoryId);
              showShare(true);
            }}
          >
            <Share2 size={14} />
            分享一张
          </button>
        )}
      </header>
      {!sorted.length && <p className="muted">还没有拍过它。你拍下的照片会留在这里。</p>}
      <section className="timeline">
        {sorted.map((memory) => {
          const published = memory.activeContributionId;
          return (
            <article className="memoryCard" key={memory.memoryId}>
              <button
                className="memoryPhoto"
                aria-label="放大我的原片"
                onClick={() => zoom(memory.media.originalUrl)}
              >
                <Photo src={memory.media.thumbUrl} />
                <span>
                  <Maximize2 size={16} />
                </span>
              </button>
              <div className="memoryCopy">
                <span className="meta">
                  {dateText(memory.takenAt)} · {published ? '已公开副本，备注私密' : '只对你可见'}
                </span>
                {memory.note && <p>{memory.note}</p>}
                {published && linked && (
                  <button className="textBtn" disabled={sending} onClick={() => revoke(published)}>
                    撤回这张公开照片
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </section>
      {sorted[0] && (
        <Link className="manageOriginals" href={'/me?memory=' + encodeURIComponent(sorted[0].memoryId)}>
          管理私人档案 <ChevronRight size={14} />
        </Link>
      )}
      {msg && (
        <p className="notice" role="status">
          {msg}
        </p>
      )}
      {share && (
        <Sheet title="分享照片" close={() => showShare(false)}>
          <div className="cardText">
            {msg && <small role="alert">{msg}</small>}
            <h2>把这一刻放进它的后来？</h2>
            <p>你的私人原片会继续留在自己的记忆里，分享会创建可单独撤回的公开副本。</p>
            {sorted.map((m) => (
              <button
                key={m.memoryId}
                className={'sharePick ' + (m.memoryId === shareMemory ? 'selected' : '')}
                disabled={!!m.activeContributionId || sending}
                onClick={() => setShareMemory(m.memoryId)}
              >
                <Photo src={m.media.thumbUrl} />
                <span>
                  {dateText(m.takenAt)}
                  {m.note && <small>{m.note}</small>}
                </span>
                {m.activeContributionId && <small>已公开</small>}
              </button>
            ))}
            <textarea
              value={note}
              maxLength={240}
              onChange={(x) => write(x.target.value)}
              placeholder="给看到它的人留一句话"
            />
            <button
              className="primary"
              disabled={sending || !sorted.some((m) => m.memoryId === shareMemory && !m.activeContributionId)}
              onClick={publish}
            >
              确认分享照片
            </button>
          </div>
        </Sheet>
      )}
      {large && (
        <Sheet title="查看照片" close={() => zoom('')}>
          <Photo className="expanded" src={large} />
        </Sheet>
      )}
    </section>
  );
}

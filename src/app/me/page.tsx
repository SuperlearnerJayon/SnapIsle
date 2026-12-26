'use client';
import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Bookmark, ChevronRight, TreePalm } from 'lucide-react';
import { Wishes } from '@/features/actions/Wishes';
import { EntityCard } from '@/features/entity/EntityCard';
import { api, preview } from '@/client/api';
import { useResource } from '@/client/useResource';
import { Photo, Nav, Top, Loading, dateText } from '@/ui/common';
import './memories.css';

const load = async () => (await api()).memories();

function Encounters() {
  const { data, error, reload } = useResource(load);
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
  const collected = data.items.filter(({ memory, personalEntity }) =>
    personalEntity.collected && memory.memoryId === personalEntity.primaryMemoryId,
  );
  const entries = favorites ? collected : data.items;
  function close(changed: boolean) {
    window.history.replaceState(null, '', '/me');
    if (changed) reload();
  }
  return (
    <section className="encounters">
      <h1>相遇记录</h1>
      <p className="muted">
        {preview ? '样例模式 · 新照片仅保存在此浏览器' : '翻开一张照片，回到遇见它的那一天。'}
      </p>
      {(memoryId !== null || personalId !== null) && !selected && (
        <p role="alert">这里没有找到那次相遇。<button onClick={() => close(false)}>返回全部记录</button></p>
      )}
      {data.items.length > 0 && (
        <div className="encounterFilters">
          <button aria-pressed={!favorites} onClick={() => filter(false)}>全部相遇 <em>{data.items.length}</em></button>
          <button aria-pressed={favorites} onClick={() => filter(true)}>我的收藏 <em>{collected.length}</em></button>
        </div>
      )}
      {entries.map(({ memory, personalEntity: item }) => (
        <button
          className="encounterRow"
          key={memory.memoryId}
          onClick={() => window.history.replaceState(null, '', '/me?' + new URLSearchParams({ memory: memory.memoryId }))}
        >
          <Photo src={memory.media.thumbUrl} />
          <span>
            <small>{dateText(memory.takenAt)}{memory.location?.zoneLabel && ' · ' + memory.location.zoneLabel}</small>
            <strong>{item.privateName}</strong>
            {memory.note && <span>{memory.note}</span>}
            <small>
              {item.onIsland ? <><TreePalm size={14} />在岛上</> : item.collected ? <><Bookmark size={14} />已收藏</> : '只记住这次'}
              {memory.activeContributionId && ' · 已分享副本'}
            </small>
          </span>
          <ChevronRight size={17} />
        </button>
      ))}
      {!data.items.length ? (
        <div className="encounterStart">
          <p>第一张照片，留给你想记住的那一刻。</p>
          <Link className="primary" href="/capture">拍第一张照片</Link>
        </div>
      ) : !entries.length && (
        <button className="basic" onClick={() => filter(false)}>从相遇记录里挑一张收藏</button>
      )}
      {selected && (
        <EntityCard
          key={selected.memory.memoryId}
          item={selected.personalEntity}
          memoryId={selected.memory.memoryId}
          close={close}
          fromBook
        />
      )}
    </section>
  );
}

export default function Book() {
  return (
    <main className="page book">
      <Top title="我的图鉴" />
      <Suspense fallback={<Loading />}><Encounters /></Suspense>
      {!preview && <Wishes />}
      <Nav active="me" />
    </main>
  );
}

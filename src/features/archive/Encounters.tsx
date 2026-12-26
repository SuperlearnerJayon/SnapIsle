import type { ReactNode } from 'react';
import { Bookmark, Camera, ChevronRight, TreePalm } from 'lucide-react';
import Link from 'next/link';
import type { GetMemoryResponse } from '@/contracts/types';
import { api } from '@/client/api';
import { Photo, dateText } from '@/ui/common';
import './encounters.css';

export const loadMemories = async () => (await api()).memories();

export function isFavorite({ memory, personalEntity }: GetMemoryResponse) {
  return personalEntity.collected && personalEntity.primaryMemoryId === memory.memoryId;
}

export function matches({ memory, personalEntity }: GetMemoryResponse, query: string) {
  const term = query.trim().toLocaleLowerCase();
  return !term || [personalEntity.privateName, personalEntity.publicCurrentName, memory.note,
    memory.location?.zoneLabel, dateText(memory.takenAt), memory.takenAt.slice(0, 10)]
    .some(value => value?.toLocaleLowerCase().includes(term));
}

export function FirstPhoto({ artwork }: { artwork?: ReactNode }) {
  return (
    <div className="firstEncounter">
      {artwork ?? <Camera size={32} />}
      <p>第一张照片，留给你想记住的那一刻。</p>
      <Link className="primary" href="/capture">去拍第一张，或从相册选</Link>
    </div>
  );
}

export function EncounterRow({ entry: { memory, personalEntity: item }, open, pageNumber }: {
  entry: GetMemoryResponse;
  open: () => void;
  pageNumber?: number;
}) {
  return (
    <button className="encounterRow" onClick={open}>
      <Photo src={memory.media.thumbUrl} />
      <span>
        <small>{dateText(memory.takenAt)}{memory.location?.zoneLabel && ' · ' + memory.location.zoneLabel}</small>
        <strong>{item.privateName}</strong>
        {item.publicCurrentName && <span>大家叫它「{item.publicCurrentName}」</span>}
        {memory.note && <span>{memory.note}</span>}
        <small>
          {item.onIsland ? <><TreePalm size={14} />在岛上</> : item.collected ? <><Bookmark size={14} />已收藏</> : '只记住这次'}
          {memory.activeContributionId && ' · 已分享副本'}
        </small>
      </span>
      {pageNumber ? <span className="archivePageNumber">第 {pageNumber} 页</span> : <ChevronRight size={17} />}
    </button>
  );
}

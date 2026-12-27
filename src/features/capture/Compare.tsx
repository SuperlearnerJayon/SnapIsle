import type { GeoPoint } from '@/contracts/types';
import { useEffect, useState } from 'react';
import { ArrowRight, Camera, Check, ChevronLeft, ChevronRight, MapPin, Sparkles } from 'lucide-react';
import { message } from '@/client/api';
import { Photo } from '@/ui/common';
import { candidate, publicPhotos, type Candidate } from './lookup';
import type { useDiscovery } from './useDiscovery';

type Props = {
  discovery: ReturnType<typeof useDiscovery>;
  src: string;
  aspect: number;
  retake: () => void;
  confirm: (item: Candidate) => void;
  create?: () => void;
};

export function Compare({ discovery: d, src, aspect, retake, confirm, create }: Props) {
  const [index, select] = useState(0);
  const { state, data, result } = d;
  const items = data?.candidates ?? [];
  const match = items[index];
  const certain = result?.status === 'MATCHED' && index === 0;
  const blocked = result?.status === 'REJECTED_NON_PHYSICAL';
  const error = state.status === 'error' ? state.error : undefined;
  const near = !!match && !certain;
  const headline = d.searching ? '有人遇见过 TA 吗？' : error ? '这次没看清' : blocked ? '换个主角吧'
    : !match ? '还没有找到 TA' : certain ? '原来 TA 叫' : '是 TA 吗？';
  return (
    <section className="discovery" data-looking={d.searching} data-near={near}>
      <div className="developing" style={{ width: `min(100%, var(--photo-height) * ${aspect})` }}>
        <img src={src} alt="这次拍到的照片" />
        {near && match.entity.coverMedia && (
          <figure key={match.entity.entityId}>
            <img src={match.compared?.thumbUrl ?? match.entity.coverMedia.thumbUrl} alt="档案里的照片" onError={() => d.fail('这张照片已撤回。')} />
          </figure>
        )}
        {d.searching && <i />}
      </div>
      <div aria-live="polite" className="revelation" key={match?.entity.entityId ?? headline}>
        <p><Sparkles size={16} />{headline}</p>
        {match && (
          <>
            <h1>{match.entity.currentName}</h1>
            {match.compared && <small>{match.reason}</small>}
            <small><MapPin size={14} />{match.entity.publicLocation.zoneLabel}</small>
            {items.length > 1 && (
              <div className="otherMatches">
                <button aria-label="上一位" disabled={index === 0} onClick={() => select(index - 1)}><ChevronLeft /></button>
                {index + 1} / {items.length}
                <button aria-label="下一位" disabled={index + 1 === items.length} onClick={() => select(index + 1)}><ChevronRight /></button>
              </div>
            )}
          </>
        )}
        {blocked && <small>{result.rejectionReason}</small>}
        {error && <small role="alert">{error}</small>}
      </div>
      {!d.searching && (
        <div className="discoverChoices">
          {match ? (
            <>
              <button className="primary" onClick={() => confirm(match)}>
                {certain ? <>认识 TA <ArrowRight size={18} /></> : <><Check size={19} />是</>}
              </button>
              <small>打开档案时收藏这次相遇，原片仅自己可见</small>
            </>
          ) : error ? (
            <button className="primary" onClick={() => d.restart()}>再找一次</button>
          ) : create ? (
            <button className="primary" onClick={create}>为 TA 创建档案</button>
          ) : null}
          <div className="secondThought">
            <button onClick={retake}><Camera size={17} />{near ? '不是，拍拍别的' : '重新拍'}</button>
            {match && create && <button onClick={create}>{near ? '不是，为 TA 创建档案' : '认错了，另建档案'}</button>}

          </div>
        </div>
      )}
    </section>
  );
}

export function Picker({ point, pick }: { point: GeoPoint; pick: (value: Candidate) => void }) {
  const [term, search] = useState('');
  const [rows, setRows] = useState<Awaited<ReturnType<typeof publicPhotos>>>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let gone = false;
    publicPhotos(point).then((list) => { if (!gone) setRows(list); }, (e) => { if (!gone) setError(message(e)); });
    return () => { gone = true; };
  }, [point]);
  return (
    <div className="results picker">
      {error && <p role="alert">{error}</p>}
      {!rows && !error && <small>正在打开公共档案…</small>}
      {rows && !rows.length && <small>暂无可关联的公开照片</small>}
      <input type="search" placeholder="在附近搜索名字或地点" value={term} onChange={e => search(e.target.value)} />
      {rows?.filter(row => (row.title + row.zoneLabel).includes(term.trim())).map((row) => (
        <button key={row.entityId} disabled={busy} onClick={async () => {
          setBusy(true);
          try {
            pick(await candidate(row.entityId, '', row.photoMedia.mediaId));
          } catch (e) {
            setError(message(e));
            setBusy(false);
          }
        }}>
          <Photo src={row.photoMedia.thumbUrl} />
          <span>{row.title}<small>{row.zoneLabel}</small></span>
        </button>
      ))}
    </div>
  );
}

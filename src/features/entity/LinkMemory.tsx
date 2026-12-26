'use client';
import { useEffect, useRef, useState } from 'react';
import { Check, ScanSearch } from 'lucide-react';
import Link from 'next/link';
import { api, message, newId } from '@/client/api';
import type { IdentifyCandidate, Memory } from '@/contracts/types';
import { bounds, type Crop } from '../capture/image';
import { lookup, publicPhotos } from '../capture/lookup';
import { Photo } from '@/ui/common';

type Candidate = Pick<IdentifyCandidate, 'entityId' | 'currentName' | 'zoneLabel' | 'coverMedia'> & { reason?: string };
type Selection = { candidate: Candidate; key: string };

type Props = {
  memory: Memory;
  busy: boolean;
  link: (entityId: string, key: string) => Promise<void>;
};

export function LinkMemory(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <div className="memoryLink">
      <button className="basic" aria-expanded={open} disabled={props.busy} onClick={() => setOpen(!open)}>
        <ScanSearch size={17} />{open ? '暂不关联' : '关联已有档案'}
      </button>
      {open && <Lookup {...props} />}
    </div>
  );
}

function Lookup({ memory, busy, link }: Props) {
  const photo = useRef<HTMLImageElement>(null);
  const request = useRef<AbortController | null>(null);
  const [size, resize] = useState<{ w: number; h: number }>();
  const [crop, select] = useState<Crop>({ x: 0.5, y: 0.5, scale: 0.85 });
  const [area, setArea] = useState(memory.location?.zoneLabel ?? '');
  const [pending, wait] = useState(false);
  const [candidates, suggest] = useState<Candidate[]>([]);
  const [manual, list] = useState<Candidate[]>();
  const [selected, pick] = useState<Selection>();
  const [notice, status] = useState('');
  const [error, warn] = useState('');
  const [conflict, existing] = useState('');
  const position = memory.location && memory.location.source !== 'NONE' ? memory.location : null;
  const [usePoint, sharePoint] = useState(false);
  const canSearch = !!area.trim() || (usePoint && !!position);
  const frame = size && bounds(size.w, size.h, crop);

  useEffect(() => () => request.current?.abort(), []);
  function reset() {
    request.current?.abort();
    wait(false);
    pick(undefined);
    existing('');
    warn('');
    status('');
    suggest([]);
    list(undefined);
  }
  async function search(mode: 'identify' | 'manual') {
    if (!canSearch || busy) return;
    reset();
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    wait(true);
    try {
      if (signal.aborted) return;
      if (mode === 'manual') {
        const markers = await publicPhotos({ area, point: usePoint ? position : null });
        if (signal.aborted) return;
        const nearby = (zone: string) => Number(zone.includes(area.trim()));
        markers.sort((a, b) => nearby(b.zoneLabel) - nearby(a.zoneLabel));
        list(markers.flatMap((m) => m.entityId ? [{
          entityId: m.entityId, currentName: m.title, zoneLabel: m.zoneLabel, coverMedia: m.photoMedia,
        }] : []));
        return;
      }
      if (!photo.current || !size) throw new Error('原片还没准备好，请稍后再试。');
      const { available } = await (await api()).identifyStatus();
      if (signal.aborted) return;
      const found = await lookup(photo.current, crop, { area, point: usePoint ? position : null }, available, signal);
      if (signal.aborted) return;
      const result = found.result;
      if (!result) {
        status(found.notice ?? '本机比对只找相似画面，请人工确认。');
        suggest(found.candidates.flatMap(({ entity, reason }) => entity.coverMedia ? [{
          entityId: entity.entityId, currentName: entity.currentName, zoneLabel: entity.publicLocation.zoneLabel,
          coverMedia: entity.coverMedia, reason,
        }] : []));
        return;
      }
      if (result.status === 'TIMEOUT') throw new Error('比对超时，请重试或手动查找。');
      if (result.status === 'REJECTED_NON_PHYSICAL') {
        status(result.rejectionReason || '这张照片暂时无法辨认，请重新框选实物。');
      } else if (result.status === 'NO_MATCH') {
        status('暂时没有找到相似的档案。可以换个范围，或手动查找。');
      } else if ((result.status === 'MATCHED' || result.status === 'AMBIGUOUS') && result.candidates.length) {
        status('可能是它吗？对照照片，选中后再确认。');
        suggest(result.candidates);
      } else {
        throw new Error('这次没有得到有效结果，请再试一次。');
      }
    } catch (e) {
      if (!signal.aborted) warn(message(e));
    } finally {
      if (!signal.aborted) wait(false);
    }
  }
  async function confirm() {
    if (!selected || busy) return;
    warn('');
    existing('');
    try {
      await link(selected.candidate.entityId, selected.key);
    } catch (e) {
      warn(message(e));
      if (e instanceof Error && 'details' in e && e.details && typeof e.details === 'object'
        && 'existingPersonalEntityId' in e.details && typeof e.details.existingPersonalEntityId === 'string') {
        existing(e.details.existingPersonalEntityId);
      }
    }
  }
  function choices(rows: Candidate[]) {
    return (
      <div className="results picker">
        {rows.map((row) => (
          <button
            key={row.entityId}
            aria-pressed={selected?.candidate.entityId === row.entityId}
            disabled={busy}
            onClick={() => {
              pick({ candidate: row, key: newId() });
              existing('');
              warn('');
            }}
          >
            <Photo src={row.coverMedia.thumbUrl} />
            <span>{row.currentName}<small>{row.zoneLabel}</small>{row.reason && <small>{row.reason}</small>}</span>
            {selected?.candidate.entityId === row.entityId && <Check size={18} />}
          </button>
        ))}
      </div>
    );
  }
  return (
    <div className="memoryLookup">
      <p>看看谁也遇见过它</p>
      <small>轻点照片框选主体。授权后，只发送框内裁片和你选的位置给 AI 比对，照片不会公开。</small>
      <div className="cropArea">
        <button
          className="crop"
          aria-label="点选识别主体"
          disabled={busy}
          onClick={(e) => {
            if (!e.detail) return;
            const r = e.currentTarget.getBoundingClientRect();
            reset();
            select({ ...crop, x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
          }}
          onKeyDown={(e) => {
            if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
            e.preventDefault();
            const step = (n: number, prev: string, next: string) =>
              Math.max(0, Math.min(1, n + (e.key === prev ? -0.05 : e.key === next ? 0.05 : 0)));
            reset();
            select({ ...crop, x: step(crop.x, 'ArrowLeft', 'ArrowRight'), y: step(crop.y, 'ArrowUp', 'ArrowDown') });
          }}
        >
          <img
            ref={photo}
            src={memory.media.originalUrl}
            alt="这次相遇"
            onLoad={(e) => resize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
            onError={() => warn('原片暂时无法打开，仍可手动查找档案。')}
          />
          {frame && size && <span style={{
            left: `${frame.x / size.w * 100}%`, top: `${frame.y / size.h * 100}%`,
            width: `${frame.side / size.w * 100}%`, height: `${frame.side / size.h * 100}%`,
          }} />}
        </button>
      </div>
      <label className="slider">裁片大小
        <input type="range" min={0.25} max={1} step={0.01} disabled={busy} value={crop.scale}
          onChange={(e) => { reset(); select({ ...crop, scale: +e.target.value }); }} />
      </label>
      <label>相遇片区
        <input value={area} maxLength={120} disabled={busy} placeholder="填写当时的区、街道或校名"
          onChange={(e) => { reset(); setArea(e.target.value); sharePoint(false); }} />
      </label>
      {position && <label className="memoryPoint">
        <input type="checkbox" checked={usePoint} disabled={busy}
          onChange={(e) => { reset(); sharePoint(e.target.checked); }} />
        同意比对时使用这张照片保存的坐标
      </label>}
      {!canSearch && <small role="status">先填写相遇片区，或授权使用已保存的坐标，才能查找或手选档案。片区仅用于查找。</small>}
      {pending ? (
        <button className="basic" onClick={reset}>停止查找</button>
      ) : (
        <button className="primary" disabled={!canSearch || !size || busy} onClick={() => search('identify')}>
          同意并查找公共档案
        </button>
      )}
      {notice && <small role="status">{notice}</small>}
      {!!candidates.length && choices(candidates)}
      <details>
        <summary>手动查找档案</summary>
        <small>浏览全库有公开照片的档案，优先显示相遇片区；列表也可能包含其他片区。</small>
        {manual ? manual.length ? choices(manual) : <small>地图上还没有可关联的档案。</small> : (
          <button className="basic" disabled={!canSearch || pending || busy} onClick={() => search('manual')}>
            从公共档案手选（不发照片）
          </button>
        )}
      </details>
      {selected && (
        <>
          <div className="memoryPair">
            <Photo src={memory.media.thumbUrl} alt="我的照片" />
            <Photo src={selected.candidate.coverMedia.thumbUrl} alt={selected.candidate.currentName} />
          </div>
          <small>关联「{selected.candidate.currentName}」后不能换绑。私名和原片都会保留。</small>
          <button className="primary" disabled={busy || !!conflict} onClick={confirm}>确认关联，不公开照片</button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {conflict && <Link className="textBtn" href={'/me?' + new URLSearchParams({ personal: conflict })}>查看已有收藏</Link>}
    </div>
  );
}

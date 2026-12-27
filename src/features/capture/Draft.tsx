import { useEffect, useRef, useState } from 'react';
import { SubjectCut } from './SubjectCut';
import type { GeoPoint, SubjectOutline } from '@/contracts/types';
import { useRouter } from 'next/navigation';
import type { CreatePublicEntityRequest, SaveToIslandRequest, SaveToIslandResponse } from '@/contracts/types';
import { api, message, server } from '@/client/api';
import { Photo, Sheet } from '@/ui/common';
import { bounds, type Crop } from './image';
import { archiveUrl } from '../entity/route';
import { candidate, type Candidate } from './lookup';
import { Compare, Picker } from './Compare';
import { useDiscovery } from './useDiscovery';

export type Shot = { id: string; src: string; takenAt: string };
export type SaveAction = SaveToIslandRequest['intent'] | 'CREATE';
type Props = {
  shot: Shot;
  point: GeoPoint;
  enabled: boolean;
  target: string | null;
  options: boolean;
  closeOptions: () => void;
  retake: () => void;
  action: SaveAction | null;
  setAction: (action: SaveAction | null) => void;
};

function localDay(when: string) {
  const date = new Date(when);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export function Draft({ shot, point, enabled, target, options, closeOptions, retake, action, setAction }: Props) {
  const saving = action !== null;
  const router = useRouter();
  const photo = useRef<HTMLImageElement>(null);
  const [size, resize] = useState({ w: 1, h: 1 });
  const [crop, setCrop] = useState<Crop>({ x: 0.5, y: 0.5, scale: 0.88 });
  const { x, y, side } = bounds(size.w, size.h, crop);
  const [name, rename] = useState('');
  const [note, write] = useState('');
  const [takenAt, date] = useState(shot.takenAt);
  const [creating, create] = useState(false);
  const [title, label] = useState('');
  const [zone, setZone] = useState('');
  const [showNotes, setShowNotes] = useState(false);
  const [error, warn] = useState('');
  const lock = useRef(false);
  const d = useDiscovery(photo, crop, enabled, target, point);
  const { result, reason } = d;
  const [outline, trace] = useState<SubjectOutline>();
  const blocked = result?.status === 'REJECTED_NON_PHYSICAL';
  const [manual, browse] = useState(false);
  const [picked, pick] = useState<Candidate>();
  function startArchive() {
    warn('');
    create(true);
  }
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' }); }, [options]);
  const [revision, setRevision] = useState(0);
  function change() {
    if (lock.current) return;
    pick(undefined);
    browse(false);
    d.restart();
    setRevision((n) => n + 1);
    warn('');
    label('');
    setZone('');
  }
  function adjust(next: Crop) {
    setCrop(next);
    change();
  }
  async function save(action: SaveAction, selected?: Candidate) {
    if (lock.current || blocked) return;
    const common = {
      originalImageDataUrl: shot.src, outline,
      privateName: selected?.viewerPersonal ? undefined : name.trim() || undefined,
      modelHint: selected ? undefined : result?.suggestedModelHint,
      takenAt,
      idempotencyKey: shot.id,
    };
    lock.current = true;
    setAction(action);
    warn('');
    d.stop();
    try {
      const client = await api();
      const references = selected ? [selected] : action === 'CREATE' ? d.data?.candidates ?? [] : [];
      if (references.length) {
        // A public cover can be withdrawn while the user compares two photos.
        for (const { entity, compared } of references) {
          if (compared) await candidate(entity.entityId, '', entity.coverMedia?.mediaId, compared.mediaId);
        }
        const { markers } = await client.map('PUBLIC');
        if (references.some(({ entity }) => !markers.some((m) =>
          m.entityId === entity.entityId && m.photoMedia.mediaId === entity.coverMedia?.mediaId))) {
          create(false);
          d.fail('档案照片已经变更，请重新查找。');
          lock.current = false;
          setAction(null);
          return;
        }
      }
      let saved: Pick<SaveToIslandResponse, 'memory' | 'personalEntity'>;
      if (action === 'CREATE') {
        if (!point || !reason || !title.trim()) throw new Error('请确认拍摄地和公开名称。');
        const body: CreatePublicEntityRequest = {
          ...common, creationReason: reason, initialPublicName: title.trim(),
          location: { ...point, zoneLabel: zone.trim() || point.zoneLabel }, summary: result?.visualSummary || title.trim(),
        };
        saved = await client.create(body);
      } else {
        if (!selected) throw new Error('请先选一个档案。');
        const response = await client.save({
          ...common, intent: action, entityId: selected.entity.entityId,
          note: note.trim(), location: point,
        });
        saved = response;
      }
      router.replace(archiveUrl(saved.personalEntity, saved.memory.memoryId, 'capture'));
    } catch (e) {
      lock.current = false;
      if (d.state.status === 'pending' || d.state.status === 'idle') change();
      warn(message(e));
      setAction(null);
    }
  }
  return (
    <>
      <fieldset className="shotDraft" disabled={saving}>
        <div className="shotPrint" hidden={!options} data-searching={d.searching && !saving}>
          <div className="cropArea">
            <button className="crop" aria-label="点选识别主体" onClick={(e) => {
              const box = e.currentTarget.getBoundingClientRect();
              adjust({ ...crop, x: e.detail ? (e.clientX - box.left) / box.width : 0.5,
                y: e.detail ? (e.clientY - box.top) / box.height : 0.5 });
            }}>
              <img ref={photo} src={shot.src} alt="原片预览"
                onLoad={(e) => resize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} />
              <span className="shotFocus" aria-hidden="true" style={{ left: `${x / size.w * 100}%`, top: `${y / size.h * 100}%`,
                width: `${side / size.w * 100}%`, height: `${side / size.h * 100}%` }}>
                <i key={`${crop.x}:${crop.y}`} />
              </span>
            </button>
          </div>
          <label className="slider">
            <span>主体范围</span>
            <input aria-label="识别范围" type="range" min={0.25} max={1} step={0.01} value={crop.scale}
              onChange={(e) => adjust({ ...crop, scale: Number(e.target.value) })} />
          </label>
        </div>
        {!options && (
          <Compare key={revision} discovery={d} src={shot.src} retake={retake}
            confirm={item => save('BRING_HOME', item)}
            create={reason ? startArchive : undefined} />
        )}
        {options && !blocked && (
          <>
            <SubjectCut enabled={enabled} src={shot.src} value={outline} change={trace} />
            <button className="textBtn" aria-expanded={manual} onClick={() => browse(!manual)}>从公共档案手选</button>
            {manual && <Picker point={point} pick={item => { pick(item); browse(false); }} />}
            <button
              type="button"
              className="shotNoteToggle"
              aria-expanded={showNotes}
              onClick={() => setShowNotes((v) => !v)}
            >
              <span>{showNotes ? '收起爱称与手记' : name || note ? `已写：${name || note.slice(0, 14)}` : '+ 写下我的爱称、手记或日期（选填）'}</span>
            </button>
            {showNotes && (
              <div className="shotNotes">
                <input aria-label="我的爱称" maxLength={32} placeholder="只有我知道的爱称（选填）"
                  value={name} onChange={(e) => rename(e.target.value)} />
                {result?.visualSummary && (
                  <Suggestions key={revision} summary={result.visualSummary} rename={rename} />
                )}
                <textarea aria-label="记忆" rows={2} maxLength={500} placeholder="这一天，想记住什么？（选填）"
                  value={note} onChange={(e) => write(e.target.value)} />
                <label className="shotDay">相遇日期
                  <input type="date" aria-label="相遇日期" value={localDay(takenAt)} max={localDay(new Date().toISOString())}
                    onChange={(e) => {
                      if (e.target.value && e.target.validity.valid) date(new Date(e.target.value + 'T12:00:00').toISOString());
                    }} />
                </label>
              </div>
            )}
            {picked ? (
              <button className="primary" onClick={() => save('BRING_HOME', picked)}>收藏并打开「{picked.entity.currentName}」</button>
            ) : <button className="primary" onClick={closeOptions}>回到识别结果</button>}
          </>
        )}
        {!creating && error && <p role="alert">{error}</p>}
      </fieldset>
      {action === 'BRING_HOME' && <Departure src={shot.src} />}
      {action === 'RECORD' && <small className="shotSaving" role="status">正在保存记录…</small>}
      {creating && reason && (
        <Sheet title="公开建档" close={() => { if (!saving) create(false); }}>
          <fieldset className="cardText shotPublish" disabled={saving}>
            <h2>为它建一份公共档案？</h2>
            <Photo src={shot.src} alt="公开照片预览" />
            {result?.visualSummary && <p>{result.visualSummary}</p>}
            <input aria-label="公开名称" placeholder="公开名称" maxLength={32} value={title} onChange={(e) => label(e.target.value)} />
            <small>拍摄地 · {point.lat.toFixed(4)}, {point.lng.toFixed(4)}</small>
            <SubjectCut enabled={enabled} src={shot.src} value={outline} change={trace} />
            {point && <input aria-label="公开地点名称" maxLength={80} placeholder="公开地点名称（选填）" value={zone} onChange={(e) => setZone(e.target.value)} />}
            <small>即便已抠图，完整照片副本、名称、描述、日期 {localDay(takenAt)} 和约百米范围的地点将公开，同时加入收藏。私名仅自己可见。{note.trim() && '本次建档不保存私人备注。'}</small>
            {error && <p role="alert">{error}</p>}
            {action === 'CREATE' && <Departure src={shot.src} />}
            {point && title.trim() && <button className="primary" onClick={() => save('CREATE')}>确认公开这张照片</button>}
          </fieldset>
        </Sheet>
      )}
    </>
  );
}

function Departure({ src }: { src: string }) {
  return (
    <div className="shotDeparture" role="status">
      <div aria-hidden="true"><img src={src} alt="" /></div>
      正在保存…
    </div>
  );
}

function Suggestions({ summary, rename }: { summary: string; rename: (name: string) => void }) {
  const [ideas, setIdeas] = useState<string[]>();
  const [error, setError] = useState('');
  const [waiting, wait] = useState(false);
  return (
    <div className="shotIdeas">
      <button className="textBtn" disabled={waiting} onClick={async () => {
        wait(true);
        setError('');
        try {
          const { suggestions } = await server.suggest({ kind: 'NAME', visualSummary: summary });
          setIdeas(suggestions);
          if (!suggestions.length) setError('没有收到建议，可以自己取名。');
        } catch (e) { setError(message(e)); }
        finally { wait(false); }
      }}>{waiting ? '想一想…' : '帮我想个名字'}</button>
      {ideas?.map((i) => <button key={i} className="textBtn" onClick={() => rename(i)}>{i}</button>)}
      {error && <small>{error}</small>}
    </div>
  );
}

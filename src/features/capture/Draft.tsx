import { useRef, useState } from 'react';
import { House, LockKeyhole, NotebookPen, ScanLine } from 'lucide-react';
import { useRouter } from 'next/navigation';
import type { CreatePublicEntityRequest, SaveToIslandRequest, SaveToIslandResponse } from '@/contracts/types';
import { api, message, preview, server } from '@/client/api';
import { Photo, Sheet } from '@/ui/common';
import { bounds, type Crop } from './image';
import { Shore } from './Shore';
import { Compare } from './Compare';
import { useDiscovery } from './useDiscovery';
import { coordinates, SearchLocation } from './SearchLocation';
import { earliestEncounterDay, encounterDateAtNoon, validEncounterDate } from '@/shared/encounter-date';

export type Shot = { id: string; src: string; takenAt: string };
export type SaveAction = SaveToIslandRequest['intent'] | 'CREATE';
type Props = {
  shot: Shot;
  enabled: boolean;
  target: string | null;
  action: SaveAction | null;
  setAction: (action: SaveAction | null) => void;
};

function localDay(when: string) {
  const date = new Date(when);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

async function placeOnActiveIsland(id: string) {
  if (preview) return;
  try {
    const island = localStorage.getItem('snap:active');
    if (!island || island === 'home') return;
    const world = await server.world();
    if (world.islands.some((i) => i.id === island) && !world.places.some((p) => p.id === id)) {
      await server.saveWorld({ ...world, places: [...world.places, { id, island }] });
    }
  } catch {
    // A layout or browser storage failure must not trigger a second upload.
    try { sessionStorage.setItem('snap:arrived-home', '1'); } catch { /* Storage is optional. */ }
  }
}

export function Draft({ shot, enabled, target, action, setAction }: Props) {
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
  const [error, warn] = useState('');
  const lock = useRef(false);
  const d = useDiscovery(photo, crop, enabled, target);
  const { selected, scope, result, reason } = d;
  const point = scope?.point;
  const blocked = result?.status === 'REJECTED_NON_PHYSICAL';
  const [revision, setRevision] = useState(0);
  function change(next: typeof d.search) {
    if (lock.current) return;
    d.restart(next);
    setRevision((n) => n + 1);
    warn('');
    label('');
    setZone('');
  }
  function adjust(next: Crop) {
    setCrop(next);
    change(d.search);
  }
  async function save(action: SaveAction) {
    if (lock.current || blocked) return;
    if (!validEncounterDate(takenAt)) return warn('请将相遇日期设为 1900 年至今天之间。');
    const common = {
      originalImageDataUrl: shot.src,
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
      if (references.length && !preview) {
        // A public cover can be withdrawn while the user compares two photos.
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
      let reused = false;
      if (action === 'CREATE') {
        if (!point || !reason || !result || !title.trim()) throw new Error('请确认拍摄地和公开名称。');
        const body: CreatePublicEntityRequest = {
          ...common, creationReason: reason, initialPublicName: title.trim(),
          location: { ...point, zoneLabel: zone.trim() || point.zoneLabel }, summary: result.visualSummary,
        };
        saved = await client.create(body);
      } else {
        const response = await client.save({
          ...common, intent: action, entityId: selected?.entity.entityId ?? null,
          note: note.trim(), location: selected ? point ?? null : null,
        });
        saved = response;
        reused = response.reusedPersonalEntity;
      }
      const memory = saved.memory.memoryId;
      if (action === 'RECORD' || !saved.personalEntity.onIsland) {
        router.replace('/me?' + new URLSearchParams({ memory }));
        return;
      }
      const open = saved.personalEntity.personalEntityId;
      if (!reused) await placeOnActiveIsland(open);
      router.replace('/?' + new URLSearchParams({ open, memory }));
    } catch (e) {
      lock.current = false;
      if (d.state.status === 'pending' || d.state.status === 'idle') change(null);
      warn(message(e));
      setAction(null);
    }
  }
  return (
    <>
      <fieldset className="shotDraft" disabled={saving}>
        <div className="shotPrint" data-searching={d.searching && !saving}>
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
          <label className="slider">轻点选主体
            <input aria-label="识别范围" type="range" min={0.25} max={1} step={0.01} value={crop.scale}
              onChange={(e) => adjust({ ...crop, scale: Number(e.target.value) })} />裁片大小
          </label>
        </div>
        {!d.search || d.search.kind === 'target' ? (
          <button className="shotSearch" aria-label="公共查找" onClick={() => change({ kind: 'nearby', scope: { area: '', point: null } })}>
            <ScanLine size={19} />公共查找 <small>看看谁也遇见过它</small>
          </button>
        ) : (
          <SearchLocation enabled={enabled} scope={d.search.scope}
            change={(scope) => change({ kind: 'nearby', scope })} cancel={() => change(null)} />
        )}
        {d.search && <Compare key={revision + ':' + d.state.status} discovery={d} src={shot.src} date={takenAt} />}
        {reason && !preview && (point ? (
          <button className="textBtn" onClick={() => { warn(''); create(true); }}>用这张照片新建公共档案</button>
        ) : <p className="shotHint">片区只能查找。新建公共档案前，请在上方用定位或地图确认真实拍摄点，再比对一次。</p>)}
        {!blocked && (
          <>
            <div className="shotNotes">
              {selected?.viewerPersonal ? <small>沿用私名 · {selected.viewerPersonal.personalEntity.privateName}</small> : (
                <input aria-label="我的爱称" maxLength={32} placeholder="只有我知道的爱称（选填）"
                  value={name} onChange={(e) => rename(e.target.value)} />
              )}
              {result?.visualSummary && !selected?.viewerPersonal && !preview && (
                <Suggestions key={revision} summary={result.visualSummary} rename={rename} />
              )}
              <textarea aria-label="记忆" rows={2} maxLength={500} placeholder="这一天，想记住什么？（选填）"
                value={note} onChange={(e) => write(e.target.value)} />
              <label className="shotDay">相遇日期
                <input type="date" aria-label="相遇日期" value={localDay(takenAt)} min={earliestEncounterDay} max={localDay(new Date().toISOString())}
                  onChange={(e) => {
                    if (e.target.value && e.target.validity.valid) {
                      date(encounterDateAtNoon(e.target.value));
                      warn('');
                    } else warn('请将相遇日期设为 1900 年至今天之间。');
                  }} />
              </label>
            </div>
            <small><LockKeyhole size={14} />{selected
              ? `关联「${selected.entity.currentName}」，原片${point ? '与拍摄点' : ''}仅自己可见。`
              : '只保存完整原片和你写下的回忆，不需要位置。'}</small>
            {!creating && error && <p role="alert">{error}</p>}
            <div className="line shotActions">
              <button className="basic" onClick={() => save('RECORD')}><NotebookPen size={17} />只记住这次</button>
              <button className="primary" onClick={() => save('BRING_HOME')}><House size={17} />带你回家</button>
            </div>
          </>
        )}
      </fieldset>
      {action === 'BRING_HOME' && <Departure src={shot.src} />}
      {action === 'RECORD' && <small className="shotSaving" role="status">正在收好这次相遇…</small>}
      {creating && point && reason && result && (
        <Sheet title="公开建档" close={() => { if (!saving) create(false); }}>
          <fieldset className="cardText shotPublish" disabled={saving}>
            <h2>为它建一份公共档案？</h2>
            <Photo src={shot.src} alt="公开照片预览" />
            <p>{result.visualSummary}</p>
            <input aria-label="公开名称" placeholder="公开名称" maxLength={32} value={title} onChange={(e) => label(e.target.value)} />
            <input aria-label="公开地点名称" maxLength={80} placeholder="公开地点名称（选填）" value={zone} onChange={(e) => setZone(e.target.value)} />
            <small>拍摄点 · {coordinates(point)}（公开时约至百米）</small>
            <small>完整照片副本、名称、描述、日期 {localDay(takenAt)} 和大致地点将公开，同时带回小岛。私名仅自己可见。{note.trim() && '本次建档不保存私人备注。'}</small>
            {error && <p role="alert">{error}</p>}
            {action === 'CREATE' && <Departure src={shot.src} />}
            <button className="primary" disabled={!title.trim()} onClick={() => save('CREATE')}>确认公开这张照片</button>
          </fieldset>
        </Sheet>
      )}
    </>
  );
}

function Departure({ src }: { src: string }) {
  return (
    <div className="shotDeparture" role="status">
      <div aria-hidden="true"><img src={src} alt="" /><Shore /></div>
      正在收好这次相遇，带你回家…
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

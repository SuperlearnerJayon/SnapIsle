import { useEffect, useState } from 'react';
import { Check, ChevronDown, ChevronsLeftRight, Columns2, MapPin, ScanLine } from 'lucide-react';
import { message, preview } from '@/client/api';
import { dateText, Photo } from '@/ui/common';
import { candidate, publicPhotos, type Candidate, type SearchArea } from './lookup';
import type { useDiscovery } from './useDiscovery';

type Discovery = ReturnType<typeof useDiscovery>;
export function Compare({ discovery: d, src, date }: { discovery: Discovery; src: string; date: string }) {
  const { state, scope, result, data, selected } = d;
  const [manual, setManual] = useState(false);
  const [picked, setPicked] = useState<Candidate>();
  const blocked = result?.status === 'REJECTED_NON_PHYSICAL';
  const canBrowse = (state.status === 'ready' || state.status === 'error') && !blocked && scope && (scope.area.trim() || scope.point) && !preview;
  const items = selected ? [selected] : picked ? [picked] : manual ? [] : data?.candidates || [];
  const canReject = !picked && !selected && (result?.status === 'MATCHED' || result?.status === 'AMBIGUOUS');
  return (
    <section className="compareShot">
      {!picked && !selected && (
        <div aria-live="polite">
          {d.searching && <div className="meta shotSeeking"><ScanLine size={17} />正在翻找以前的照片…</div>}
          {state.status === 'error' && <p role="alert">{state.error}</p>}
          {data?.notice && <small role="status">{data.notice}</small>}
          {blocked && <p>{result.rejectionReason || '暂时无法为这个画面建档。可以换一个主体再试。'}</p>}
          {result?.status === 'NO_MATCH' && <p>暂时没找到相同的档案。可以先把这张照片留给自己。</p>}
          {data && !result && !data.candidates.length && <p>本机没找到相似画面。也可以手动翻翻公共档案。</p>}
          {(state.status === 'error' || blocked) && <button className="textBtn" onClick={() => d.restart(d.search)}>重新查找</button>}
        </div>
      )}
      {!!items.length && (
        <div className="shotMatches" data-linked={!!selected}>
          <strong aria-live="polite">{selected ? selected.viewerPersonal ? '又见面了，再记一次？' : '记在同一份档案下' : '是你遇见的它吗？'}</strong>
          {items.map((item) => {
            const { entity, viewerPersonal } = item;
            const last = selected && viewerPersonal?.memories[0];
            const old = last ? last.media : entity.coverMedia;
            const when = last ? last.takenAt : item.takenAt;
            return (
              <article key={entity.entityId} aria-label={entity.currentName}>
                {old && <PhotoPair key={old.mediaId} old={old.thumbUrl} when={when} last={!!last} src={src} date={date}
                  fail={() => { setPicked(undefined); d.fail('照片已失效，请重新查找。'); }} />}
                <b>{entity.currentName}</b>
                <small><MapPin size={13} />{entity.publicLocation.zoneLabel}</small>
                <p>{last ? `你叫它「${viewerPersonal.personalEntity.privateName}」。这张照片会追加到原来的相遇里。` : item.reason}</p>
                {selected ? (
                  <button className="textBtn" onClick={() => { d.choose(); setPicked(undefined); }}>取消关联</button>
                ) : (
                  <button className="basic" onClick={() => { d.choose(item); setPicked(undefined); }}><Check size={17} />就是它</button>
                )}
              </article>
            );
          })}
          {canReject && !d.rejected && <button className="textBtn" onClick={d.exclude}>都不是，想为它建档</button>}
          {!selected && <button className="textBtn" onClick={() => d.restart(null)}>不确定，先不关联</button>}
        </div>
      )}
      {canBrowse && !selected && (
        <>
          <button className="textBtn" aria-expanded={manual} onClick={() => {
            setManual(!manual);
            setPicked(undefined);
            d.choose();
          }}><ChevronDown size={16} />{manual ? '收起公共档案' : '从公共档案手选'}</button>
          {manual && <Picker scope={scope} pick={(item) => { setManual(false); setPicked(item); }} />}
        </>
      )}
    </section>
  );
}

function PhotoPair({ old, when, last, src, date, fail }: {
  old: string; when?: string; last: boolean; src: string; date: string; fail: () => void;
}) {
  const [layered, setLayered] = useState(false);
  const [split, setSplit] = useState(50);
  return (
    <div className="shotPair" data-layered={layered}>
      <div className="shotFrames">
        <img src={src} alt="这次相遇" onLoad={(e) => { e.currentTarget.dataset.ready = 'true'; }} />
        <img src={old} alt={last ? '我的上次相遇' : '档案旧照'} onError={fail}
          onLoad={(e) => { e.currentTarget.dataset.ready = 'true'; }}
          style={layered ? { clipPath: `inset(0 ${100 - split}% 0 0)` } : undefined} />
        {layered && (
          <>
            <i style={{ left: `${split}%` }} aria-hidden="true"><ChevronsLeftRight size={20} /></i>
            <input type="range" aria-label="滑动对比两张照片" aria-valuetext={`旧照占 ${split}%`}
              min={0} max={100} value={split} onChange={(event) => setSplit(Number(event.target.value))} />
          </>
        )}
      </div>
      <div className="shotDates">
        <div>{last ? '我上次拍的' : '档案照片'}{when && <time dateTime={when}>{dateText(when)}</time>}</div>
        <button aria-pressed={layered} onClick={() => setLayered(!layered)}>
          {layered ? <Columns2 size={15} /> : <ChevronsLeftRight size={16} />}
          {layered ? '并排看' : '叠图对比'}
        </button>
        <div>这一次<time dateTime={date}>{dateText(date)}</time></div>
      </div>
    </div>
  );
}

function Picker({ scope, pick }: { scope: SearchArea; pick: (value: Candidate) => void }) {
  const [rows, setRows] = useState<Awaited<ReturnType<typeof publicPhotos>>>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let gone = false;
    publicPhotos(scope).then((list) => { if (!gone) setRows(list); }, (e) => { if (!gone) setError(message(e)); });
    return () => { gone = true; };
  }, [scope]);
  return (
    <div className="results picker">
      {error && <p role="alert">{error}</p>}
      {!rows && !error && <small>正在打开公共档案…</small>}
      {rows && !rows.length && <small>暂无可关联的公开照片</small>}
      {rows?.map((row) => (
        <button key={row.entityId} disabled={busy} onClick={async () => {
          setBusy(true);
          try {
            pick(await candidate(row.entityId, '你选的公共档案，看看细节是否相同。', row.photoMedia.mediaId));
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

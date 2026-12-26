import { useCallback, useState } from 'react';
import Link from 'next/link';
import { Bell, BellRing, ChevronLeft, ChevronRight, Columns2, ChevronsLeftRight, Maximize2 } from 'lucide-react';
import type { Contribution, EntityDetailResponse } from '@/contracts/types';
import { message, preview, server } from '@/client/api';
import { useResource } from '@/client/useResource';
import { dateText, Photo, Sheet } from '@/ui/common';
import Squeeze, { ToyButton } from './Squeeze';

function Subscription({ id, displayed, show, revision }: {
  id: string;
  displayed?: string;
  show: (id: string) => void;
  revision: string;
}) {
  const { data, error, reload } = useResource(useCallback(async () => {
    const { items } = await server.subscriptions();
    return items.find((item) => item.entityId === id) ?? null;
  }, [id, revision]));
  const [pending, wait] = useState(false);
  const [feedback, say] = useState('');
  async function update(op: 'toggle' | 'read') {
    if (pending || data === undefined) return;
    wait(true);
    say('');
    try {
      if (op === 'toggle') {
        const { subscribed } = await server.subscribe(id, !data);
        say(subscribed ? '订阅好了。新的照片会出现在档案馆。' : '已取消订阅。');
      } else if (displayed) {
        const { unreadCount } = await server.readSubscription(id, displayed);
        say(unreadCount ? '还剩 ' + unreadCount + ' 张未读。' : '已经读到这里了。');
      }
    } catch (e) {
      say(message(e));
    } finally {
      reload();
      wait(false);
    }
  }
  const latest = data?.latest?.contributionId;
  return (
    <div className="storyUpdates">
      {error ? <button className="textBtn" onClick={reload}>重试读取订阅</button> : (
        <button className="textBtn" disabled={pending || data === undefined}
          aria-pressed={!!data} onClick={() => update('toggle')}>
          {data ? <BellRing size={16} /> : <Bell size={16} />}
          {data === undefined ? '读取订阅中…' : data ? '取消订阅' : '订阅后来'}
        </button>
      )}
      {data && data.unreadCount > 0 && (
        <>
          <strong>{data.unreadCount} 张未读</strong>
          {latest && latest !== displayed && (
            <button className="textBtn" onClick={() => show(latest)}>看最新发布</button>
          )}
          {displayed && (
            <button className="textBtn" disabled={pending} onClick={() => update('read')}>确认已读至此</button>
          )}
        </>
      )}
      {feedback && <small role="status">{feedback}</small>}
    </div>
  );
}

function Frame({ photo, loaded, onLoad }: {
  photo: Contribution;
  loaded: boolean;
  onLoad: (ok: boolean) => void;
}) {
  const [open, setOpen] = useState<'zoom' | 'toy'>();
  const [broken, fail] = useState(false);
  const close = () => setOpen(undefined);
  return (
    <div className="entityHero storyFrame">
      {broken ? (
        <button className="textBtn" onClick={() => fail(false)}>
          照片暂不可见，点此重试
        </button>
      ) : (
        <button className="storyZoom" aria-label="查看完整公开照片" disabled={!loaded} onClick={() => setOpen('zoom')}>
          <img alt={photo.authorNickname + ' 公开的照片'} src={photo.media.originalUrl}
            onLoad={() => onLoad(true)} onError={() => { onLoad(false); fail(true); }} />
          <Maximize2 size={17} />
        </button>
      )}
      {loaded && !preview && (
        <ToyButton onClick={() => setOpen('toy')} />
      )}
      {open === 'zoom' && (
        <Sheet title="查看公开照片" close={close}><Photo className="expanded" src={photo.media.originalUrl} /></Sheet>
      )}
      {open === 'toy' && (
        <Sheet title="捏捏乐" close={close}>
          <Squeeze contributionId={photo.contributionId} />
          <div className="storyToyFooter">
            <small>用这张公开照片玩一会儿，免费。</small>
            <button className="basic" onClick={close}>返回照片</button>
          </div>
        </Sheet>
      )}
    </div>
  );
}

function elapsed(earlier: Contribution, later: Contribution) {
  const days = Math.floor((Date.parse(later.takenAt) - Date.parse(earlier.takenAt)) / 86_400_000);
  return days ? '相隔 ' + days.toLocaleString('zh-CN') + ' 天' : '相隔不到一天';
}

function Comparison({ earlier, later }: { earlier: Contribution; later: Contribution }) {
  const [split, setSplit] = useState(50);
  return (
    <div className="storyPair" role="group" aria-label="两次相遇">
      <div className="storySplit">
        <div style={{ clipPath: 'inset(0 ' + (100 - split) + '% 0 0)' }}>
          <Photo src={earlier.media.originalUrl} alt={dateText(earlier.takenAt) + '的照片'} />
        </div>
        <div style={{ clipPath: 'inset(0 0 0 ' + split + '%)' }}>
          <Photo src={later.media.originalUrl} alt={dateText(later.takenAt) + '的照片'} />
        </div>
        <span aria-hidden="true" style={{ left: split + '%' }}><ChevronsLeftRight /></span>
        <input type="range" min={0} max={100} value={split} aria-label="拖动对照两张照片"
          aria-valuetext={'左图 ' + split + '%，右图 ' + (100 - split) + '%'}
          onChange={(event) => setSplit(event.target.valueAsNumber)} />
      </div>
      <div className="storyCredits">
        {[earlier, later].map((photo) => (
          <div key={photo.contributionId}>
            <time dateTime={photo.takenAt}>{dateText(photo.takenAt)}</time>
            <small>{photo.authorNickname}</small>
          </div>
        ))}
      </div>
      <small>{elapsed(earlier, later)} · 左右拖动，看两次相遇的变化</small>
    </div>
  );
}

export function PhotoTimeline({ detail, selected, select }: {
  detail: EntityDetailResponse;
  selected: string | null;
  select: (id: string) => void;
}) {
  const { entity, viewerPersonal } = detail;
  const [compare, setCompare] = useState(false);
  const [loaded, setLoaded] = useState('');
  const photos = detail.contributions.filter((c) => c.status === 'ACTIVE')
    .reverse().sort((a, b) => Date.parse(a.takenAt) - Date.parse(b.takenAt));
  const found = photos.findIndex((c) => c.contributionId === selected);
  const index = found >= 0 ? found : photos.length - 1;
  const current = photos[index];
  const earlier = photos[0];
  const latest = photos[photos.length - 1];
  const later = index === 0 ? latest : current;
  function show(id: string) {
    if (id === current?.contributionId) return;
    setLoaded('');
    select(id);
  }
  const visible = current && current.contributionId === loaded;
  return (
    <section className="publicStory" aria-label="公开照片时间线">
      {selected && found < 0 && <p className="muted" role="status">原来那张照片已不可见。</p>}
      {current ? (
        <>
          <div className="storyPrint">
            <Frame key={current.contributionId} photo={current} loaded={visible}
              onLoad={(ok) => setLoaded(ok ? current.contributionId : '')} />
            {visible && <span className="storyStamp">
              {photos.length === 1 ? '影像记录' : index === 0 ? '最早的照片' : index === photos.length - 1 ? '最近的照片' : '那天的照片'}
              {index > 0 && ' · 与上一张' + elapsed(photos[index - 1], current)}
            </span>}
          </div>
          <div key={current.contributionId + '-caption'} className="storyCaption" aria-live="polite">
            <div><time dateTime={current.takenAt}>{dateText(current.takenAt)}</time>
              <span>{index + 1} / {photos.length}</span>
            </div>
            <small>{current.authorNickname} · {dateText(current.createdAt)} 公开</small>
            {current.caption && <p>{current.caption}</p>}
          </div>
          {photos.length > 1 && (
            <>
              <div className="storyTrack">
                <button className="circle" disabled={index === 0} aria-label="上一张" onClick={() => show(photos[index - 1].contributionId)}><ChevronLeft /></button>
                <input aria-label="按相遇日期翻看" type="range" min={0} max={photos.length - 1} value={index}
                  aria-valuetext={dateText(current.takenAt)} onChange={(e) => show(photos[e.target.valueAsNumber].contributionId)} />
                <button className="circle" disabled={index === photos.length - 1} aria-label="下一张" onClick={() => show(photos[index + 1].contributionId)}><ChevronRight /></button>
                <button className="textBtn" aria-pressed={compare} onClick={() => setCompare(!compare)}>
                  <Columns2 size={16} />{compare ? '收起对照' : '今昔对照'}
                </button>
              </div>
              <div className="storyDates">
                <time dateTime={earlier.takenAt}>{dateText(earlier.takenAt)}</time>
                <time dateTime={latest.takenAt}>{dateText(latest.takenAt)}</time>
              </div>
              {compare && <Comparison key={current.contributionId} earlier={earlier} later={later} />}
            </>
          )}
        </>
      ) : (
        <div className="emptyStory"><p>还没有公开照片。</p>
          <Link className="basic" href={'/capture?entity=' + encodeURIComponent(entity.entityId)}>留一页</Link>
        </div>
      )}
      {!preview && (
        <Subscription id={entity.entityId} revision={entity.updatedAt}
          displayed={visible && current.authorUserId !== viewerPersonal?.personalEntity.ownerUserId ? loaded : undefined}
          show={show} />
      )}
    </section>
  );
}

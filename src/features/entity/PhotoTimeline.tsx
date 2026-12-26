import { useCallback, useState } from 'react';
import Link from 'next/link';
import { Bell, BellRing, ChevronLeft, ChevronRight, Columns2, Hand, Maximize2 } from 'lucide-react';
import type { Contribution, EntityDetailResponse } from '@/contracts/types';
import { message, preview, server } from '@/client/api';
import { useResource } from '@/client/useResource';
import { dateText, Photo, Sheet } from '@/ui/common';
import Squeeze from './Squeeze';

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
        <button className="storyToy" aria-label="捏捏乐" onClick={() => setOpen('toy')}>
          <Hand size={21} />捏捏乐
        </button>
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
  const pair = index === 0 ? [current, photos[photos.length - 1]] : [photos[0], current];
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
          <Frame key={current.contributionId} photo={current} loaded={visible}
            onLoad={(ok) => setLoaded(ok ? current.contributionId : '')} />
          <div className="storyCaption" aria-live="polite">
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
              {compare && (
                <div className="storyPair" aria-label="两次相遇">
                  {pair.map((photo) => (
                    <figure key={photo.contributionId}>
                      <Photo src={photo.media.originalUrl} alt={dateText(photo.takenAt) + '的照片'} />
                      <figcaption>{dateText(photo.takenAt)}<small>{photo.authorNickname}</small></figcaption>
                    </figure>
                  ))}
                </div>
              )}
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

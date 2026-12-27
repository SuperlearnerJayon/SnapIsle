import { Author } from '@/features/harbor/Author';
import { TurningPhoto } from '@/ui/TurningPhoto';
import { useCallback, useRef, useState } from 'react';
import { Bell, BellRing, ChevronLeft, ChevronRight, Columns2, ChevronsLeftRight, Maximize2 } from 'lucide-react';
import type { Contribution, EntityDetailResponse, PrivatePhoto } from '@/contracts/types';
import { message, server } from '@/client/api';
import { useResource } from '@/client/useResource';
import { dateText, Photo, PhotoMat, Sheet } from '@/ui/common';
import Squeeze, { ToyButton } from './Squeeze';

export function Subscription({ id, displayed, show, revision }: {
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

function Frame({ photo, alt, loaded, onLoad, photos, index, turn }: {
  photos: AlbumPhoto[];
  photo: AlbumPhoto;
  alt: string;
  index: number;
  turn: (index: number) => void;
  loaded: boolean;
  onLoad: (ok: boolean) => void;
}) {
  const published = 'contributionId' in photo;
  const [open, setOpen] = useState<'zoom' | 'toy'>();
  const [broken, fail] = useState('');
  const start = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const close = () => setOpen(undefined);
  return (
    <div className="entityHero storyFrame">
      {broken === photo.media.mediaId ? (
        <button className="textBtn" onClick={() => fail('')}>
          照片暂不可见，点此重试
        </button>
      ) : (
        <button className="storyZoom" aria-label={published ? '查看完整公开照片' : '查看完整原片'} disabled={!loaded}
          onClick={event => { if (!swiped.current || !event.detail) setOpen('zoom'); }}
          onPointerDown={e => {
            swiped.current = false;
            if (e.isPrimary) {
              e.currentTarget.setPointerCapture(e.pointerId);
              start.current = { x: e.clientX, y: e.clientY };
            }
          }}
          onPointerCancel={() => { start.current = null; }}
          onPointerUp={e => {
            if (!e.isPrimary || !start.current) return;
            const dx = e.clientX - start.current.x, dy = e.clientY - start.current.y;
            start.current = null;
            if (Math.abs(dx) < Math.max(42, Math.abs(dy) * 1.5)) return;
            swiped.current = true;
            const next = index - Math.sign(dx);
            if (photos[next]) turn(next);
          }}>
          <PhotoMat thumb={photo.media.thumbUrl} />
          <TurningPhoto alt={alt} src={photo.media.originalUrl} index={index}
            sources={photos.map(p => p.media.originalUrl)}
            onLoad={ok => { onLoad(ok); if (!ok) fail(photo.media.mediaId); }} />
          <Maximize2 size={17} />
        </button>
      )}
      {loaded && (
        <ToyButton onClick={() => setOpen('toy')} />
      )}
      {open === 'zoom' && (
        <Sheet title={published ? '查看公开照片' : '查看原片'} close={close}><Photo className="expanded" src={photo.media.originalUrl} /></Sheet>
      )}
      {open === 'toy' && (
        <Sheet title="捏一捏" close={close}>
          {published ? <Squeeze contributionId={photo.contributionId} /> : <Squeeze memoryId={photo.memoryId} />}
          <div className="storyToyFooter">
            <small>按住照片拉一拉，松手看它弹回来。</small>
            <button className="basic" onClick={close}>返回照片</button>
          </div>
        </Sheet>
      )}
    </div>
  );
}

function elapsed(earlier: AlbumPhoto, later: AlbumPhoto) {
  const days = Math.floor((Date.parse(later.takenAt) - Date.parse(earlier.takenAt)) / 86_400_000);
  return days ? '相隔 ' + days.toLocaleString('zh-CN') + ' 天' : '相隔不到一天';
}

function Comparison({ earlier, later }: { earlier: AlbumPhoto; later: AlbumPhoto }) {
  const [split, setSplit] = useState(50);
  return (
    <div className="storyPair" role="group" aria-label="两次相遇">
      <div className="storySplit">
        <div style={{ clipPath: 'inset(0 ' + (100 - split) + '% 0 0)' }}>
          <PhotoMat thumb={earlier.media.thumbUrl} />
          <Photo src={earlier.media.originalUrl} alt={dateText(earlier.takenAt) + '的照片'} />
        </div>
        <div style={{ clipPath: 'inset(0 0 0 ' + split + '%)' }}>
          <PhotoMat thumb={later.media.thumbUrl} />
          <Photo src={later.media.originalUrl} alt={dateText(later.takenAt) + '的照片'} />
        </div>
        <span aria-hidden="true" style={{ left: split + '%' }}><ChevronsLeftRight /></span>
        <input type="range" min={0} max={100} value={split} aria-label="拖动对照两张照片"
          aria-valuetext={'左图 ' + split + '%，右图 ' + (100 - split) + '%'}
          onChange={(event) => setSplit(event.target.valueAsNumber)} />
      </div>
      <div className="storyCredits">
        {[earlier, later].map((photo) => (
          <div key={photo.media.mediaId}>
            <time dateTime={photo.takenAt}>{dateText(photo.takenAt)}</time>
            {'contributionId' in photo && <small><Author user={photo} /></small>}
          </div>
        ))}
      </div>
      <small>{elapsed(earlier, later)}</small>
    </div>
  );
}

type AlbumPhoto = Contribution | PrivatePhoto;

/** 公开与私藏共用翻页、拖动和照片对照；仅公开照片带作者和访岛入口。 */
export function PhotoReel({ photos, index, turn, privateName, pastName }: {
  photos: AlbumPhoto[];
  index: number;
  turn: (index: number) => void;
  privateName?: string;
  pastName?: string;
}) {
  const [compare, setCompare] = useState(false);
  const [loaded, setLoaded] = useState('');
  const current = photos[index];
  const earlier = photos[0];
  const later = index === 0 ? photos[photos.length - 1] : current;
  const visible = current.media.mediaId === loaded;
  const published = 'contributionId' in current;
  const count = Math.min(photos.length, 6);
  const strip = count < 2 ? [] : Array.from({ length: count }, (_, pos) =>
    photos[Math.round(pos * (photos.length - 1) / (count - 1))]);
  return <>
    {compare && photos.length > 1 ? <Comparison key={current.media.mediaId} earlier={earlier} later={later} /> : <>
      <div className="storyPrint">
        <Frame photo={current} index={index} photos={photos} turn={turn} loaded={visible}
          alt={published ? current.authorNickname + ' 公开的照片' : privateName ?? '我的原片'}
          onLoad={ok => setLoaded(ok ? current.media.mediaId : '')} />
        {visible && <span className="storyStamp">
          {photos.length === 1 ? (published ? '影像记录' : '我的原片') : index === 0 ? '最早的照片' : index === photos.length - 1 ? '最近的照片' : '那天的照片'}
          {pastName && ' · 那时叫「' + pastName + '」'}
        </span>}
      </div>
      <div key={current.media.mediaId} className="storyCaption" aria-live="polite">
        <div><time dateTime={current.takenAt}>{dateText(current.takenAt)}</time>
          <span>{index + 1} / {photos.length}</span>
        </div>
        {published && <small><Author user={current} /></small>}
        {published && current.caption && <p>{current.caption}</p>}
      </div>
    </>}
    {photos.length > 1 && <div className="storyTrack">
      <button className="circle" disabled={index === 0} aria-label="上一张" onClick={() => turn(index - 1)}><ChevronLeft /></button>
      <div className="contactFilm">
        <div className="filmImages" aria-hidden="true">
          {strip.map(photo => <img key={photo.media.mediaId} src={photo.media.thumbUrl} alt="" />)}
        </div>
        <input aria-label="按相遇日期翻看" type="range" min={0} max={photos.length - 1} value={index}
          aria-valuetext={dateText(current.takenAt)} onChange={e => turn(e.target.valueAsNumber)} />
      </div>
      <button className="circle" disabled={index === photos.length - 1} aria-label="下一张" onClick={() => turn(index + 1)}><ChevronRight /></button>
      <button className="textBtn" aria-pressed={compare} onClick={() => setCompare(!compare)}>
        <Columns2 size={16} />{compare ? '收起对照' : '今昔对照'}
      </button>
    </div>}
  </>;
}

export function PhotoTimeline({ detail, selected, select }: {
  detail: EntityDetailResponse;
  selected: string | null;
  select: (id: string) => void;
}) {
  const photos = detail.contributions.filter(c => c.status === 'ACTIVE')
    .reverse().sort((a, b) => Date.parse(a.takenAt) - Date.parse(b.takenAt));
  const found = photos.findIndex(c => c.contributionId === selected);
  const index = found >= 0 ? found : photos.length - 1;
  const current = photos[index];
  const then = current && detail.crownHistory.find(c => c.crownedAt <= current.takenAt && (!c.supersededAt || current.takenAt < c.supersededAt));
  return <section className="publicStory" aria-label="公开照片时间线">
    {selected && found < 0 && <p className="muted" role="status">原来那张照片已不可见。</p>}
    {current ? <PhotoReel photos={photos} index={index} pastName={then?.name} turn={i => select(photos[i].contributionId)} />
      : <div className="emptyStory"><p>还没有公开照片。</p></div>}
  </section>;
}

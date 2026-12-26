import { useCallback, useState } from 'react';

import { Bell, BellRing, ChevronsLeftRight } from 'lucide-react';
import type { Contribution } from '@/contracts/types';
import { message, server } from '@/client/api';
import { useResource } from '@/client/useResource';
import { dateText, Photo } from '@/ui/common';

export function Subscription({
  id,
  displayed,
  show,
  revision,
}: {
  id: string;
  displayed?: string;
  show: (id: string) => void;
  revision: string;
}) {
  const { data, error, reload } = useResource(
    useCallback(async () => {
      const { items } = await server.subscriptions();
      return items.find((item) => item.entityId === id) ?? null;
    }, [id, revision]),
  );
  const [pending, wait] = useState(false);
  const [feedback, say] = useState('');
  async function update(op: 'toggle' | 'read') {
    if (pending || data === undefined) return;
    wait(true);
    say('');
    try {
      if (op === 'toggle') {
        await server.subscribe(id, !data);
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
    <div className="followMark">
      {error ? (
        <button className="textBtn" onClick={reload}>
          重试读取订阅
        </button>
      ) : (
        <button
          className="followBadge"
          aria-label={data ? '取消订阅' : '订阅后来'}
          title={data ? '取消订阅' : '订阅新照片和动态'}
          disabled={pending || data === undefined}
          aria-pressed={!!data}
          onClick={() => update('toggle')}
        >
          {data ? <BellRing size={12} /> : <Bell size={12} />}
          {data ? '已订阅' : '订阅'}
        </button>
      )}
      {data && data.unreadCount > 0 && (
        <div className="readProgress">
          <strong>{data.unreadCount} 张未读</strong>
          {latest && latest !== displayed && (
            <button className="textBtn" onClick={() => show(latest)}>
              看最新发布
            </button>
          )}
          {displayed && (
            <button className="textBtn" disabled={pending} onClick={() => update('read')}>
              确认已读至此
            </button>
          )}
        </div>
      )}
      {feedback && <small role="status">{feedback}</small>}
    </div>
  );
}

function elapsed(earlier: Contribution, later: Contribution) {
  const days = Math.floor((Date.parse(later.takenAt) - Date.parse(earlier.takenAt)) / 86_400_000);
  return days ? '相隔 ' + days.toLocaleString('zh-CN') + ' 天' : '相隔不到一天';
}

export function Comparison({ earlier, later }: { earlier: Contribution; later: Contribution }) {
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
        <span aria-hidden="true" style={{ left: split + '%' }}>
          <ChevronsLeftRight />
        </span>
        <input
          type="range"
          min={0}
          max={100}
          value={split}
          aria-label="拖动对照两张照片"
          aria-valuetext={'左图 ' + split + '%，右图 ' + (100 - split) + '%'}
          onChange={(event) => setSplit(event.target.valueAsNumber)}
        />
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

import { useState } from 'react';
import Link from 'next/link';
import { Aperture, Images } from 'lucide-react';
import { api } from '@/client/api';
import { useResource } from '@/client/useResource';
import { Photo } from '@/ui/common';
import { archiveUrl } from '../entity/route';
import { recentMatches } from './history';

async function savedPhotos() {
  const { items } = await (await api()).memories();
  return items.map(({ memory, personalEntity }) => ({
    id: memory.memoryId,
    title: personalEntity.privateName || personalEntity.publicCurrentName || '未命名',
    src: memory.media.thumbUrl,
    at: memory.takenAt,
    href: archiveUrl(personalEntity, memory.memoryId, 'capture'),
    similar: false,
  }));
}

const day = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric' });

export function CaptureHistory() {
  const photos = useResource(savedPhotos);
  const matches = useResource(recentMatches);
  const [selection, select] = useState<'photos' | 'matches'>();
  const tab = selection ?? (photos.data?.length || photos.error ? 'photos' : 'matches');
  const current = tab === 'photos' ? photos : matches;
  if (!photos.data?.length && !matches.data?.length && !photos.error && !matches.error) return null;
  return (
    <section className="captureHistory" aria-label="最近的相遇">
      <header>
        <button aria-pressed={tab === 'photos'} onClick={() => select('photos')}><Images size={17} />拍摄历史</button>
        <button aria-pressed={tab === 'matches'} onClick={() => select('matches')}><Aperture size={17} />识别历史</button>
      </header>
      {current.error ? <button className="textBtn" onClick={current.reload}>历史加载失败，点此重试</button>
        : current.data?.length === 0 ? <p>{tab === 'photos' ? '还没有保存过照片' : '这台设备还没有识别记录'}</p>
        : !current.data ? <p role="status">正在读取…</p> : <div className="contactStrip" key={tab}>
          {current.data.map(item => (
            <Link key={item.id} href={item.href} prefetch={false}>
              <Photo src={item.src} />
              <strong>{item.title}</strong>
              <time dateTime={item.at}>{item.similar && '相似 · '}{day.format(new Date(item.at))}</time>
            </Link>
          ))}
        </div>}
    </section>
  );
}

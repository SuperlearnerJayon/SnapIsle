'use client';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { LockKeyhole, Maximize2 } from 'lucide-react';
import type { UpdateCollectionRequest } from '@/contracts/types';
import { api, message } from '@/client/api';
import { useResource } from '@/client/useResource';
import { dateText, Photo, Loading } from '@/ui/common';
import { ModelControl, CollectionTools } from './PersonalTools';
import { StoryTop, PhotoLight } from './StoryTop';
import Squeeze, { ToyButton } from './Squeeze';
import { archiveUrl } from './route';
import './personal.css';
import './story.css';
import './album.css';

export function PrivateDetail({ id }: { id: string }) {
  const router = useRouter();
  const { data, error, reload } = useResource(useCallback(async () => (await api()).memory(id), [id]));
  const item = data?.personalEntity;
  const memory = data?.memory;
  const [zoom, setZoom] = useState(false), [toy, squeeze] = useState(false);
  const [busy, wait] = useState(false), [failure, warn] = useState('');
  useEffect(() => {
    if (item?.entityId) router.replace(archiveUrl(item, id));
  }, [item, router, id]);
  async function patch(body: UpdateCollectionRequest) {
    if (busy || !item) return false;
    wait(true);
    warn('');
    try {
      await (await api()).updateCollection(item.personalEntityId, body);
      reload();
      return true;
    } catch (e) {
      warn(message(e));
      return false;
    } finally { wait(false); }
  }
  return (
    <main className="page entityPage">
      <StoryTop from="archive" privatePhoto />
      <PhotoLight url={memory?.media.thumbUrl} />
      {memory && item && !item.entityId ? (
        <div className="privateCollection">
          <div>
          <div className="privateFrame">
            {toy ? (
              <Squeeze memoryId={id} />
            ) : (
              <button
                className={'cover ' + (zoom ? 'zoom' : '')}
                aria-label="查看完整原片"
                onClick={() => setZoom(!zoom)}
              >
                <Photo src={memory.media.originalUrl} alt={item.privateName} />
                <Maximize2 size={18} />
              </button>
            )}
            {!toy && <ToyButton onClick={() => squeeze(true)} />}
          </div>
          <ModelControl item={item} reload={reload} />
          </div>
          <div id="personal" className="cardText privateLetter">
            {toy && (
              <button className="toyToggle" onClick={() => squeeze(false)}>
                看原片
              </button>
            )}
            <div className="meta">
              <LockKeyhole size={13} /> 我的原片 <span>·</span> {dateText(memory.takenAt)}
            </div>
            {memory.note && <p>{memory.note}</p>}
            <CollectionTools item={item} patch={patch} busy={busy} />
            {failure && <p role="alert">{failure}</p>}
          </div>
        </div>
      ) : <Loading error={error} retry={reload} />}
    </main>
  );
}

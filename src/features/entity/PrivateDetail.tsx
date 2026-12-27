'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Pencil } from 'lucide-react';
import type { EditPrivatePhoto, MemoryDetail, Memory, PersonalEntity, PrivatePhoto, UpdateCollectionRequest } from '@/contracts/types';
import { api, message } from '@/client/api';
import { dateText, Loading, Sheet } from '@/ui/common';
import { PhotoNotes, PrivateNames } from '../capture/PrivateFields';
import { SubjectCut } from '../capture/SubjectCut';
import { ModelControl, CollectionTools } from './PersonalTools';
import { StoryTop, PhotoLight } from './StoryTop';
import { PhotoReel } from './PhotoTimeline';
import { archiveUrl } from './route';
import './personal.css';
import './story.css';
import './album.css';

export function PrivateDetail({ id, canTrace, canName, inline = false, update: sync, paging }: {
  id: string; canTrace: boolean; canName: boolean; inline?: boolean;
  update?: (item: PersonalEntity, changed?: Memory) => void;
  paging?: { index: number; count: number; go: (next: number) => void };
}) {
  const Root = inline ? 'section' : 'main';
  const [from, origin] = useState('archive');
  useEffect(() => { origin(new URLSearchParams(location.search).get('from') || 'archive'); }, []);
  const router = useRouter();
  const [data, display] = useState<MemoryDetail>();
  const [selected, select] = useState(id);
  const [busy, wait] = useState(false), [failure, warn] = useState('');
  const [editing, edit] = useState(false);
  // 模型刷新不能卸载正在编辑的弹窗，也不能用旧的读响应覆盖刚保存的修改。
  const revision = useRef(0);
  const reload = useCallback(async () => {
    const token = ++revision.current;
    try {
      const result = await (await api()).memory(id);
      if (token !== revision.current) return;
      if (result.personalEntity.entityId) return router.replace(archiveUrl(result.personalEntity, id));
      display(result);
      warn('');
    } catch (e) { if (token === revision.current) warn(message(e)); }
  }, [id, router]);
  useEffect(() => {
    void reload();
    return () => { ++revision.current; };
  }, [reload]);
  const item = data?.personalEntity;
  const photos = data?.privatePhotos ?? [];
  const index = photos.findIndex(photo => photo.memoryId === selected);
  const photo = photos[index];
  async function patch(body: UpdateCollectionRequest) {
    if (busy || !item) return false;
    wait(true);
    warn('');
    try {
      const result = await (await api()).updateCollection(item.personalEntityId, body);
      sync?.(result.personalEntity);
      await reload();
      return true;
    } catch (e) {
      warn(message(e));
      return false;
    } finally { wait(false); }
  }
  async function update(changes: EditPrivatePhoto) {
    const updated = await (await api()).editPrivatePhoto(selected, changes);
    ++revision.current;
    display(updated);
    sync?.(updated.personalEntity, updated.memory);
    warn('');
  }
  const cover = item?.primaryMemoryId === selected;
  const rendering = item?.modelStatus === 'PENDING' || item?.modelStatus === 'GENERATING';
  return <Root className="page entityPage sharedJournal privateJournal">
    {!inline && <StoryTop from={from} privatePhoto />}
    {!inline && <PhotoLight url={photo?.media.thumbUrl} />}
    {item && photo ? <div className="journalSpread">
      <section className="journalLeft publicStory" aria-label="私人照片时间线">
        <PhotoReel paging={paging} photos={photos} index={index} privateName={item.privateName} turn={i => select(photos[i].memoryId)} />
      </section>
      <section className="journalRight" id="personal">
        <CollectionTools item={item} patch={patch} busy={busy}
          suggest={canName ? choose => <PrivateNames src={photo.media.originalUrl} outline={photo.outline} choose={choose} /> : undefined} />
        <ModelControl update={sync} item={item} reload={reload} uncollect={() => {
          if (!busy && window.confirm('取消收藏？拍摄记录会保留。')) void patch({ collected: false });
        }} />
        <div className="privateNote" key={selected}>
          <div className="line">
            <time dateTime={photo.takenAt}>{dateText(photo.takenAt)} · 手记</time>
            <button className="textBtn" onClick={() => edit(true)}><Pencil size={15} />{photo.note ? '编辑手记' : '写手记'}</button>
          </div>
          {photo.note && <p>{photo.note}</p>}
          <SubjectCut src={photo.media.originalUrl} enabled={canTrace} disabled={cover && rendering}
            value={photo.outline} change={outline => update({ outline: outline ?? null })} />
          <small>{!cover ? '这张照片的轮廓用于缩略图和捏一捏。'
            : rendering ? '正在用这张封面做造型，完成后可以重新抠图。'
            : item.modelStatus === 'READY' ? '修改封面轮廓会保留现有的 3D 造型。' : '这张封面也会用作 3D 造型的参考。'}</small>
          {editing && <EditNotes photo={photo} update={update} close={() => edit(false)} />}
        </div>
        {failure && <p role="alert">{failure}</p>}
      </section>
    </div> : <Loading error={failure} retry={reload} />}
  </Root>;
}

function EditNotes({ photo, update, close }: {
  photo: PrivatePhoto; update: (input: EditPrivatePhoto) => Promise<void>; close: () => void;
}) {
  const [note, write] = useState(photo.note);
  const [takenAt, date] = useState(photo.takenAt);
  const [saving, wait] = useState(false), [error, warn] = useState('');
  async function save() {
    wait(true);
    try {
      await update({ note: note.trim(), takenAt });
      close();
    } catch (e) { warn(message(e)); wait(false); }
  }
  return <Sheet title="编辑手记" close={() => { if (!saving) close(); }}>
    <fieldset className="cardText photoNotes" disabled={saving}>
      <h2>这张照片</h2>
      <PhotoNotes note={note} write={write} takenAt={takenAt} date={date} />
      {error && <p role="alert">{error}</p>}
      <button className="primary" onClick={save}>{saving ? '保存中…' : '保存手记'}</button>
    </fieldset>
  </Sheet>;
}

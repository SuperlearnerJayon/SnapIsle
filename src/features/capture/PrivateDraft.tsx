import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BookHeart, LockKeyhole } from 'lucide-react';
import type { PersonalEntity, SubjectOutline } from '@/contracts/types';
import { api, message } from '@/client/api';
import { SubjectCut } from './SubjectCut';
import { PrivateNames, PhotoNotes } from './PrivateFields';
import type { Shot, SaveAction } from './Draft';

export function PrivateDraft({ shot, canTrace, canName, checkSubject, action, setAction, item }: {
  shot: Shot; canTrace: boolean; canName: boolean; checkSubject: boolean; action: SaveAction | null; item?: PersonalEntity;
  setAction: (next: SaveAction | null) => void;
}) {
  const router = useRouter();
  const [title, rename] = useState('');
  const [note, write] = useState('');
  const [takenAt, date] = useState(shot.takenAt);
  const [error, warn] = useState('');
  const [outline, trace] = useState<SubjectOutline>();
  const locked = useRef(false);
  async function keep(intent: 'RECORD' | 'BRING_HOME') {
    if (locked.current) return;
    locked.current = true;
    setAction(intent);
    warn('');
    try {
      const { memory } = await (await api()).save({ intent, entityId: null, originalImageDataUrl: shot.src,
        privateName: item ? undefined : title.trim() || undefined, privateTarget: item?.personalEntityId,
        note: note.trim(), takenAt, idempotencyKey: shot.id, outline });
      router.replace('/memory/' + encodeURIComponent(memory.memoryId));
    } catch (e) {
      locked.current = false;
      setAction(null);
      warn(message(e));
    }
  }
  return <fieldset className="shotDraft pocketDraft" disabled={!!action}>
    <figure>
      <img src={shot.src} alt="私藏原片预览" />
      <figcaption><SubjectCut src={shot.src} value={outline} change={trace} enabled={canTrace} /></figcaption>
    </figure>
    <div className="shotDetails">
      <div className="shotNotes">
        {item ? <h2>{item.privateName}</h2> : <div>
          <label>爱称<input aria-label="我的爱称" placeholder="你平时怎么叫它？" maxLength={32} value={title} onChange={e => rename(e.target.value)} /></label>
          {canName && <PrivateNames src={shot.src} outline={outline} choose={rename} />}
        </div>}
        <PhotoNotes note={note} write={write} takenAt={takenAt} date={date} />
      </div>
      <small><LockKeyhole size={15} /><span>照片会存入拍摄记录。仅自己可见，不记录地点，也不能转为公开档案。
        {checkSubject && '保存时 AI 会看一张缩略图，确认主角是实物。'}</span></small>
      {error && <p role="alert">{error}</p>}
      {item ? <button className="primary" onClick={() => keep('RECORD')}>
        <BookHeart size={19} />{action ? '正在保存…' : '追加到这件私藏'}
      </button> : <><button className="primary" onClick={() => keep('BRING_HOME')}>
        <BookHeart size={19} />{action === 'BRING_HOME' ? '正在收藏…' : '保存并加入收藏'}
      </button>
      <button className="textBtn" onClick={() => keep('RECORD')}>{action === 'RECORD' ? '正在保存…' : '只存入拍摄记录'}</button>
      </>}
    </div>
  </fieldset>;
}

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BookHeart, LockKeyhole } from 'lucide-react';
import type { SubjectOutline } from '@/contracts/types';
import { api, message } from '@/client/api';
import { SubjectCut } from './SubjectCut';
import type { Shot, SaveAction } from './Draft';

export function PrivateDraft({ shot, enabled, checkSubject, action, setAction }: {
  shot: Shot; enabled: boolean; checkSubject: boolean; action: SaveAction | null;
  setAction: (next: SaveAction | null) => void;
}) {
  const router = useRouter();
  const [title, rename] = useState('');
  const [note, write] = useState('');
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
        privateName: title.trim() || undefined, note: note.trim(), takenAt: shot.takenAt, idempotencyKey: shot.id, outline });
      router.replace('/memory/' + encodeURIComponent(memory.memoryId));
    } catch (e) {
      locked.current = false;
      setAction(null);
      warn(message(e));
    }
  }
  return <fieldset className="shotDraft pocketDraft" disabled={!!action}>
    <figure><img src={shot.src} alt="私藏原片预览" /></figure>
    <SubjectCut src={shot.src} value={outline} change={trace} enabled={enabled} />
    <div className="shotNotes">
      <input aria-label="我的爱称" placeholder="你平时怎么叫它？" maxLength={32} value={title} onChange={e => rename(e.target.value)} />
      <textarea aria-label="记忆" placeholder="它陪你去过哪里？" maxLength={500} rows={2} value={note} onChange={e => write(e.target.value)} />
    </div>
    <small><LockKeyhole size={14} /> 仅自己可见，不记录地点，以后也不能转为公开档案。
      {checkSubject && '保存时 AI 会看一张缩略图，确认主角是实物。'}</small>
    {error && <p role="alert">{error}</p>}
    <button className="primary" onClick={() => keep('BRING_HOME')}><BookHeart size={19} />{action ? '正在收好…' : '收进我的私藏'}</button>
    <button className="textBtn" onClick={() => keep('RECORD')}>只记下这一次</button>
  </fieldset>;
}

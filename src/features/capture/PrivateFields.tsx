import { useEffect, useRef, useState } from 'react';
import { CalendarDays, Sparkles } from 'lucide-react';
import { message, server } from '@/client/api';
import type { SubjectOutline } from '@/contracts/types';
import { localDay, photoPreview } from './image';
import './private-fields.css';

export function PhotoNotes({ takenAt, date, note, write }: {
  takenAt: string; date: (value: string) => void; note: string; write: (value: string) => void;
}) {
  return <>
    <label>手记<textarea aria-label="记忆" placeholder="它陪你去过哪里？" maxLength={500} rows={2}
      value={note} onChange={e => write(e.target.value)} /></label>
    <label className="privateDate"><CalendarDays size={16} />拍摄日期
      <input type="date" aria-label="拍摄日期" value={localDay(takenAt)} max={localDay(new Date().toISOString())}
        onChange={e => {
          if (e.target.value && e.target.validity.valid) date(new Date(e.target.value + 'T12:00:00').toISOString());
        }} />
    </label>
  </>;
}

export function PrivateNames({ src, outline, choose }: {
  src: string; outline?: SubjectOutline; choose: (value: string) => void;
}) {
  const [names, display] = useState<string[]>([]);
  const [busy, wait] = useState(false);
  const [error, warn] = useState('');
  const job = useRef<AbortController | null>(null);
  useEffect(() => {
    display([]); warn(''); wait(false);
    return () => job.current?.abort();
  }, [src, outline]);
  async function ask() {
    const controller = new AbortController();
    job.current = controller;
    wait(true); warn('');
    try {
      const preview = await photoPreview(src, outline);
      if (controller.signal.aborted) return;
      const result = await server.privateNames(preview, controller.signal);
      if (!controller.signal.aborted) display(result.suggestions);
    } catch (e) {
      if (!controller.signal.aborted) warn(message(e) + ' 也可以自己起名。');
    } finally { if (!controller.signal.aborted) wait(false); }
  }
  return <div className="privateNames">
    <button className="textBtn" type="button" onClick={ask} disabled={busy}><Sparkles size={15} />
      {busy ? '正在想爱称…' : names.length ? '再想一组' : 'AI 想爱称'}</button>
    {names.length === 0 && <small>只发送{outline ? '抠好的主角' : '照片'}缩略图</small>}
    {names.map(name => <button key={name} type="button" onClick={() => choose(name)}>{name}</button>)}
    {error && <p role="alert">{error}</p>}
  </div>;
}

import { useEffect, useRef, useState } from 'react';
import { Scissors, Sparkles, Undo2 } from 'lucide-react';
import { message, server } from '@/client/api';
import type { SubjectOutline } from '@/contracts/types';
import { Sheet } from '@/ui/common';
import { outlineBounds, cropImage, photoPreview, type Crop } from './image';
import './cut.css';

type Props = {
  src: string;
  enabled: boolean;
  disabled?: boolean;
  value?: SubjectOutline;
  change: (value?: SubjectOutline) => void | Promise<void>;
};

function Preview({ src, points }: { src: string; points: SubjectOutline }) {
  const [photo, set] = useState('');
  useEffect(() => {
    let current = true;
    void photoPreview(src, points).then(url => { if (current) set(url); }, () => { if (current) set(''); });
    return () => { current = false; };
  }, [src, points]);
  return photo ? <img className="cutResult" alt="已选主体" src={photo} /> : null;
}

export function SubjectCut(props: Props) {
  const [open, show] = useState(false);
  const [saving, wait] = useState(false);
  const [error, warn] = useState('');
  async function apply(value?: SubjectOutline) {
    if (saving) return;
    wait(true); warn('');
    try {
      await props.change(value);
      show(false);
    } catch (e) { warn(message(e)); }
    finally { wait(false); }
  }
  const label = props.enabled ? 'AI 抠图' : '手动抠图';
  return <div className="cutTool">
    {props.value && <Preview src={props.src} points={props.value} />}
    <button type="button" className="textBtn" disabled={props.disabled || saving} onClick={() => { warn(''); show(true); }}>
      {props.enabled ? <Sparkles size={17} /> : <Scissors size={17} />}{props.value ? '重新抠图' : label}
    </button>
    {props.value && <button type="button" disabled={props.disabled || saving} className="textBtn" onClick={() => apply()}>恢复原图</button>}
    {open ? <Sheet title="抠出主角" close={() => { if (!saving) { warn(''); show(false); } }}>
      <Editor src={props.src} enabled={props.enabled} saving={saving} apply={apply} failure={error} />
    </Sheet> : error && <p role="alert">{error}</p>}
  </div>;
}

function Editor({ src, enabled, saving, apply, failure }: Pick<Props, 'src' | 'enabled'> & {
  saving: boolean; apply: (value: SubjectOutline) => void; failure: string;
}) {
  const image = useRef<HTMLImageElement>(null);
  const job = useRef<AbortController | null>(null);
  useEffect(() => () => job.current?.abort(), []);
  const [crop, setCrop] = useState<Crop>({ x: .5, y: .5, scale: 1 });
  const [size, resize] = useState({ w: 1, h: 1 });
  const area = outlineBounds(size.w, size.h, crop);
  const [selection, zoom] = useState('');
  const [points, mark] = useState<SubjectOutline>([]);
  const [busy, wait] = useState(false);
  const [error, warn] = useState('');
  const locked = busy || saving;
  async function select(auto: boolean) {
    if (locked) return;
    warn('');
    const request = new AbortController();
    job.current = request;
    try {
      const selected = selection || cropImage(image.current!, area);
      zoom(selected);
      if (!auto) return;
      wait(true);
      const { outline } = await server.trace(selected, request.signal);
      if (!request.signal.aborted) mark(outline);
    } catch (e) {
      if (!request.signal.aborted) warn(message(e));
    } finally { if (!request.signal.aborted) wait(false); }
  }
  function accept() {
    const outline: SubjectOutline = points.map(([x, y]) => [
      Math.min(1000, (area.x * 1000 + x * area.width) / size.w),
      Math.min(1000, (area.y * 1000 + y * area.height) / size.h),
    ]);
    apply(outline);
  }
  return <section className="cardText cutEditor">
    <h2>{!selection ? '点一下照片里的主角' : busy ? '正在抠图…' : error ? '这次没抠出主角'
      : points.length >= 3 ? '看看抠出来的主角' : '沿着边缘点一圈'}</h2>
    {!selection ? <>
      <small>把主角完整放进框里，缩小选区可避开无关的人和物。</small>
      <div className="cropArea">
        <button className="crop" aria-label="点选主角" onClick={e => {
          const rect = e.currentTarget.getBoundingClientRect();
          setCrop({ ...crop, x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height });
        }}>
          <img ref={image} src={src} alt="原片" onLoad={e => resize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} />
          <span style={{ left: `${area.x / size.w * 100}%`, top: `${area.y / size.h * 100}%`,
            width: `${area.width / size.w * 100}%`, height: `${area.height / size.h * 100}%` }} />
        </button>
      </div>
      <label className="slider">选区大小<input type="range" min="0.06" max="1" step="0.01" value={crop.scale}
        onChange={e => setCrop({ ...crop, scale: e.target.valueAsNumber })} /></label>
      {enabled && <><small>{crop.scale === 1 ? '当前选中整张照片，AI 描边会发送压缩图。' : 'AI 描边只发送框内裁片。'}</small>
        <button className="primary" disabled={size.w <= 1} onClick={() => select(true)}><Sparkles size={16} />AI 描边</button></>}
      <button className={enabled ? 'textBtn' : 'primary'} disabled={size.w <= 1} onClick={() => select(false)}>手动描边</button>
    </> : <>
      <small>{busy ? '只处理选区内的实拍画面。' : error ? '选区已保留。可以直接沿着主角的边缘点一圈。'
        : '拖动白点微调，点空白处加点。只改缩略图，保留原片。'}</small>
      <OutlineCanvas src={selection} ratio={area.width / area.height} points={points} mark={next => { warn(''); mark(next); }} disabled={locked} />
      {error && <p role="alert">{error}</p>}
      <div className="line">
        <button className="textBtn" disabled={locked} onClick={() => { zoom(''); mark([]); warn(''); }}>重选区域</button>
        {error ? <button className="textBtn" onClick={() => warn('')}>手动描边</button> : <>
          <button className="textBtn" disabled={locked || !points.length} onClick={() => mark(points.slice(0, -1))}><Undo2 size={15} />退一点</button>
          <button className="textBtn" disabled={locked || !points.length} onClick={() => mark([])}>清空</button>
        </>}
      </div>
      {error ? <button className="primary" onClick={() => select(true)}>重试 AI 描边</button>
        : !busy && <button className="primary" disabled={saving || points.length < 3} onClick={accept}>
          {saving ? '保存中…' : '用这个轮廓'}</button>}
    </>}
    {(failure || (!selection && error)) && <p role="alert">{failure || error}</p>}
  </section>;
}

function OutlineCanvas({ src, ratio, points, mark, disabled }: {
  src: string; ratio: number; points: SubjectOutline; mark: (next: SubjectOutline) => void; disabled: boolean;
}) {
  const drag = useRef<{ index: number; id: number } | null>(null);
  const locate = (e: React.PointerEvent<HTMLButtonElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    const scaled = (v: number) => Math.min(1000, Math.max(0, Math.round(v * 1000)));
    return [scaled((e.clientX - r.left) / r.width), scaled((e.clientY - r.top) / r.height)];
  };
  return <button className="cutCanvas" aria-label="勾画轮廓" disabled={disabled}
    style={{ aspectRatio: ratio, width: `min(100%, ${43 * ratio}dvh)` }} onPointerDown={e => {
    if (!e.isPrimary || e.button !== 0 || disabled) return;
    const point = locate(e);
    const distance = ([x,y]: [number,number]) => Math.hypot((point[0] - x) * ratio, point[1] - y);
    const nearest = points.reduce((best, p, i) => distance(p) < (best < 0 ? 38 : distance(points[best])) ? i : best, -1);
    if (nearest < 0 && points.length >= 96) return;
    drag.current = { index: nearest < 0 ? points.length : nearest, id: e.pointerId };
    e.currentTarget.setPointerCapture(e.pointerId);
    if (nearest < 0) mark([...points, point]);
  }} onPointerMove={e => {
    if (drag.current?.id !== e.pointerId || disabled) return;
    const next = points.slice();
    next[drag.current.index] = locate(e);
    mark(next);
  }} onLostPointerCapture={() => { drag.current = null; }}>
    <img src={src} alt="放大后的区域" />
    {points.length >= 3 && <img src={src} alt="主体预览" style={{ clipPath: 'polygon(' + points.map(([x,y]) => `${x / 10}% ${y / 10}%`).join(',') + ')' }} />}
    <svg viewBox={`0 0 ${1000 * ratio} 1000`} aria-hidden="true">
      <polygon points={points.map(([x, y]) => `${x * ratio},${y}`).join(' ')} fill="none" stroke="#ffda70" strokeWidth="5" />
      {points.map(([x,y], i) => <circle key={i} cx={x * ratio} cy={y} r="10" fill="#fff" stroke="#973e21" strokeWidth="3" />)}
    </svg>
  </button>;
}

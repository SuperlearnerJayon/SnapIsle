import { useEffect, useRef, useState } from 'react';
import { Scissors, Sparkles, Undo2 } from 'lucide-react';
import { message, server } from '@/client/api';
import type { SubjectOutline } from '@/contracts/types';
import { Sheet } from '@/ui/common';
import { bounds, cropForIdentification, type Crop } from './image';

type Props = {
  src: string;
  enabled: boolean;
  value?: SubjectOutline;
  change: (value?: SubjectOutline) => void;
};

function polygon(points: SubjectOutline) {
  return 'polygon(' + points.map(([x, y]) => `${x / 10}% ${y / 10}%`).join(',') + ')';
}

export function SubjectCut(props: Props) {
  const [open, show] = useState(false);
  return <div className="cutTool">
    {props.value && <img alt="已选主体" src={props.src} style={{ clipPath: polygon(props.value) }} />}
    <button className="textBtn" onClick={() => show(true)}><Scissors size={17} />{props.value ? '重选主角' : '抠出主角'}</button>
    {props.value && <button className="textBtn" onClick={() => props.change()}>恢复原图</button>}
    {open && <Editor {...props} close={() => show(false)} />}
  </div>;
}

function Editor({ src, enabled, change, close }: Props & { close: () => void }) {
  const image = useRef<HTMLImageElement>(null);
  const job = useRef<AbortController | null>(null);
  useEffect(() => () => job.current?.abort(), []);
  const [crop, setCrop] = useState<Crop>({ x: .5, y: .5, scale: .68 });
  const [size, resize] = useState({ w: 1, h: 1 });
  const area = bounds(size.w, size.h, crop);
  const [square, zoom] = useState('');
  const [points, mark] = useState<SubjectOutline>([]);
  const [busy, wait] = useState(false);
  const [error, warn] = useState('');
  async function trace() {
    const request = new AbortController();
    job.current = request;
    wait(true);
    warn('');
    try {
      const { outline } = await server.trace(square, request.signal);
      if (!request.signal.aborted) mark(outline);
    } catch (error) {
      if (!request.signal.aborted) warn(message(error) + ' 也可以自己沿边缘点一圈。');
    } finally { if (!request.signal.aborted) wait(false); }
  }
  function accept() {
    const outline: SubjectOutline = points.map(([x,y]) => [
      (area.x * 1000 + x * area.side) / size.w,
      (area.y * 1000 + y * area.side) / size.h,
    ]);
    change(outline);
    close();
  }
  return <Sheet title="抠出主角" close={close}>
    <section className="cardText cutEditor">
      <h2>{square ? '沿着边缘点一圈' : '轻点照片里的主角'}</h2>
      {!square ? <>
        <small>把小物件框在正中，尽量避开脸和背景。</small>
        <div className="shotPrint"><div className="cropArea">
          <button className="crop" aria-label="点选主角" onClick={e => {
            const rect = e.currentTarget.getBoundingClientRect();
            setCrop({ ...crop, x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height });
          }}>
            <img ref={image} src={src} alt="原片" onLoad={e => resize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} />
            <span className="shotFocus" style={{ left: `${area.x / size.w * 100}%`, top: `${area.y / size.h * 100}%`,
              width: `${area.side / size.w * 100}%`, height: `${area.side / size.h * 100}%` }} />
          </button>
        </div></div>
        <label className="slider">放大范围<input type="range" min="0.06" max="1" step="0.01" value={crop.scale}
          onChange={e => setCrop({ ...crop, scale: e.target.valueAsNumber })} /></label>
        <button className="primary" disabled={size.w <= 1} onClick={() => zoom(cropForIdentification(image.current!, crop))}>放大这一块</button>
      </> : <>
        <small>从任意一点开始，最后自动闭合。只改变缩略图和建模参考，原片保留。</small>
        <button className="cutCanvas" aria-label="勾画轮廓" disabled={busy || points.length >= 96} onClick={e => {
          const r = e.currentTarget.getBoundingClientRect();
          const scaled = (v: number) => Math.min(1000, Math.max(0, Math.round(v * 1000)));
          mark([...points, [scaled((e.clientX - r.left) / r.width), scaled((e.clientY - r.top) / r.height)]]);
        }}>
          <img src={square} alt="放大后的区域" />
          {points.length >= 3 && <img src={square} alt="主体预览" style={{ clipPath: polygon(points) }} />}
          <svg viewBox="0 0 1000 1000" aria-hidden="true">
            <polygon points={points.map(p => p.join(',')).join(' ')} fill="none" stroke="#ffda70" strokeWidth="5" />
            {points.map(([x,y], i) => <circle key={i} cx={x} cy={y} r="10" fill="#fff" stroke="#973e21" strokeWidth="3" />)}
          </svg>
        </button>
        <div className="line">
          <button className="textBtn" disabled={busy} onClick={() => { zoom(''); mark([]); warn(''); }}>重选区域</button>
          <button className="textBtn" disabled={busy || !points.length} onClick={() => mark(points.slice(0,-1))}><Undo2 size={15} />退一点</button>
          <button className="textBtn" disabled={busy || !points.length} onClick={() => mark([])}>清空</button>
        </div>
        {enabled && <><button className="basic" disabled={busy} onClick={trace}><Sparkles size={16} />{busy ? '正在描边…' : 'AI 描边'}</button>
          <small>点击 AI 描边只发送框内裁片，会替换当前轮廓。</small></>}
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={busy || points.length < 3} onClick={accept}>用这个轮廓</button>
      </>}
    </section>
  </Sheet>;
}

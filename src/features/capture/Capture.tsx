'use client';
import { ArrowLeft, Camera, ImagePlus, LockKeyhole, RotateCcw, Scan, X } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { message, newId, preview } from '@/client/api';
import { Nav, Photo } from '@/ui/common';
import { original } from './image';
import { Shore } from './Shore';
import { Draft, type Shot, type SaveAction } from './Draft';
import './capture.css';

export default function Capture({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const target = useSearchParams().get('entity');
  const native = useRef<HTMLInputElement>(null);
  const album = useRef<HTMLInputElement>(null);
  const [shot, setShot] = useState<Shot>();
  const [camera, setCamera] = useState(false);
  const [reading, setReading] = useState(false);
  const [action, setAction] = useState<SaveAction | null>(null);
  const saving = action !== null;
  const [error, setError] = useState('');
  const reset = useCallback(() => {
    setCamera(false);
    setShot(undefined);
    setError('');
  }, []);
  async function read(file?: File) {
    if (!file || reading || saving) return;
    reset();
    setReading(true);
    try {
      const src = await original(file);
      const when = Math.min(Date.now(), file.lastModified || Date.now());
      setShot({ src, id: newId(), takenAt: new Date(when).toISOString() });
    } catch (e) {
      setError(message(e));
    } finally {
      setReading(false);
    }
  }
  function back() {
    if (camera) reset();
    else if (window.history.length > 1) router.back();
    else router.replace(target ? '/e/' + encodeURIComponent(target) : '/');
  }
  return (
    <main className="page capture" onDragOver={(e) => e.preventDefault()} onDrop={(e) => {
      e.preventDefault();
      if (!shot) void read(e.dataTransfer.files[0]);
    }}>
      <header className="top">
        <button className="circle" aria-label="返回" disabled={saving} onClick={back}><ArrowLeft /></button>
        <strong>拍一拍</strong>
        {shot ? (
          <button className="topTag" disabled={saving} onClick={reset}><RotateCcw size={15} /> 重选</button>
        ) : <span className="topTag">{preview ? '本机样例' : '拍拍岛'}</span>}
      </header>
      <input hidden ref={native} type="file" accept="image/*" capture="environment" aria-label="相机拍摄"
        onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ''; }} />
      <input hidden ref={album} type="file" accept="image/*" aria-label="从相册选一张"
        onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ''; }} />
      {shot ? (
        <Draft key={shot.id} shot={shot} enabled={enabled} target={target} action={action} setAction={setAction} />
      ) : (
        <section className="start">
          {camera ? (
            <Viewfinder close={reset} take={(src) => {
              setCamera(false);
              setShot({ src, id: newId(), takenAt: new Date().toISOString() });
            }} />
          ) : (
            <>
              <div className="polaroids" aria-hidden="true">
                {['autumn', 'gate', 'cafe'].map((s) => <span key={s}><Photo src={'/demo/' + s + '.webp'} /></span>)}
                <Shore />
              </div>
              <h1>今天，想带谁回家？</h1>
              <p>一扇开着灯的窗，一棵等你路过的树。<br />把这一刻，留给以后的自己。</p>
              <button className="primary" disabled={reading} onClick={() => {
                setError('');
                if (typeof navigator.mediaDevices?.getUserMedia === 'function') setCamera(true);
                else native.current?.click();
              }}><Camera />拍一张</button>
            </>
          )}
          <button className="basic" disabled={reading} onClick={() => album.current?.click()}>
            <ImagePlus />从相册选择
          </button>
          {camera && <button className="textBtn" onClick={() => { reset(); native.current?.click(); }}>使用系统相机</button>}
          {reading && <p role="status">正在展开照片…</p>}
          {error && <p role="alert">{error}</p>}
          {!camera && <small className="dropTip">也可以把照片拖到这里</small>}
          <small><LockKeyhole size={14} />{preview ? '样例模式 · 仅保存在本浏览器' : '选图后先在本机预览，随时可以重选'}</small>
        </section>
      )}
      {!camera && !shot && <Nav active="capture" />}
    </main>
  );
}

function Viewfinder({ close, take }: { close: () => void; take: (src: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let disposed = false;
    let stream: MediaStream | undefined;
    const stop = () => {
      disposed = true;
      stream?.getTracks().forEach((track) => track.stop());
    };
    const leave = () => { if (document.hidden) { stop(); close(); } };
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    const el = video.current!;
    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 } },
        });
        if (disposed) return stop();
        el.srcObject = stream;
        await el.play();
      } catch {
        if (!disposed) {
          setError('没能打开相机。可以在浏览器里允许相机权限，或直接从相册选择。');
          stop();
        }
      }
    }
    void start();
    document.addEventListener('visibilitychange', leave);
    document.addEventListener('keydown', escape);
    return () => {
      stop();
      el.srcObject = null;
      document.removeEventListener('visibilitychange', leave);
      document.removeEventListener('keydown', escape);
    };
  }, [close]);
  function shutter() {
    const el = video.current!;
    const canvas = document.createElement('canvas');
    canvas.width = el.videoWidth;
    canvas.height = el.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx || !canvas.width || !canvas.height) return setError('没有拍到画面，请重试或从相册选择。');
    ctx.drawImage(el, 0, 0);
    take(canvas.toDataURL('image/jpeg', 0.94));
  }
  return (
    <>
      <div className="shotFinder" data-ready={ready}>
        <video ref={video} playsInline muted autoPlay onCanPlay={() => setReady(true)} />
        <div className="shotGrid" aria-hidden="true" />
        <Scan size={130} strokeWidth={0.5} aria-hidden="true" />
        <button className="circle" onClick={close} aria-label="关闭相机"><X /></button>
        <span role="status">{ready ? '靠近一点，让它留在画面中间' : error ? '相机暂不可用' : '等待相机权限…'}</span>
      </div>
      {error ? <p role="alert">{error}</p> : <button className="primary shotShutter" disabled={!ready} onClick={shutter}><Camera />按下快门</button>}
    </>
  );
}

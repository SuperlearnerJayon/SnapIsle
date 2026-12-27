'use client';
import { Aperture, ArrowLeft, Camera, ImagePlus, LockKeyhole, MapPinned, ArrowRight, Ellipsis, Scan, X } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, message, newId } from '@/client/api';
import { useResource } from '@/client/useResource';
import { Nav, Loading } from '@/ui/common';
import { original } from './image';
import { CaptureHistory } from './CaptureHistory';
import { Draft, type Shot, type SaveAction } from './Draft';
import type { GeoPoint, PersonalEntity } from '@/contracts/types';
import { SearchLocation } from './SearchLocation';
import { PrivateDraft } from './PrivateDraft';
import './capture.css';
import './pocket.css';

function Lens() {
  return <span className="optics" aria-hidden="true"><i /></span>;
}

type Settings = { enabled: boolean; canTrace: boolean; checkSubject: boolean };

export default function Capture(props: Settings) {
  const params = useSearchParams();
  const memory = params.get('private');
  if (memory !== null) return <ContinuePrivate key={memory} memory={memory} {...props} />;
  const target = params.get('entity');
  return <CameraPage key={target} target={target} {...props} />;
}

function ContinuePrivate({ memory, ...props }: Settings & { memory: string }) {
  const router = useRouter();
  const { data, error, reload } = useResource(useCallback(async () => {
    const entry = await (await api()).memory(memory);
    if (entry.personalEntity.entityId !== null) throw new Error('这不是一件私藏。');
    return entry.personalEntity;
  }, [memory]));
  if (data) return <CameraPage {...props} target={null} item={data} />;
  return <main className="page"><button className="textBtn" onClick={() => router.back()}>返回</button>
    <Loading error={error} retry={reload} /></main>;
}

function CameraPage({ enabled, canTrace, checkSubject, target, item }: Settings & { target: string | null; item?: PersonalEntity }) {
  const router = useRouter();
  const [mode, choose] = useState<'nearby' | 'private' | null>(item ? 'private' : target ? 'nearby' : null);
  const [point, locate] = useState<GeoPoint | null>(null);
  const ready = mode === 'private' || (mode === 'nearby' && !!point);
  const native = useRef<HTMLInputElement>(null);
  const album = useRef<HTMLInputElement>(null);
  const [shot, setShot] = useState<Shot>();
  const [camera, setCamera] = useState(false);
  const [options, showOptions] = useState(false);
  const [reading, setReading] = useState(false);
  const [action, setAction] = useState<SaveAction | null>(null);
  const saving = action !== null;
  const [error, setError] = useState('');
  const reset = useCallback(() => {
    setCamera(false);
    setShot(undefined);
    showOptions(false);
    setError('');
  }, []);
  async function read(file?: File) {
    if (!ready || !file || reading || saving) return;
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
  function openCamera() {
    reset();
    if (typeof navigator.mediaDevices?.getUserMedia === 'function') setCamera(true);
    else native.current?.click();
  }
  function back() {
    if (shot && options) showOptions(false);
    else if (camera || shot) reset();
    else if (mode && !target && !item) { choose(null); locate(null); setError(''); }
    else if (window.history.length > 1) router.back();
    else router.replace(target ? '/e/' + encodeURIComponent(target) : '/');
  }
  return (
    <main className="page capture" onDragOver={(e) => e.preventDefault()} onDrop={(e) => {
      e.preventDefault();
      if (!shot) void read(e.dataTransfer.files[0]);
    }}>
      <header className="top">
        <button className="circle" aria-label="返回" disabled={saving || reading} onClick={back}><ArrowLeft /></button>
        <strong>{item ? '再拍一张 · ' + item.privateName : mode === 'private' ? '只留给自己' : mode === 'nearby' ? '在附近遇见' : '拍一拍'}</strong>
        {shot && mode === 'nearby' ? (
          <button className="circle" aria-label="更多选项" aria-expanded={options} disabled={saving}
            onClick={() => showOptions(!options)}>{options ? <X /> : <Ellipsis />}</button>
        ) : null}
      </header>
      {ready && <><input hidden ref={native} type="file" accept="image/*" capture="environment" aria-label="相机拍摄"
        onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ''; }} />
      <input hidden ref={album} type="file" accept="image/*" aria-label="从相册选一张"
        onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ''; }} />
      </>}
      {shot && mode === 'private' ? (
        <PrivateDraft key={shot.id} item={item} shot={shot} canTrace={canTrace} canName={enabled} checkSubject={checkSubject} action={action} setAction={setAction} />
      ) : shot && point ? (
        <Draft key={shot.id} point={point} shot={shot} enabled={enabled} canTrace={canTrace} target={target} action={action} setAction={setAction}
          options={options} closeOptions={() => showOptions(false)} retake={openCamera} />
      ) : (
        <section className="start" data-camera={camera}>
          {!mode ? (
            <div className="crossroads">
              <Lens />
              <div className="choiceTickets">
                <button onClick={() => choose('nearby')}>
                  <MapPinned /><span><b>在附近遇见</b><small>带上地点，找找还有谁喜欢它</small></span><ArrowRight />
                </button>
                <button onClick={() => choose('private')}>
                  <LockKeyhole /><span><b>只留给自己</b><small>随身的宝贝，不定位，不公开</small></span><ArrowRight />
                </button>
              </div>
            </div>
          ) : !ready ? (
            <div className="whereFirst"><Lens />
              <SearchLocation targetId={target} point={point} change={locate} />
              <p>搜索拍摄地周围 5 公里。旧照片请在地图上选点。</p>
            </div>
          ) : camera ? (
            <Viewfinder close={reset} take={(src) => {
              setCamera(false);
              setShot({ src, id: newId(), takenAt: new Date().toISOString() });
            }} />
          ) : (
            <button className="openLens" disabled={reading} onClick={openCamera}>
              <Lens />
              <span className="takeShot"><Aperture size={32} />拍一张</span>
            </button>
          )}
          {ready && <><button className="basic" disabled={reading} onClick={() => album.current?.click()}>
            <ImagePlus />从相册选择
          </button>
          {camera && <button className="textBtn" onClick={() => { reset(); native.current?.click(); }}>使用系统相机</button>}
          {reading && <p role="status">正在展开照片…</p>}
          {error && <p role="alert">{error}</p>}
          <small><LockKeyhole size={14} />{mode === 'private' ? '仅自己可见，不记录地点。' : enabled ? '选图后会发送裁片比对，原片默认仅自己可见。' : '仅在本机比对附近的照片。'}</small>
          {point && !camera && <button className="textBtn" disabled={reading} onClick={() => locate(null)}>更换拍摄地点</button>}</>}
        </section>
      )}
      {!camera && !shot && <>
        {!mode && <CaptureHistory />}
        <Nav active="capture" />
      </>}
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
        <span role="status">{!ready && (error ? '相机暂不可用' : '等待相机权限…')}</span>
      </div>
      {error ? <p role="alert">{error}</p> : <button className="primary shotShutter" disabled={!ready} onClick={shutter}><Camera />按下快门</button>}
    </>
  );
}

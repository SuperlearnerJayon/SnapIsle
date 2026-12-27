'use client';
import { ArrowLeft, Camera, ImagePlus, LockKeyhole, MapPinned, Ellipsis, Scan, X } from 'lucide-react';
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

/** The front element doubles as the shutter. Only a deliberate press requests camera access. */
function Lens({ take, disabled }: { take?: () => void; disabled: boolean }) {
  return <button type="button" className="optics" aria-label={take ? '打开取景器' : undefined} aria-hidden={!take}
    disabled={!take || disabled} onClick={take}
    onPointerMove={event => {
      if (event.pointerType !== 'mouse' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const el = event.currentTarget, r = el.getBoundingClientRect();
      el.style.setProperty('--gx', ((event.clientX - r.left) / r.width - .5) * 14 + '%');
      el.style.setProperty('--gy', ((event.clientY - r.top) / r.height - .5) * 14 + '%');
    }}
    onPointerLeave={event => {
      event.currentTarget.style.removeProperty('--gx');
      event.currentTarget.style.removeProperty('--gy');
    }}>
    <svg className="engraving" viewBox="0 0 240 240" aria-hidden="true">
      <defs><path id="lens-edge" d="M 15,120 a105,105 0 1,1 210,0 a105,105 0 1,1 -210,0"/></defs>
      <text><textPath href="#lens-edge" startOffset="25%">SNAPISLE</textPath></text>
      <text><textPath href="#lens-edge" startOffset="75%">35 MM　·　1:1.8</textPath></text>
      <circle cx="15" cy="120" r="1.8"/><circle cx="225" cy="120" r="1.8"/>
    </svg>
    <span className="frontGlass" aria-hidden="true">
      <i className="innerLens"/>
      <svg className="coastReflection" viewBox="0 0 200 200">
        <path fill="#ffdb9c" opacity=".53" d="M0 116 20 108 32 109 49 103 70 108 93 107 115 111 145 105 154 106 183 99 200 104V119Q100 111 0 121Z"/>
        <path fill="#fff2d5" d="M48 103h16l-3 4H51ZM55 102V85l-7 17ZM57 89v13h7Z"/>
        <path stroke="#fff6d9" strokeLinecap="round" d="M28 121h25m3-2h9m3 8h24m-65 3h13m94-12h30m-38 7h19m-56 10h28m9-5h9M38 143h15"/>
      </svg>
      <i className="glassLight"/>
    </span>
  </button>;
}

type Mode = 'nearby' | 'private' | null;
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
    if (entry.personalEntity.entityId !== null) throw new Error('只能向私人档案添加照片。');
    return entry.personalEntity;
  }, [memory]));
  if (data) return <CameraPage {...props} target={null} item={data} />;
  return <main className="page"><button className="textBtn" onClick={() => router.back()}>返回</button>
    <Loading error={error} retry={reload} /></main>;
}

function CameraPage({ enabled, canTrace, checkSubject, target, item }: Settings & { target: string | null; item?: PersonalEntity }) {
  const router = useRouter();
  const [mode, choose] = useState<Mode>(item ? 'private' : target ? 'nearby' : null);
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
    if (!ready) return;
    if (typeof navigator.mediaDevices?.getUserMedia === 'function') setCamera(true);
    else native.current?.click();
  }
  function back() {
    if (shot && options) showOptions(false);
    else if (camera || shot) reset();
    else if (mode && !target && !item) { reset(); choose(null); locate(null); }
    else if (window.history.length > 1) router.back();
    else router.replace(item?.primaryMemoryId ? '/memory/' + encodeURIComponent(item.primaryMemoryId)
      : target ? '/e/' + encodeURIComponent(target) : '/');
  }
  return (
    <main className="page capture" onDragOver={(e) => e.preventDefault()} onDrop={(e) => {
      e.preventDefault();
      if (!shot) void read(e.dataTransfer.files[0]);
    }}>
      <header className="top">
        <button className="circle" aria-label="返回" disabled={saving || reading} onClick={back}><ArrowLeft /></button>
        <strong>{item ? '再拍一张 · ' + item.privateName : '拍一拍'}</strong>
        {shot && mode === 'nearby' && point ? (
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
          <Viewfinder camera={camera} mode={mode} choose={choose} reading={reading}
            point={point} locate={locate} target={target} enabled={enabled}
            close={reset} open={openCamera} album={() => album.current?.click()}
            system={() => { reset(); native.current?.click(); }}
            take={(src) => {
              setCamera(false);
              setShot({ src, id: newId(), takenAt: new Date().toISOString() });
            }}/>
          {reading && <p role="status">正在展开照片…</p>}
          {error && <p role="alert">{error}</p>}
        </section>
      )}
      {!camera && !shot && <>
        <div className="recentShots" inert={!!mode}><CaptureHistory /></div>
        <Nav active="capture" />
      </>}
    </main>
  );
}

function Viewfinder({ mode, choose, camera, reading, close, open, take, album, system, point, locate, target, enabled }: {
  point: GeoPoint | null; locate: (point: GeoPoint | null) => void; target: string | null; enabled: boolean;
  mode: Mode; choose: (mode: Mode) => void; camera: boolean; reading: boolean;
  close: () => void; open: () => void; take: (src: string) => void; album: () => void; system: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!camera) {
      setReady(false);
      setError('');
      return;
    }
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
  }, [camera, close]);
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
  const isPrivate = mode === 'private';
  const needsLocation = mode === 'nearby' && !point;
  const step = camera ? 'camera' : needsLocation ? 'locate' : mode ?? 'scope';
  return (
    <div className="crossroads firstShot" data-step={step}>
      <div className="lensSeat">
        <Lens take={mode && !needsLocation && !camera ? open : undefined} disabled={reading}/>
        <div className="shotFinder" data-ready={ready} inert={!camera}>
          <video ref={video} playsInline muted autoPlay onCanPlay={() => { if (camera) setReady(true); }} />
          <div className="shotGrid" aria-hidden="true" />
          <Scan size={130} strokeWidth={0.5} aria-hidden="true" />
          <button className="circle" onClick={close} aria-label="关闭相机"><X /></button>
          {camera && !ready && <span role="status">{error ? '相机暂不可用' : '等待相机权限…'}</span>}
        </div>
      </div>
      <div className="lensCopy" aria-live="polite">
        <h1 key={mode ?? 'scope'}>{!mode ? '把喜欢的带回岛上' : isPrivate ? '私人档案' : '公共档案'}</h1>
        {mode && !camera && <p key={step}>{isPrivate ? '只有自己能看，不记录地点' : needsLocation
          ? '在拍摄地周围 5 公里内寻找。旧照片可在地图上选点。'
          : enabled && !target ? '将发送裁剪后的图片进行比对，原片默认仅自己可见' : '原片仅自己可见，是否分享由你决定'}</p>}
      </div>
      {needsLocation ? <SearchLocation targetId={target} change={locate} /> :
      <div className="choiceTickets" key={step}>
        {!mode ? <>
          <button onClick={() => choose('nearby')} aria-label="在附近遇见" aria-description="公共档案">
            <MapPinned size={18}/>在附近遇见<span>公共档案</span>
          </button>
          <button onClick={() => choose('private')} aria-label="只留给自己" aria-description="私人档案">
            <LockKeyhole size={17}/>只留给自己<span>私人档案</span>
          </button>
        </> : <>
          {camera ? <button disabled={!ready || reading || !!error} className="shotShutter" onClick={shutter}>
            <Camera size={18}/>按下快门
          </button> : <button disabled={reading} onClick={open}><Camera size={19}/>拍一张</button>}
          <button disabled={reading} onClick={album}><ImagePlus size={18}/>从相册选择</button>
        </>}
      </div>}
      {!camera && point && <button className="changePoint" aria-label="更换拍摄地点"
        disabled={reading} onClick={() => locate(null)}>
        <MapPinned size={15} />{point.source === 'GPS' ? '当前位置' : point.zoneLabel || '地图选点'} · 更换拍摄地点
      </button>}
      {camera && <button className="textBtn" onClick={system}>使用系统相机</button>}
      {camera && error && <p role="alert">{error}</p>}
    </div>
  );
}

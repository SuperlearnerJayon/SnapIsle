'use client';
import {
  Camera,
  ImagePlus,
  ScanLine,
  LockKeyhole,
  LocateFixed,
  Check,
  MapPin,
  RotateCcw,
  LoaderCircle,
  ChevronRight,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useRef } from 'react';
import type { MapMarker, GeoPoint, IdentifyResult, IslandModelHint } from '@/contracts/types';
import { api, server, message, newId, preview } from '@/client/api';
import { Photo, Top, Sheet } from '@/ui/common';
import { compareLocal } from './local';
import { bounds, cropForIdentification, original, type Crop } from './image';

const kinds: Record<IslandModelHint, string> = {
  object: '相片',
  cat: '猫',
  dog: '狗',
  tree: '树',
  cafe: '小店',
  building: '建筑',
};
const initial = { x: 0.5, y: 0.5, scale: 0.88 };
export default function Capture({ enabled }: { enabled: boolean }) {
  const router = useRouter(),
    photo = useRef<HTMLImageElement>(null),
    camera = useRef<HTMLInputElement>(null),
    album = useRef<HTMLInputElement>(null);
  const [src, setSrc] = useState(''),
    [takenAt, date] = useState(''),
    [busy, work] = useState(''),
    [error, warn] = useState('');
  const [result, show] = useState<IdentifyResult>(),
    [selected, choose] = useState<string | null>(null);
  const [name, rename] = useState(''),
    [note, write] = useState(''),
    [kind, model] = useState<IslandModelHint>('object');
  const [loc, locate] = useState<GeoPoint | null>(null),
    [gps, wait] = useState(false),
    [crop, select] = useState<Crop>(initial);
  const [size, resize] = useState({ w: 1, h: 1 }),
    [creating, create] = useState(false),
    [title, label] = useState('');
  const [manual, list] = useState<MapMarker[]>(),
    [reject, deny] = useState(false),
    [ideas, give] = useState<string[]>([]),
    [custom, style] = useState(false);
  const [area, areaHint] = useState(''),
    [comparing, local] = useState(false);
  async function matchLocal() {
    if (busy || !photo.current) return;
    work('在本机比对');
    choose(null);
    warn('');
    show(undefined);
    deny(false);
    try {
      const rows = (await (await api()).map('PUBLIC')).markers;
      list(await compareLocal(photo.current, crop, rows));
      local(true);
    } catch (e) {
      warn(message(e));
    } finally {
      work('');
    }
  }
  const reason =
    result?.status === 'NO_MATCH' && result.canCreatePublicEntity
      ? 'NO_MATCH'
      : reject && (result?.status === 'AMBIGUOUS' || result?.status === 'MATCHED')
        ? 'REJECTED_CANDIDATES'
        : undefined;
  async function browse() {
    try {
      const all = (await (await api()).map('PUBLIC')).markers;
      const focus = new URLSearchParams(location.search).get('entity');
      local(false);
      list(all.sort((a, b) => Number(b.entityId === focus) - Number(a.entityId === focus)));
    } catch (e) {
      warn(message(e));
    }
  }
  const lock = useRef(false),
    key = useRef('');
  const { x, y, side } = bounds(size.w, size.h, crop);
  async function read(file?: File) {
    if (!file || busy) return;
    work('正在读取');
    warn('');
    try {
      const url = await original(file);
      setSrc(url);
      areaHint('');
      list(undefined);
      local(false);
      style(false);
      give([]);
      if (new URLSearchParams(location.search).has('entity')) await browse();
      key.current = newId();
      select(initial);
      show(undefined);
      deny(false);
      choose(null);
      model('object');
      rename('');
      write('');
      locate(null);
      label('');
      date(new Date(Math.min(Date.now(), file.lastModified || Date.now())).toISOString());
    } catch (e) {
      warn(message(e));
    } finally {
      work('');
    }
  }
  function getLocation() {
    if (!navigator.geolocation) {
      warn('当前浏览器无法定位，仍可不带位置私存。');
      return;
    }
    wait(true);
    warn('');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (result && !selected) changeCrop(crop);
        locate({ lat: coords.latitude, lng: coords.longitude, source: 'GPS', zoneLabel: '拍摄地点' });
        wait(false);
      },
      () => {
        warn('没有获取到位置，仍可不带位置私存。');
        wait(false);
      },
      { timeout: 7000 },
    );
  }
  async function identify() {
    if (busy || !photo.current) return;
    work('正在辨认');
    list(undefined);
    local(false);
    give([]);
    warn('');
    choose(null);
    show(undefined);
    deny(false);
    try {
      const res = await (
        await api()
      ).identify({
        areaHint: area.trim() || undefined,
        cropImageDataUrl: cropForIdentification(photo.current, crop),
        location: loc,
      });
      show(res);
      if (!custom) model(res.suggestedModelHint);
    } catch (e) {
      warn(message(e) + ' 你仍可以只带回我的岛。');
    } finally {
      work('');
    }
  }
  async function save(isPublic = false) {
    if (lock.current || !src || busy || result?.status === 'REJECTED_NON_PHYSICAL') return;
    lock.current = true;
    work('正在带回');
    warn('');
    try {
      const client = await api();
      const payload = {
        originalImageDataUrl: src,
        privateName: name.trim() || undefined,
        modelHint: selected && !custom ? undefined : kind,
        location: loc,
        takenAt,
        idempotencyKey: key.current + (isPublic ? '-public' : '-private'),
      };
      if (isPublic && !(loc && title.trim() && reason)) throw new Error('请先确认公开名称和拍摄地点。');
      const res = isPublic
        ? await client.create({
            ...payload,
            creationReason: reason!,
            location: loc!,
            initialPublicName: title.trim(),
            summary: result!.visualSummary || title.trim(),
          })
        : await client.save({ ...payload, entityId: selected, note: note.trim() });
      // A repeat visit keeps the existing island. A failed layout update never repeats the photo upload.
      const island = localStorage.getItem('snap:active');
      if (
        !preview &&
        island &&
        island !== 'home' &&
        (!('reusedPersonalEntity' in res) || !res.reusedPersonalEntity)
      ) {
        try {
          const w = await server.world(),
            id = res.personalEntity.personalEntityId;
          if (w.islands.some((t) => t.id === island) && !w.places.some((p) => p.id === id))
            await server.saveWorld({ ...w, places: [...w.places, { id, island }] });
        } catch {
          sessionStorage.setItem('snap:arrived-home', '1');
        }
      }
      router.replace(
        '/?' +
          new URLSearchParams({ open: res.personalEntity.personalEntityId, memory: res.memory.memoryId }),
      );
    } catch (e) {
      warn(message(e));
      lock.current = false;
      work('');
      create(false);
    }
  }
  function changeCrop(c: Crop) {
    select(c);
    if (comparing) list(undefined);
    give([]);
    choose(null);
    show(undefined);
    deny(false);
    warn('');
  }
  const blocked = result?.status === 'REJECTED_NON_PHYSICAL';
  return (
    <main className="page capture">
      <Top title="拍一下">
        {src ? (
          <button
            className="topTag"
            disabled={!!busy || gps}
            onClick={() => {
              setSrc('');
              warn('');
            }}
          >
            <RotateCcw size={15} /> 重选
          </button>
        ) : undefined}
      </Top>
      <input
        hidden
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        aria-label="相机拍摄"
        onChange={(e) => {
          read(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <input
        hidden
        ref={album}
        type="file"
        accept="image/*"
        aria-label="从相册选一张"
        onChange={(e) => {
          read(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      {!src ? (
        <section className="start">
          <div className="polaroids">
            {['autumn', 'gate', 'cafe'].map((s, i) => (
              <span key={s}>
                <Photo src={'/demo/' + s + '.webp'} alt={['银杏', '橘猫', '咖啡店'][i]} />
              </span>
            ))}
          </div>
          <h1>今天，想带谁回家？</h1>
          <p>路过的猫，常坐的长椅，或是每年都等它变黄的那棵树。</p>
          <button className="primary" disabled={!!busy} onClick={() => camera.current?.click()}>
            <Camera />
            拍一张
          </button>
          <button className="basic" disabled={!!busy} onClick={() => album.current?.click()}>
            <ImagePlus />
            从相册选择
          </button>
          <button
            className="textBtn"
            disabled={!!busy}
            onClick={async () => {
              try {
                const r = await fetch('/demo/gate.webp');
                if (!r.ok) throw new Error('样例照片暂不可用');
                await read(new File([await r.blob()], 'cat.webp', { type: 'image/webp' }));
              } catch (e) {
                warn(message(e));
              }
            }}
          >
            用橘猫样片试试
            <ChevronRight size={16} />
          </button>
          <small>
            <LockKeyhole size={13} />
            {preview ? '样例模式 · 照片只保存在本浏览器' : '默认仅自己可见，公开前会再征求你的同意'}
          </small>
          {busy && <p role="status">{busy}…</p>}
        </section>
      ) : (
        <>
          <fieldset disabled={!!busy}>
            <div className="cropArea">
              <button
                className="crop"
                aria-label="点选识别主体"
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  changeCrop({
                    ...crop,
                    x: (e.clientX - r.left) / r.width,
                    y: (e.clientY - r.top) / r.height,
                  });
                }}
              >
                <img
                  ref={photo}
                  src={src}
                  alt="原片预览"
                  onLoad={(e) =>
                    resize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })
                  }
                />
                {
                  <span
                    style={{
                      left: (x / size.w) * 100 + '%',
                      top: (y / size.h) * 100 + '%',
                      width: (side / size.w) * 100 + '%',
                      height: (side / size.h) * 100 + '%',
                    }}
                  />
                }
              </button>
            </div>
            {
              <label className="slider">
                轻点选主体
                <input
                  aria-label="识别范围"
                  type="range"
                  min={0.25}
                  max={1}
                  step={0.01}
                  value={crop.scale}
                  onChange={(e) => changeCrop({ ...crop, scale: +e.target.value })}
                />
                裁片大小
              </label>
            }
            {enabled && !preview && (
              <input
                className="areaHint"
                aria-label="片区提示"
                maxLength={120}
                placeholder="校名、街区或公园（可选，无需定位）"
                value={area}
                onChange={(e) => {
                  areaHint(e.target.value);
                  changeCrop(crop);
                }}
              />
            )}
            <div className="line">
              {preview || enabled ? (
                <button className="basic" onClick={identify} disabled={gps}>
                  <ScanLine size={18} />
                  {busy === '正在辨认' ? '正在辨认…' : preview ? '试识别样例' : '识别它'}
                </button>
              ) : (
                <button className="basic" onClick={matchLocal}>
                  <ScanLine size={16} />
                  {busy === '在本机比对' ? '比对中…' : '本机找相似'}
                </button>
              )}
              <button
                className="basic"
                onClick={() => {
                  if (loc) {
                    locate(null);
                    if (result && !selected) changeCrop(crop);
                  } else getLocation();
                }}
                disabled={gps}
              >
                {loc ? <MapPin size={18} /> : <LocateFixed size={18} />}
                {gps ? '定位中' : loc ? '移除位置' : '加上位置'}
              </button>
            </div>
            <small className="explain">
              {preview
                ? '样例识别固定返回两只相似的猫，不会上传照片。'
                : !enabled
                  ? '云端识别暂未配置。本机只比对前 32 张公开缩略图的画面相似度，照片不上传。'
                  : '只提交框内裁片及所填地点用于 AI 比对。结果由你确认，也可跳过私存。'}
            </small>
            {result && (
              <div className="results">
                <b>
                  {blocked
                    ? result.rejectionReason
                    : result.status === 'NO_MATCH'
                      ? '还没有找到它的公共档案'
                      : result.status === 'TIMEOUT'
                        ? '识别超时了，可以先私存。'
                        : '是你遇见的它吗？'}
                </b>
                {!blocked &&
                  result.candidates.map((c) => (
                    <button
                      key={c.entityId}
                      aria-pressed={selected === c.entityId}
                      onClick={() => {
                        deny(false);
                        choose(selected === c.entityId ? null : c.entityId);
                      }}
                    >
                      <Photo src={c.coverMedia.thumbUrl} />
                      <span>
                        <strong>
                          {c.zoneLabel}
                          {c.distanceMeters != null
                            ? ' · ' +
                              (c.distanceMeters >= 1000
                                ? (c.distanceMeters / 1000).toFixed(1) + ' km'
                                : Math.round(c.distanceMeters) + ' m')
                            : ''}
                        </strong>
                        <small>{c.reason}</small>
                      </span>
                      {selected === c.entityId && <Check size={18} />}
                    </button>
                  ))}
                {!!result.candidates.length && (
                  <button
                    aria-pressed={!selected && !reject}
                    onClick={() => {
                      deny(false);
                      choose(null);
                    }}
                  >
                    不确定，先不关联{!selected && !reject && <Check size={16} />}
                  </button>
                )}
                {(result.status === 'MATCHED' || result.status === 'AMBIGUOUS') && (
                  <button
                    aria-pressed={reject}
                    onClick={() => {
                      choose(null);
                      deny(true);
                    }}
                  >
                    都不是，想为它建档
                  </button>
                )}
              </div>
            )}
            {!blocked && (
              <>
                {!preview && (
                  <>
                    <button
                      className="basic"
                      onClick={() => (manual && !comparing ? (list(undefined), choose(null)) : browse())}
                    >
                      {manual && !comparing ? '收起公共档案' : '从公共档案手选'}
                    </button>
                    {manual && (
                      <div className="results picker">
                        {comparing ? (
                          <small>
                            {manual.length
                              ? '本机找到画面相似的照片，请确认是否为同一实体。'
                              : '没找到相似画面，可以从公共档案手选。'}
                          </small>
                        ) : (
                          !manual.length && <small>暂无可关联的公开照片</small>
                        )}
                        {manual.map((m) => (
                          <button
                            key={m.markerId}
                            aria-pressed={selected === m.entityId}
                            onClick={() => {
                              choose(selected === m.entityId ? null : m.entityId);
                              deny(false);
                            }}
                          >
                            <Photo src={m.photoMedia.thumbUrl} />
                            <span>
                              {m.title}
                              <small>{m.zoneLabel}</small>
                            </span>
                            {selected === m.entityId && <Check />}
                          </button>
                        ))}
                      </div>
                    )}
                    {!loc && (
                      <button
                        className="textBtn"
                        onClick={() => {
                          if (result && !selected) changeCrop(crop);
                          locate({
                            lat: 30.5371,
                            lng: 114.3652,
                            zoneLabel: '武汉大学中心草坪',
                            source: 'MANUAL_ZONE',
                          });
                        }}
                      >
                        手选示例片区 · 武汉大学中心草坪
                      </button>
                    )}
                    {loc && (
                      <small>
                        {loc.zoneLabel} · {loc.source === 'GPS' ? '当前定位' : '手选片区'}
                      </small>
                    )}
                    {result?.visualSummary && (
                      <>
                        <button
                          className="textBtn"
                          onClick={async () => {
                            try {
                              const r = await server.suggest({
                                kind: 'NAME',
                                visualSummary: result.visualSummary,
                              });
                              give(r.suggestions);
                              if (!r.suggestions.length) warn('没有收到建议，可以自己取个名字。');
                            } catch (e) {
                              warn(message(e));
                            }
                          }}
                        >
                          帮我想个名字
                        </button>
                        {ideas.map((i) => (
                          <button className="basic" key={i} onClick={() => rename(i)}>
                            {i}
                          </button>
                        ))}
                      </>
                    )}
                  </>
                )}
                <div className="line fields">
                  <input
                    maxLength={32}
                    placeholder="我的爱称（选填）"
                    aria-label="我的爱称"
                    value={name}
                    onChange={(e) => rename(e.target.value)}
                  />
                  <select
                    aria-label="岛上外观"
                    value={selected && !custom ? 'auto' : kind}
                    onChange={(e) => {
                      style(e.target.value !== 'auto');
                      if (e.target.value !== 'auto') model(e.target.value as IslandModelHint);
                    }}
                  >
                    {selected && <option value="auto">沿用档案外观</option>}
                    {Object.entries(kinds).map(([id, v]) => (
                      <option key={id} value={id}>
                        外观 · {v}
                      </option>
                    ))}
                  </select>
                </div>
                <textarea
                  value={note}
                  maxLength={500}
                  placeholder="为什么记住了它？（选填）"
                  aria-label="记忆"
                  onChange={(e) => write(e.target.value)}
                />
                <button className="primary" disabled={gps} onClick={() => save()}>
                  <LockKeyhole size={17} />
                  {selected ? '关联它，私存原片' : '带回我的岛'}
                </button>
                {reason && !selected && (
                  <button className="textBtn" disabled={!loc} onClick={() => create(true)}>
                    {loc ? '用这张照片新建公共档案' : '加上位置后可新建公共档案'}
                  </button>
                )}
              </>
            )}
          </fieldset>
        </>
      )}
      {src && busy && (
        <p className="meta" role="status">
          <LoaderCircle className="spin" />
          {busy}…
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {creating && (
        <Sheet title="公开建档" close={() => create(false)}>
          <div className="cardText">
            <h2>为它建一份公共档案？</h2>
            <p>公开描述 · {result?.visualSummary}</p>
            <p>位置 · {loc?.zoneLabel}</p>
            <p>
              这张照片、公开名称、描述与所选地点会对所有人可见。私人爱称不会公开。此操作不保存上面的私人备注。
            </p>
            <input
              placeholder="公开名称"
              maxLength={32}
              value={title}
              onChange={(e) => label(e.target.value)}
            />
            <button className="primary" disabled={!title.trim() || !!busy} onClick={() => save(true)}>
              确认公开这张照片
            </button>
          </div>
        </Sheet>
      )}
    </main>
  );
}

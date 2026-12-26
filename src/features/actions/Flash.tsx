'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Zap, Plus, MapPin } from 'lucide-react';
import type { FlashMeet, FlashCommand } from '@/contracts/flash';
import { server, preview, message, newId } from '@/client/api';
import { Sheet } from '@/ui/common';
export function useFlash(id?: string) {
  const [rows, set] = useState<FlashMeet[]>([]),
    [error, fail] = useState('');
  const serial = useRef(0);
  const refresh = useCallback(async () => {
    if (preview) return;
    const n = ++serial.current;
    try {
      const res = await server.flash(id);
      if (n === serial.current) {
        set(res);
        fail('');
      }
    } catch (e) {
      if (n === serial.current) fail(message(e));
    }
  }, [id]);
  useEffect(() => {
    set([]);
    refresh();
    const tick = () => {
      if (!document.hidden) refresh();
    };
    const h = setInterval(tick, 8000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      ++serial.current;
      clearInterval(h);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [refresh]);
  return { rows, error, refresh };
}
export const live = (m: FlashMeet) => m.state === 'READY' || m.state === 'OPEN';
export const progress = (m: FlashMeet) =>
  m.state === 'READY'
    ? '已成局'
    : m.state === 'EXPIRED'
      ? '已结束'
      : m.state === 'CANCELLED'
        ? '已取消'
        : '差 ' + (m.goal - m.count) + ' 人';
export function FlashPanel({ id, name, changed }: { id: string; name: string; changed?: () => void }) {
  const { rows, refresh, error } = useFlash(id);
  const [draft, edit] = useState(false),
    [busy, wait] = useState(false),
    [err, warn] = useState('');
  const [title, describe] = useState(''),
    [place, spot] = useState(''),
    [goal, need] = useState(3),
    [minutes, duration] = useState(30);
  const key = useRef(''),
    lock = useRef(false);
  async function act(cmd: FlashCommand) {
    if (lock.current) return;
    if (cmd.op === 'cancel' && !window.confirm('取消后，已经加入的人也会看到取消状态。确定取消？')) return;
    lock.current = true;
    wait(true);
    warn('');
    try {
      await server.act(cmd);
      edit(false);
      describe('');
      spot('');
      changed?.();
    } catch (e) {
      warn(message(e));
    } finally {
      await refresh();
      lock.current = false;
      wait(false);
    }
  }
  return (
    <section className="flashPanel">
      <header>
        <b>
          <Zap size={17} fill="currentColor" /> 此刻闪聚
        </b>
        {!draft && !rows.some((m) => m.mine && live(m)) && (
          <button
            onClick={() => {
              key.current = newId();
              warn('');
              edit(true);
            }}
          >
            <Plus size={14} />
            发起闪聚
          </button>
        )}
      </header>
      {draft ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void act({
              op: 'create',
              key: key.current,
              entityId: id,
              title: title.trim(),
              place: place.trim(),
              minutes,
              goal,
            });
          }}
        >
          <label>
            想一起做什么？
            <input
              required
              value={title}
              onChange={(e) => describe(e.target.value)}
              placeholder="一起拍一张日落合影"
              maxLength={48}
            />
          </label>
          <label>
            在哪儿碰面？
            <input
              required
              value={place}
              onChange={(e) => spot(e.target.value)}
              placeholder={name + '旁的公共区域'}
              maxLength={60}
            />
          </label>
          <div className="line">
            <label>
              成局人数（含我）
              <input
                type="number"
                min="2"
                max="30"
                required
                value={goal || ''}
                onChange={(e) => need(Number(e.target.value))}
              />
            </label>
            <label>
              开放时间
              <select value={minutes} onChange={(e) => duration(+e.target.value)}>
                {[15, 30, 60, 120].map((n) => (
                  <option key={n} value={n}>
                    {n} 分钟
                  </option>
                ))}
              </select>
            </label>
          </div>
          <small>免费 · 立即公开，满员就集合。请勿填写私人地址。</small>
          <div className="line">
            <button
              type="button"
              className="basic"
              onClick={() => {
                edit(false);
                warn('');
              }}
              disabled={busy}
            >
              返回
            </button>
            <button type="submit" className="primary" disabled={busy || !title.trim() || !place.trim()}>
              立即发起
            </button>
          </div>
        </form>
      ) : (
        <>
          {!rows.length && !error && <small>围绕{name}，约附近的人做一件小事。</small>}
          {rows.map((m) => (
            <article key={m.id} className={live(m) ? '' : 'ended'}>
              <strong>{m.title}</strong>
              <small>
                <MapPin size={13} />
                {m.place} ·{' '}
                {new Date(m.until).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })} 结束
              </small>
              <div className="meter">
                <i style={{ width: Math.min(100, (100 * m.count) / m.goal) + '%' }} />
              </div>
              <div className="line">
                <b aria-live="polite">
                  {m.count}/{m.goal} 人 · {progress(m)}
                </b>
                {live(m) && (
                  <button
                    className={m.joined ? 'basic' : 'primary'}
                    disabled={busy}
                    onClick={() => act({ op: m.mine ? 'cancel' : m.joined ? 'leave' : 'join', id: m.id })}
                  >
                    {m.mine ? '取消闪聚' : m.joined ? '退出闪聚' : '我也想'}
                  </button>
                )}
              </div>
              {m.joined && live(m) && (
                <small>
                  {m.mine ? '我发起的' : '已加入'} ·{' '}
                  {m.state === 'READY' ? '人齐了，现在去集合吧' : '人数达标后在此集合'}
                </small>
              )}
            </article>
          ))}
        </>
      )}
      {(err || error) && <p role="alert">{err || error}</p>}
    </section>
  );
}
export function FlashSheet({
  id,
  name,
  close,
  changed,
}: {
  id: string;
  name: string;
  close: () => void;
  changed: () => void;
}) {
  return (
    <Sheet title="此刻闪聚" close={close}>
      <div className="cardText">
        <h2>{name}</h2>
        <FlashPanel id={id} name={name} changed={changed} />
      </div>
    </Sheet>
  );
}

'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Zap, Plus, MapPin } from 'lucide-react';
import type { FlashMeet, FlashCommand } from '@/contracts/flash';
import { server, preview, message, newId } from '@/client/api';
import { Sheet } from '@/ui/common';
import './actions.css';

export function useFlash(id?: string) {
  const [rows, set] = useState<FlashMeet[]>([]);
  const [error, fail] = useState('');
  const [loaded, mark] = useState(false);
  const serial = useRef(0);
  const pending = useRef(false);
  const refresh = useCallback(async () => {
    if (preview) return;
    const n = ++serial.current;
    pending.current = true;
    try {
      const res = await server.flash(id);
      if (n === serial.current) {
        set(res);
        fail('');
      }
    } catch (e) {
      if (n === serial.current) fail(message(e));
    } finally {
      if (n === serial.current) {
        pending.current = false;
        mark(true);
      }
    }
  }, [id]);
  useEffect(() => {
    set([]);
    mark(false);
    void refresh();
    const tick = () => {
      if (!document.hidden && !pending.current) void refresh();
    };
    const h = setInterval(tick, 8000);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('focus', tick);
    return () => {
      ++serial.current;
      clearInterval(h);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('focus', tick);
    };
  }, [refresh]);
  useEffect(() => {
    const now = Date.now();
    const deadlines = rows.filter(m => live(m) && m.until > now).map(m => m.until);
    if (!deadlines.length) return;
    const timer = window.setTimeout(() => {
      if (!document.hidden) void refresh();
    }, Math.min(...deadlines) - now + 100);
    return () => clearTimeout(timer);
  }, [rows, refresh]);
  return { rows, error, refresh, loaded };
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
  const { rows, refresh, error, loaded } = useFlash(id);
  const [draft, edit] = useState(false),
    [busy, wait] = useState(false),
    [err, warn] = useState('');
  const [title, describe] = useState(''),
    [place, spot] = useState(''),
    [goal, need] = useState(3),
    [minutes, duration] = useState(30);
  const key = useRef(''),
    lock = useRef(false);
  const validGoal = Number.isInteger(goal) && goal >= 2 && goal <= 30;
  async function act(cmd: FlashCommand) {
    if (lock.current) return;
    if (cmd.op === 'create' && !validGoal) return warn('成局人数须为 2–30 的整数（含发起人）。');
    if (cmd.op === 'cancel' && !window.confirm('取消后，已经加入的人也会看到取消状态。确定取消？')) return;
    lock.current = true;
    wait(true);
    warn('');
    try {
      await server.act(cmd);
      edit(false);
      describe('');
      spot('');
    } catch (e) {
      warn(message(e));
    } finally {
      changed?.();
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
        {!draft && loaded && !error && !rows.some((m) => m.mine && live(m)) && (
          <button
            disabled={busy}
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
          <fieldset disabled={busy}>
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
                  step="1"
                  aria-invalid={!validGoal}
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
          </fieldset>
          {!validGoal && <small role="alert">成局人数须为 2–30 的整数（含发起人）。</small>}
          <small>免费 · 发起人计 1 人，达标后仍可加入。集合点会公开，请勿填写私人地址。</small>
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
            <button type="submit" className="primary" disabled={busy || !!error || !title.trim() || !place.trim() || !validGoal}>
              立即发起
            </button>
          </div>
        </form>
      ) : (
        <>
          {!loaded && <small>正在看有没有人发起邀约…</small>}
          {loaded && !rows.length && !error && <small>围绕「{name}」，免费约附近的人做一件小事。</small>}
          {rows.map((m) => (
            <article key={m.id} className={live(m) ? m.state === 'READY' ? 'meetReady' : '' : 'ended'}>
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
                    disabled={busy || !!error}
                    onClick={() => act({ op: m.mine ? 'cancel' : m.joined ? 'leave' : 'join', id: m.id })}
                  >
                    {m.mine ? '取消闪聚' : m.joined ? '退出闪聚' : '我也想'}
                  </button>
                )}
              </div>
              {!m.joined && live(m) && <small>免费 · 点「我也想」就加入，结束前可退出。</small>}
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
      {err && <p role="alert">{err}</p>}
      {error && <p role="alert">人数更新失败：{error}<button className="textBtn" onClick={refresh}>重新获取</button></p>}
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
      <div className="cardText meetSheet">
        <h2>{name}</h2>
        <FlashPanel id={id} name={name} changed={changed} />
      </div>
    </Sheet>
  );
}

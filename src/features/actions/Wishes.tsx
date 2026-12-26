'use client';
import { useCallback, useRef, useState, useEffect } from 'react';
import { Coins, Heart, RefreshCw, Camera, LockKeyhole } from 'lucide-react';
import Link from 'next/link';
import { session, server, message, newId } from '@/client/api';
import { useResource } from '@/client/useResource';
import { Loading, Photo, Sheet } from '@/ui/common';
import { original } from '../capture/image';
import type { ActionView } from '@/contracts/types';
import './actions.css';

type Dialog = { kind: 'new' } | { kind: 'reply'; id: string; recipient: string; title: string; reward: number };
export function Wishes({ entityId, name }: { entityId?: string; name?: string }) {
  const { data, error, reload } = useResource(
    useCallback(async () => {
      const { user } = await session(true);
      return { user, views: (await server.wishes(entityId)).items };
    }, [entityId]),
  );
  const [modal, open] = useState<Dialog>(),
    [busy, setBusy] = useState(false),
    [errorText, warn] = useState(''),
    [notice, say] = useState('');
  const [title, setTitle] = useState(''),
    [text, write] = useState(''),
    [amount, setAmount] = useState('0'),
    [image, setImage] = useState('');
  const [suggestions, suggest] = useState<string[]>([]),
    [view, show] = useState('');
  useEffect(() => {
    if (modal || view || busy) return;
    function refresh() {
      if (document.visibilityState === 'visible') reload();
    }
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [modal, view, busy, reload]);
  const locked = useRef(false);
  const attempt = useRef({ op: '', key: '' });
  function start(mode: Dialog) {
    open(mode);
    warn('');
    say('');
    write('');
    setImage('');
    setTitle('');
    setAmount('0');
    suggest([]);
    attempt.current = { op: '', key: '' };
  }
  async function run(op: string, task: (key: string) => Promise<ActionView>, done: string) {
    if (locked.current || busy) return;
    locked.current = true;
    if (attempt.current.op !== op) attempt.current = { op, key: newId() };
    setBusy(true);
    warn('');
    say('');
    try {
      await task(attempt.current.key);
      attempt.current = { op: '', key: '' };
      open(undefined);
      setImage('');
      write('');
      say(done);
      reload();
    } catch (e) {
      warn(message(e));
      reload();
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  function send() {
    if (modal?.kind === 'new' && entityId) {
      const body = {
        entityId,
        title: title.trim(),
        description: text.trim(),
        coinAmount: Number(amount),
        kind: 'WISH' as const,
      };
      return run(
        JSON.stringify(body),
        (idempotencyKey) => server.post({ ...body, idempotencyKey }),
        '心愿已发布',
      );
    }
    if (modal?.kind === 'reply') {
      return run(
        'reply:' + modal.id + text + image,
        (idempotencyKey) =>
          server.reply(modal.id, { idempotencyKey, text: text.trim(), imageDataUrl: image || undefined }),
        '回信送到了，仅双方可见',
      );
    }
  }
  async function getIdeas() {
    setBusy(true);
    warn('');
    try {
      const result = await server.suggest({
        kind: 'WISH',
        entityName: name,
        visualSummary: name || '实体',
      });
      suggest(result.suggestions);
      if (!result.suggestions.length) warn('暂时没有建议，可以直接手写。');
    } catch (e) {
      warn(message(e));
    } finally {
      setBusy(false);
    }
  }
  const creating = modal?.kind === 'new';
  const invalidAmount = !amount || !Number.isSafeInteger(+amount) || +amount < 0;
  const insufficient = !!data && +amount > data.user.coinsAvailable;
  return (
    <section className="entityCommunity wishes">
      <div className="actionsHeading">
        <h2>{entityId ? '替我看一眼' : '我的心愿与回信'}</h2>
        <button className="circle" disabled={busy} aria-label="刷新心愿" onClick={reload}>
          <RefreshCw size={16} />
        </button>
      </div>
      {!data ? (
        <Loading error={error} retry={reload} />
      ) : (
        <>
          <div className="wallet">
            <span className="coinPill">
              <Coins size={16} />
              可用 {data.user.coinsAvailable} · 冻结 {data.user.coinsFrozen}
            </span>
            {entityId && (
              <button className="textBtn" disabled={busy} onClick={() => start({ kind: 'new' })}>
                <Heart size={16} />
                许个心愿
              </button>
            )}
          </div>
          {notice && (
            <p className="muted" role="status">
              {notice}
            </p>
          )}
          {!modal && errorText && <p role="alert">{errorText}</p>}
          {!data.views.length && (
            <p className="muted">
              {entityId ? '等一张近照，或是问一句它最近还好吗？' : '你发起或回复的心愿会留在这里。'}
            </p>
          )}
          {data.views.map(({ action: a, replies }) => {
            const mine = a.creatorUserId === data.user.userId,
              active = a.status === 'OPEN' || a.status === 'IN_PROGRESS';
            const letters = replies.filter(r => mine || r.responderUserId === data.user.userId);
            const openLabel = mine
              ? letters.length ? '有了回信' : '等待回信'
              : letters.length ? '已回信' : '可回信';
            return (
              <article key={a.actionId} className="wish">
                <small>
                  {mine ? '我' : a.creatorNickname} · {a.coinAmount ? a.coinAmount + ' Coins' : '免费'} ·{' '}
                  {active
                    ? openLabel
                    : a.status === 'COMPLETED'
                      ? '已验收'
                      : '已取消'}
                </small>
                <strong>{a.title}</strong>
                <p>{a.description}</p>
                {letters.map((r) => (
                  <div className="letter" key={r.replyId}>
                    <small>
                      <LockKeyhole size={13} />{mine ? r.responderNickname : '我'} · 私密回信
                      {r.accepted && (mine ? ' · 已采纳' : ' · 已采纳，收到 ' + a.coinAmount + ' Coins')}
                    </small>
                    <p>{r.text}</p>
                    {r.media && (
                      <button onClick={() => show(r.media!.originalUrl)} aria-label="查看私密回图">
                        <Photo src={r.media.thumbUrl} />
                      </button>
                    )}
                    {mine && active && (
                      <button
                        disabled={busy}
                        className="basic"
                        onClick={() => {
                          if (confirm('确认采纳这封回信并结算 ' + a.coinAmount + ' Coins？'))
                            run(
                              'accept:' + r.replyId,
                              (key) =>
                                server.accept(a.actionId, { replyId: r.replyId, idempotencyKey: key }),
                              '已验收并结算',
                            );
                        }}
                      >
                        采纳并结算
                      </button>
                    )}
                  </div>
                ))}
                <div className="wallet">
                  {!entityId && (
                    <Link className="textBtn" href={'/e/' + encodeURIComponent(a.entityId)}>
                      打开档案
                    </Link>
                  )}
                  {active &&
                    (mine ? (
                      <button
                        disabled={busy}
                        className="textBtn"
                        onClick={() => {
                          if (confirm('取消心愿并退回冻结的 ' + a.coinAmount + ' Coins？'))
                            run(
                              'cancel:' + a.actionId,
                              (key) => server.cancel(a.actionId, { idempotencyKey: key }),
                              '心愿已取消，冻结已解除',
                            );
                        }}
                      >
                        取消心愿
                      </button>
                    ) : (
                      <button
                        className="basic"
                        disabled={busy}
                        onClick={() => start({
                          kind: 'reply', id: a.actionId, recipient: a.creatorNickname,
                          title: a.title, reward: a.coinAmount,
                        })}
                      >
                        给 TA 回信
                      </button>
                    ))}
                </div>
              </article>
            );
          })}
        </>
      )}
      {view && (
        <Sheet title="私密回图" close={() => show('')}>
          <Photo className="expanded" src={view} />
        </Sheet>
      )}
      {modal && (
        <Sheet
          title={creating ? '许个心愿' : '私密回信'}
          close={() => {
            if (!busy) {
              open(undefined);
              setImage('');
              write('');
              warn('');
            }
          }}
        >
          <div className="cardText">
            <h2>{creating ? '替我看一眼' : '给 TA 回信'}</h2>
            {modal.kind === 'reply' && (
              <p className="wishRecipient">寄给 {modal.recipient} ·「{modal.title}」· {modal.reward} Coins</p>
            )}
            <fieldset disabled={busy}>
              {creating ? (
                <>
                  <input
                    placeholder="心愿标题"
                    value={title}
                    maxLength={80}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                  <button className="textBtn" onClick={getIdeas}>
                    帮我想
                  </button>
                  {suggestions.map((s) => (
                    <button className="basic" key={s} onClick={() => setTitle(s)}>
                      {s}
                    </button>
                  ))}
                  <label className="formLabel">
                    悬赏 Coins，填 0 免费 · 可用 {data?.user.coinsAvailable ?? '…'}
                    <input
                      type="number"
                      inputMode="numeric"
                      aria-invalid={invalidAmount || insufficient}
                      value={amount}
                      min={0}
                      max={data?.user.coinsAvailable}
                      onChange={(e) => setAmount(e.target.value)}
                    />
                  </label>
                  {(invalidAmount || insufficient) && (
                    <small role="alert">{invalidAmount ? '请输入 0 或正整数。' : '可用 Coins 不足，请调低悬赏。'}</small>
                  )}
                </>
              ) : (
                <>
                  <label className="basic">
                    <Camera size={18} />
                    选一张照片
                    <input
                      type="file"
                      hidden
                      aria-label="上传回图"
                      accept="image/*"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        e.target.value = '';
                        warn('');
                        setBusy(true);
                        try {
                          setImage(await original(file));
                        } catch (e) {
                          warn(message(e));
                        } finally {
                          setBusy(false);
                        }
                      }}
                    />
                  </label>
                  {image && (
                    <button className="letter" onClick={() => setImage('')}>
                      <Photo src={image} />
                      移除照片
                    </button>
                  )}
                </>
              )}
              <textarea
                maxLength={500}
                placeholder={creating ? '希望路过的人帮你做什么？' : '想告诉 TA 什么？'}
                value={text}
                onChange={(e) => write(e.target.value)}
              />
              <small>
                {creating
                  ? '心愿标题和说明会公开。发布时冻结悬赏，取消退回，验收后全部给选中的回信人。'
                  : '文字和照片只给你和发起人看，不进入地图或公共档案。仅选中者获赏，验收前可能取消。'}
              </small>
              {errorText && <p role="alert">{errorText}</p>}
              {error && <button className="basic" onClick={reload}>重新获取余额与心愿</button>}
              <button
                className="primary"
                disabled={
                  busy ||
                  (creating
                    ? !title.trim() ||
                      !text.trim() ||
                      !data || invalidAmount || insufficient
                    : !image && !text.trim())
                }
                onClick={send}
              >
                {creating ? '发布心愿' : '发送回信'}
              </button>
            </fieldset>
          </div>
        </Sheet>
      )}
    </section>
  );
}

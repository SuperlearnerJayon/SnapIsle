'use client';
import { useCallback, useRef, useState, useEffect } from 'react';
import { Coins, ChevronLeft, ChevronRight, Camera, LockKeyhole, Feather, MailOpen } from 'lucide-react';
import './letters.css';
import { session, server, message, newId } from '@/client/api';
import { useResource } from '@/client/useResource';
import { Loading, Photo, Sheet } from '@/ui/common';
import { original } from '../capture/image';
import type { ActionView } from '@/contracts/types';
import './actions.css';

type Dialog = { kind: 'new' } | { kind: 'reply'; id: string; recipient: string; title: string; reward: number };
export function Wishes({ entityId, name, initialReply }: { entityId: string; initialReply?: string; name?: string }) {
  const [reading, read] = useState(initialReply !== undefined);
  const [selected, select] = useState<string>();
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
    if (modal || view || busy || !reading) return;
    function refresh() {
      if (document.visibilityState === 'visible') reload();
    }
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [modal, view, busy, reading, reload]);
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
      const result = await task(attempt.current.key);
      select(result.action.actionId);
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
  const views = data?.views ?? [];
  const index = Math.max(0, views.findIndex(v => selected ? v.action.actionId === selected
    : v.replies.some(r => r.replyId === initialReply)));
  const current = views[index];
  const a = current?.action;
  const mine = a?.creatorUserId === data?.user.userId;
  const active = a?.status === 'OPEN' || a?.status === 'IN_PROGRESS';
  const letters = current?.replies.filter(r => mine || r.responderUserId === data?.user.userId)
    .sort((a,b) => Number(b.replyId === initialReply) - Number(a.replyId === initialReply)) ?? [];
  const userId = data?.user.userId;
  useEffect(() => {
    if (!reading || !userId || !mine || modal || view || !current) return;
    for (const r of current.replies) {
      try { localStorage.setItem('snap:letter:' + userId + ':' + r.replyId, '1'); } catch {}
    }
  }, [reading, current, mine, userId, modal, view]);
  function turn(i: number) {
    select(views[i].action.actionId);
    say('');
    warn('');
  }
  return (
    <section className="islePost">
      <button className="mailSlot" onClick={() => { read(true); reload(); }}>
        <MailOpen strokeWidth={1.4}/>
        <span>心愿委托<small>{a?.title || '给下一位路过的人，留个心愿'}</small></span>
        <ChevronRight size={17}/>
      </button>
      {reading && !modal && !view && <Sheet title="心愿与回信" close={() => { if (!busy) read(false); }}>
        <div className="cardText postPaper">
          <header><MailOpen size={18}/>心愿与回信</header>
          {!data ? <Loading error={error} retry={reload}/> : !a ?
            <p>想知道「{name}」最近的样子吗？给下一位路过的人留句话吧。</p> :
            <article key={a.actionId} className="wish islandMail">
              <div className="postStamp" aria-hidden><img src="/favicon.svg" alt=""/></div>
              <div className="byline">{a.creatorNickname} 的心愿</div>
              <small><Coins size={14}/>{a.coinAmount ? a.coinAmount + ' Coins' : '无偿'}{!active && (a.status === 'COMPLETED' ? ' · 已完成' : ' · 已取消')}</small>
              <h2>{a.title}</h2>
              {a.description !== a.title && <p>{a.description}</p>}
              {letters.map(r => <section className="letter returnMail" key={r.replyId}>
                <div className="byline"><Feather size={16}/>{r.responderNickname} 的回信</div>
                {r.text && <p>{r.text}</p>}
                {r.media && <button className="returnPrint" onClick={() => show(r.media!.originalUrl)} aria-label="查看私密回图">
                  <Photo src={r.media.thumbUrl}/>
                </button>}
                <small><LockKeyhole size={12}/>仅彼此可见{r.accepted && ' · 已采纳'}</small>
                {mine && active && <button className="postAction" disabled={busy} onClick={() => {
                  if (confirm(a.coinAmount ? '确认采纳并向回信人支付 ' + a.coinAmount + ' Coins？' : '确认采纳这封回信？'))
                    void run('accept:' + r.replyId, key => server.accept(a.actionId, {replyId:r.replyId, idempotencyKey:key}), '已采纳这封回信');
                }}>{a.coinAmount ? '采纳并结算' : '采纳回信'}</button>}
              </section>)}
              {active && (mine ? <button className="postCancel" disabled={busy} onClick={() => {
                if (confirm(a.coinAmount ? '取消心愿并退回冻结的 ' + a.coinAmount + ' Coins？' : '取消这个心愿？'))
                  void run('cancel:' + a.actionId, key => server.cancel(a.actionId, {idempotencyKey:key}), '心愿已取消');
              }}>取消心愿</button> : <button className="postAction" disabled={busy} onClick={() => start({
                kind:'reply', id:a.actionId, recipient:a.creatorNickname, title:a.title, reward:a.coinAmount,
              })}>给 TA 回信</button>)}
            </article>}
          {notice && <small role="status">{notice}</small>}
          {!modal && errorText && <p role="alert">{errorText}</p>}
          <footer>
            {views.length > 1 && <>
              <button disabled={busy || !index} aria-label="上一封" onClick={() => turn(index-1)}><ChevronLeft size={19}/></button>
              {index+1} / {views.length}
              <button disabled={busy || index === views.length-1} aria-label="下一封" onClick={() => turn(index+1)}><ChevronRight size={19}/></button>
            </>}
            <button disabled={busy || !data} onClick={() => start({kind:'new'})}><Feather size={16}/>许个心愿</button>
          </footer>
        </div>
      </Sheet>}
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
          <div className="cardText wishes writeMail">
            <h2><Feather aria-hidden size={20}/>{creating ? '心愿委托' : '回信给 ' + modal.recipient}</h2>
            {modal.kind === 'reply' && (
              <p className="wishRecipient">{modal.title}{modal.reward > 0 && <small><Coins size={13}/> {modal.reward} Coins</small>}</p>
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
                  : modal?.kind === 'reply' && modal.reward > 0
                    ? '只有你和发起人能看到。回信被采纳后获得悬赏，采纳前心愿可能取消。'
                    : '这封信和照片，只有你和发起人能看到。'}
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

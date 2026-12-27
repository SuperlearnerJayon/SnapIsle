import { useRef, useState } from 'react';
import { ChevronRight, MessageCircle, Send } from 'lucide-react';
import { api, message } from '@/client/api';
import type { EntityComment } from '@/contracts/types';
import { Author } from '@/features/harbor/Author';
import { Sheet, dateText } from '@/ui/common';
import './comments.css';

function Portrait({ user }: { user: EntityComment }) {
  return <span className="voiceAvatar">
    {user.avatarUrl ? <img src={user.avatarUrl} alt=""/> : Array.from(user.authorNickname)[0]}
  </span>;
}

export function StoryComments({ id, comments, reload }: {
  id: string; comments: EntityComment[]; reload: () => Promise<void>;
}) {
  const [open, toggle] = useState(false);
  const [draft, write] = useState('');
  const [sending, wait] = useState(false);
  const [error, warn] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const recent = comments[0];
  async function submit() {
    if (sending || !draft.trim()) return;
    wait(true);
    warn('');
    try {
      await (await api()).comment(id, draft.trim());
      write('');
      await reload();
      list.current?.scrollTo({ top:0 });
    } catch (e) { warn(message(e)); }
    finally { wait(false); }
  }
  return <>
    <button className="commentTrail" onClick={() => toggle(true)} aria-haspopup="dialog">
      {recent ? <>
        <Portrait user={recent} />
        <span>
          <span className="commentWho">{recent.authorNickname}</span>
          <span className="commentLine">{recent.body}</span>
          <span className="commentMore">查看全部 {comments.length} 条评论<ChevronRight size={14}/></span>
        </span>
      </> : <><MessageCircle size={20}/>写下第一条评论<ChevronRight size={15}/></>}
    </button>
    {open && <Sheet title="全部评论" close={() => toggle(false)}>
      <section className="voices">
        <h2>评论 <span>{comments.length}</span></h2>
        <div className="voiceList" ref={list}>
          {!recent && <p>你第一次见到它，是什么时候？</p>}
          {comments.map(c => <article key={c.commentId}>
            <Portrait user={c}/>
            <div>
              <Author user={c}/>
              <p>{c.body}</p>
              <time dateTime={c.createdAt}>{dateText(c.createdAt)}</time>
            </div>
          </article>)}
        </div>
        {error && <p role="alert">{error}</p>}
        <form onSubmit={e => { e.preventDefault(); void submit(); }}>
          <textarea rows={1} aria-label="留句话" placeholder="说点什么…" maxLength={240}
            readOnly={sending} value={draft} onChange={e => write(e.target.value)}/>
          <button type="submit" aria-label="发送评论" disabled={sending || !draft.trim()}><Send size={18}/></button>
        </form>
      </section>
    </Sheet>}
  </>;
}

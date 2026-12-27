'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Map, Sailboat, Star } from 'lucide-react';
import { server, message } from '@/client/api';
import { useResource } from '@/client/useResource';
import type { Islander, Sailor } from '@/contracts/harbor';
import { Loading } from '@/ui/common';
import './social.css';

export function Follow({ person, changed }: {
  person: Islander & { following: boolean }; changed: (updated: Sailor) => void;
}) {
  const [pending, wait] = useState(false);
  const [error, warn] = useState('');
  return <>
    <button className="palButton" disabled={pending} aria-pressed={person.following} onClick={async () => {
      wait(true); warn('');
      try { changed(await server.follow(person.userId, !person.following)); }
      catch (e) { warn(message(e)); }
      finally { wait(false); }
    }}><Star size={16} fill={person.following ? '#ffd06e' : 'none'} />{person.following ? '取消关注' : '设为岛友'}</button>
    {error && <small role="alert">{error}</small>}
  </>;
}

export function FriendList({ friends, reload }: { friends: Sailor[]; reload: () => void }) {
  return <div className="friendList">
    {!friends.length && <p>点照片或留言旁的名字，去岛主家串门吧。</p>}
    {friends.map(f => <article key={f.userId}>
      <div><strong>{f.nickname}</strong><Follow person={f} changed={reload} /></div>
      <div>
        {f.open ? <>
          <Link href={'/visit/' + encodeURIComponent(f.userId)}><Sailboat size={16} />去串门</Link>
          <Link href={'/map?with=' + encodeURIComponent(f.userId)}><Map size={16} />共同收藏</Link>
        </> : <small>暂不开放参观</small>}
        <Link href={'/studio?by=' + encodeURIComponent(f.userId)}>看作品</Link>
      </div>
    </article>)}
  </div>;
}

export function Friends() {
  const { data, error, reload } = useResource(server.harbor);
  return <section className="harborPals"><h3>我的岛友</h3>
    {data ? <FriendList friends={data.friends} reload={reload} /> : <Loading error={error} retry={reload} />}
  </section>;
}

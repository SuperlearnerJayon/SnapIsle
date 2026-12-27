'use client';
import { session } from '@/client/api';
import { useResource } from '@/client/useResource';
import { Nav, Loading, dateText } from '@/ui/common';
import './memories.css';

import { Brand } from '@/ui/Brand';
import { ProfileEditor } from './ProfileEditor';
import { Coins } from 'lucide-react';
import { Harbor } from '@/features/harbor/Harbor';
import { AccountAccess } from './AccountAccess';

const loadProfile = () => session(true);

function Account() {
  const { data, error, reload } = useResource(loadProfile);
  if (!data) return <Loading error={error} retry={reload} />;
  const { user } = data;
  return (
    <section className="myPostcard" aria-label="个人账号">
      <div className="profileSky">
        <header>
          <span style={{ backgroundColor: user.avatarColor }}>{user.avatarUrl ? <img alt="我的头像" src={user.avatarUrl}/> : Array.from(user.nickname)[0]}</span>
          <div><h1>{user.nickname}</h1><small>{dateText(user.createdAt)} 加入</small><ProfileEditor user={user} saved={reload}/></div>
        </header>
        <AccountAccess username={user.username} />
      </div>
      <section className="coinBalance">
        <h2><Coins size={19} /> Coins</h2>
        <dl>
          <div><dt>可用余额</dt><dd>{user.coinsAvailable.toLocaleString('zh-CN')}</dd></div>
          <div><dt>冻结中</dt><dd>{user.coinsFrozen.toLocaleString('zh-CN')}</dd></div>
        </dl>
      </section>
    </section>
  );
}

export default function MePage() {
  return (
    <main className="page islandProfile">
      <Account />
      <Harbor />
      <footer className="profileBrand">
        <Brand />
        <p>拍下喜欢的事物，遇见也喜欢它的人。</p>
      </footer>
      <Nav active="me" />
    </main>
  );
}

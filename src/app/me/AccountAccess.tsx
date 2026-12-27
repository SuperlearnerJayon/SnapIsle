'use client';

import { useState } from 'react';
import { LogOut } from 'lucide-react';
import { message, server } from '@/client/api';
import { Sheet } from '@/ui/common';
import { accountChanged } from '../Login';

export function AccountAccess({ username }: { username: string }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function logout() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await server.account({ action: 'logout' });
      accountChanged();
    } catch (cause) {
      setError(message(cause));
      setBusy(false);
    }
  }

  return <>
    <div className="accountAccess">
      <span>账号：{username}</span>
      <button onClick={() => { setError(''); setConfirming(true); }}><LogOut size={16} />退出登录</button>
    </div>
    {confirming && <Sheet title="退出登录" close={() => { if (!busy) setConfirming(false); }}>
      <div className="accountForm">
        <h2>退出登录</h2>
        <p>确认退出「{username}」？照片和收藏会保留在账号里。</p>
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={busy} onClick={logout}>{busy ? '正在退出…' : '确认退出'}</button>
      </div>
    </Sheet>}
  </>;
}

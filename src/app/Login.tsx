'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, Camera } from 'lucide-react';
import { message, server } from '@/client/api';
import './login.css';

const changed = 'snap:account-change';

function refreshIdentity() {
  document.body.style.visibility = 'hidden';
  try { sessionStorage.removeItem('snap:map'); } catch { /* 浏览器禁用了本地存储。 */ }
  window.location.reload();
}

export function accountChanged() {
  try { localStorage.setItem(changed, String(Date.now())); } catch { /* 当前页仍会刷新。 */ }
  refreshIdentity();
}

/** 同浏览器的其他标签和后退缓存都要重新经过服务端登录校验。 */
export function SessionSync() {
  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === changed) refreshIdentity();
    }
    function hide(event: PageTransitionEvent) {
      if (event.persisted) document.body.style.visibility = 'hidden';
    }
    function restore(event: PageTransitionEvent) {
      if (event.persisted) refreshIdentity();
    }
    window.addEventListener('storage', sync);
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', restore);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', restore);
    };
  }, []);
  return null;
}

export function Login() {
  const [registering, setRegistering] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const values = new FormData(event.currentTarget);
    const username = String(values.get('username') ?? '').trim();
    const password = String(values.get('password') ?? '');
    if (!/^[\p{L}\p{N}_-]{2,32}$/u.test(username)) return setError('账号用 2–32 个字母、汉字、数字、下划线或短横线。');
    if (!password.trim() || password.length < 6) return setError('密码至少 6 位，不能全是空格。');
    setBusy(true);
    setError('');
    try {
      await server.account({ action: registering ? 'register' : 'login', username, password });
      accountChanged();
    } catch (cause) {
      setError(message(cause));
      setBusy(false);
    }
  }

  return <main className="loginSky">
    <header>
      <h1><Camera strokeWidth={1.8} />拍拍岛 <small>SnapIsle</small></h1>
      <p>原来不止我喜欢它。</p>
    </header>
    <form method="post" onSubmit={submit} className="loginForm">
      <h2>{registering ? '注册账号' : '密码登录'}</h2>
      <label>账号<input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false}
        placeholder={registering ? '2–32 位，可用中文' : '请输入账号'} required maxLength={32} /></label>
      <label>密码<input key={String(registering)} name="password" type="password" required maxLength={128}
        autoComplete={registering ? 'new-password' : 'current-password'} placeholder={registering ? '至少 6 位' : '请输入密码'} /></label>
      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={busy}>{busy ? '请稍等…' : registering ? '注册并登录' : '登录'}<ArrowRight size={18} /></button>
      <button type="button" className="textBtn" disabled={busy} onClick={() => {
        setRegistering(!registering);
        setError('');
      }}>{registering ? '已有账号，去登录' : '没有账号？注册账号'}</button>
    </form>
  </main>;
}

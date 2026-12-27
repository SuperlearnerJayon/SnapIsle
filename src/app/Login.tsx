'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, Eye, EyeOff, LockKeyhole, UserRound } from 'lucide-react';
import { message, server } from '@/client/api';
import { Brand } from '@/ui/Brand';
import Lighting, { useDaylight } from '@/features/island/Lighting';
import { WelcomeIsle } from './WelcomeIsle';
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
  const sky = useDaylight();
  const [visible, showPassword] = useState(false);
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
    <header className="portHeader">
      <h1><Brand /></h1>
      <Lighting {...sky} />
    </header>
    <WelcomeIsle />
    <p className="portMotto">拍下喜欢的事物，<br/>遇见也喜欢它的人。</p>
    <form method="post" onSubmit={submit} className="loginForm" aria-labelledby="login-title" aria-busy={busy}>
      <div className="loginTitle">
        <h2 id="login-title">{registering ? '注册账号' : '欢迎回岛'}</h2>
        <svg viewBox="0 0 106 64" className="portStamp" aria-hidden="true" fill="none" stroke="currentColor">
          <g transform="rotate(13 73 32)">
            <circle cx="73" cy="32" r="29" strokeWidth="1.5"/>
            <circle cx="73" cy="32" r="24" strokeDasharray="2 3"/>
            <path d="M72 15v19H59zM76 21v13h10zM57 37h32l-6 6H63z" fill="currentColor" stroke="none"/>
            <path d="M62 47q3 -3 7 0t7 0 7 0" strokeWidth="1.4"/>
          </g>
          {[0,6,12].map(i => <path key={i} d="M2 25q8 5 17 0t18 0 17 0" transform={`translate(0 ${i})`}/>)}
        </svg>
      </div>
      <div className="loginField">
        <label htmlFor="isle-account">账号</label>
        <div>
          <UserRound aria-hidden size={18}/>
          <input id="isle-account" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false}
            placeholder={registering ? '2–32 位，可用中文' : '请输入账号'} required maxLength={32} disabled={busy} />
        </div>
      </div>
      <div className="loginField">
        <label htmlFor="isle-password">密码</label>
        <div>
          <LockKeyhole aria-hidden size={18}/>
          <input id="isle-password" key={String(registering)} name="password" type={visible ? 'text' : 'password'}
            required maxLength={128} disabled={busy} autoComplete={registering ? 'new-password' : 'current-password'}
            placeholder={registering ? '至少 6 位' : '请输入密码'} />
          <button type="button" aria-label={visible ? '隐藏密码' : '显示密码'} aria-pressed={visible}
            onClick={() => showPassword(!visible)}>
            {visible ? <EyeOff size={19}/> : <Eye size={19}/>}
          </button>
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      <button className="enterIsle" disabled={busy}>
        {busy ? '请稍等…' : registering ? '注册并登录' : '登录'}<ArrowRight aria-hidden size={18}/>
      </button>
      <div className="switchAccount">
        {registering ? '已有账号？' : '第一次来？'}
        <button type="button" disabled={busy} onClick={() => {
          setRegistering(!registering);
          showPassword(false);
          setError('');
        }}>{registering ? '去登录' : '注册账号'}</button>
      </div>
    </form>
  </main>;
}

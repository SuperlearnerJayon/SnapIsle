import { useState } from 'react';
import { Camera, PencilLine } from 'lucide-react';
import { message, server } from '@/client/api';
import type { User } from '@/contracts/types';
import { cropForIdentification, original } from '@/features/capture/image';
import { Sheet } from '@/ui/common';

export function ProfileEditor({ user, saved }: { user: User; saved: () => void }) {
  const [open, toggle] = useState(false);
  return <>
    <button className="editProfile" onClick={() => toggle(true)}><PencilLine size={14}/>编辑资料</button>
    {open && <Sheet title="编辑资料" close={() => toggle(false)}>
      <Editor user={user} saved={saved}/>
    </Sheet>}
  </>;
}

function Editor({ user, saved }: { user: User; saved: () => void }) {
  const [name, rename] = useState(user.nickname);
  const [avatar, change] = useState<string | null>();
  const [busy, wait] = useState(false);
  const [error, warn] = useState('');
  const src = avatar === undefined ? user.avatarUrl : avatar;
  async function choose(file: File) {
    wait(true);
    warn('');
    try {
      const img = new Image();
      img.src = await original(file);
      await img.decode();
      change(cropForIdentification(img, { x: .5, y: .5, scale: 1 }));
    } catch (err) { warn(message(err)); }
    finally { wait(false); }
  }
  return <form className="cardText profileForm" onSubmit={async event => {
    event.preventDefault();
    wait(true);
    warn('');
    try {
      await server.profile({ nickname: name.trim(), avatar });
      saved();
    } catch (err) { warn(message(err)); wait(false); }
  }}>
    <h2>编辑资料</h2>
    <label className="avatarPick">
      <input type="file" disabled={busy} accept="image/*" aria-label="上传头像" onChange={e => {
        const file = e.target.files?.[0];
        if (file) void choose(file);
        e.target.value = '';
      }}/>
      {src ? <img src={src} alt="头像预览"/> : <span>{Array.from(name.trim())[0]}</span>}
      <i><Camera size={17}/></i>
    </label>
    {src && <button type="button" disabled={busy} onClick={() => change(null)}>移除头像</button>}
    <label>昵称<input value={name} maxLength={24} required disabled={busy} onChange={e => rename(e.target.value)}/></label>
    <small>在公共档案留言时，大家会看到你的昵称和头像。</small>
    {error && <p role="alert">{error}</p>}
    <button className="primary" disabled={busy || !name.trim() || (name.trim() === user.nickname && avatar === undefined)}>保存</button>
  </form>;
}

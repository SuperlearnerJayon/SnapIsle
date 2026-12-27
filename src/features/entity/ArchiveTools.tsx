import { useState } from 'react';
import { Copy, Users } from 'lucide-react';
import type { Entity } from '@/contracts/types';
import { message, server } from '@/client/api';

export function DiscussionGroup({ entity, offerEditor, refresh }: {
  entity: Entity;
  offerEditor: boolean;
  refresh: () => Promise<void>;
}) {
  const group = entity.qqGroupNumber;
  const [draft, edit] = useState<string>();
  const [notice, say] = useState('');
  const [pending, wait] = useState(false);
  const [forbidden, deny] = useState(false);
  async function copy(number: string) {
    try {
      await navigator.clipboard.writeText(number);
      say('群号已复制。');
    } catch {
      say('无法自动复制，请长按或选中上方群号复制。');
    }
  }
  async function save(number: string | null) {
    if (pending) return;
    if (number === null && !window.confirm('从公共档案移除 QQ 群号？')) return;
    wait(true);
    say('');
    try {
      const { qqGroupNumber } = await server.updateGroup(entity.entityId, number);
      say(qqGroupNumber ? '群号已保存。' : '已移除群号。');
      edit(undefined);
      await refresh();
    } catch (e) {
      if (e instanceof Error && 'code' in e && e.code === 'FORBIDDEN') deny(true);
      say(message(e));
    } finally {
      wait(false);
    }
  }
  if (!group && !offerEditor) return null;
  return (
    <section className="storyGroup" aria-label="QQ 讨论群">
      <h2><Users size={18} /> 一起聊聊</h2>
      {group && (
        <div>
          <strong>QQ 群 <span>{group}</span></strong>
          <button className="textBtn" onClick={() => copy(group)}><Copy size={15} />复制群号</button>
        </div>
      )}
      {offerEditor && !forbidden && (draft === undefined ? (
        <button className="textBtn" onClick={() => { say(''); edit(group ?? ''); }}>建档人维护群号</button>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); void save(draft); }}>
          <label>QQ 群号 · 保存后所有访客可见
            <input required disabled={pending} inputMode="numeric" pattern="[0-9]{5,12}" maxLength={12}
              aria-label="QQ 群号" placeholder="5–12 位数字" value={draft} onChange={(e) => edit(e.target.value)} />
          </label>
          <div className="line">
            <button className="textBtn" disabled={pending} type="button" onClick={() => edit(undefined)}>取消</button>
            {group && <button className="basic" disabled={pending} type="button" onClick={() => save(null)}>清除群号</button>}
            <button className="primary" disabled={pending || !/^[0-9]{5,12}$/.test(draft) || draft === group}>保存群号</button>
          </div>
        </form>
      ))}
      {notice && <small role="status">{notice}</small>}
    </section>
  );
}

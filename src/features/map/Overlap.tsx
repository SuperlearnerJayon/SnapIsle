'use client';
import { useEffect, useState } from 'react';
import { Copy, LockKeyhole } from 'lucide-react';
import { api, message, server } from '@/client/api';
import { useResource } from '@/client/useResource';
import { Photo, Loading, Sheet } from '@/ui/common';
import type { MapShareResponse } from '@/contracts/types';

const load = async () => {
  const client = await api();
  const [island, share] = await Promise.all([client.island(), server.shareExpiry()]);
  return { items: island.items, expiresAt: share.expiresAt };
};
export function Overlap({ close, compare }: {
  close: () => void;
  compare: (ids: string[], code: string) => void;
}) {
  const { data, error, reload } = useResource(load);
  const [ids, check] = useState<string[]>([]);
  const [code, set] = useState('');
  const [share, save] = useState<MapShareResponse>();
  const [expiry, setExpiry] = useState<string | null>();
  const expiresAt = expiry === undefined ? data?.expiresAt : expiry;
  const [note, say] = useState('');
  const [busy, wait] = useState(false);
  const list = data?.items.flatMap(p => p.collected && p.entityId ? [{ ...p, entityId: p.entityId }] : []);
  useEffect(() => {
    if (!expiresAt) return;
    const timer = window.setTimeout(() => {
      save(undefined);
      setExpiry(null);
      say('这份分享码已到期，可以重新生成。');
    }, Date.parse(expiresAt) - Date.now());
    return () => clearTimeout(timer);
  }, [expiresAt]);
  async function change(remove: boolean) {
    if (busy) return;
    wait(true);
    say('');
    try {
      if (remove) {
        await server.unshare();
        save(undefined);
        setExpiry(null);
        say('已撤销当前分享码');
      } else {
        const created = await server.share(ids);
        setExpiry(created.expiresAt);
        save(created);
      }
    } catch (e) {
      say(message(e));
    } finally {
      wait(false);
    }
  }
  return (
    <Sheet title="重叠地图" close={close}>
      <div className="cardText overlap">
        <h2>我们都喜欢谁？</h2>
        <small><LockKeyhole size={15} />不分享私名、私人照片和你的足迹。</small>
        {!list ? <Loading error={error} retry={reload} /> : !list.length ? (
          <p>暂无关联公共档案的收藏。</p>
        ) : (
          <>
            <div className="overlapChoices">
              {list.map(p => {
                const selected = ids.includes(p.entityId);
                return (
                  <label className={'sharePick' + (selected ? ' selected' : '')} key={p.personalEntityId}>
                    <input type="checkbox" checked={selected} disabled={busy} onChange={() => {
                      check(selected ? ids.filter(id => id !== p.entityId) : [...ids, p.entityId]);
                      if (share) say('之前的分享码仍按原范围生效。请重发或撤销。');
                      save(undefined);
                    }} />
                    {p.coverMedia && <Photo src={p.coverMedia.thumbUrl} />}
                    <span>{p.publicCurrentName}<small>我的称呼 · {p.privateName}</small></span>
                  </label>
                );
              })}
            </div>
            {!!ids.length && (
              <>
                <small>选中 {ids.length} 项 · 新码会替换旧码，请只发给信任的人。</small>
                {!share && <button className="basic" disabled={busy} onClick={() => change(false)}>
                  生成 30 分钟分享码
                </button>}
                {share && (
                  <>
                    <small>有效至 {new Date(share.expiresAt).toLocaleTimeString('zh-CN')}</small>
                    <input readOnly aria-label="我的分享码" value={share.shareCode} onFocus={e => e.target.select()} />
                    <button className="textBtn" onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(share.shareCode);
                        say('已复制');
                      } catch { say('可选中上方文字手动复制'); }
                    }}><Copy size={15} />复制分享码</button>
                  </>
                )}
                <input placeholder="输入对方的分享码" aria-label="输入对方的分享码" autoComplete="off" value={code}
                  onChange={e => set(e.target.value)} />
                {!!code.trim() && <button className="primary" disabled={busy}
                  onClick={() => compare(ids, code.trim())}>查看重叠</button>}
              </>
            )}
          </>
        )}
        {expiresAt && <button className="textBtn" disabled={busy} onClick={() => change(true)}>撤销我的分享码</button>}
        {note && <p role="status">{note}</p>}
      </div>
    </Sheet>
  );
}

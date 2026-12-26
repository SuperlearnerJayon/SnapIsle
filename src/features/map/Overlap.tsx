'use client';
import { useState } from 'react';
import { api, message, server } from '@/client/api';
import { useResource } from '@/client/useResource';
import { Photo, Loading, Sheet } from '@/ui/common';
import type { MapShareResponse } from '@/contracts/types';
const load = async () => (await api()).island();
export function Overlap({
  close,
  compare,
}: {
  close: () => void;
  compare: (ids: string[], code: string) => void;
}) {
  const { data, error, reload } = useResource(load);
  const [ids, check] = useState<string[]>([]),
    [code, set] = useState(''),
    [share, save] = useState<MapShareResponse>(),
    [note, say] = useState(''),
    [busy, wait] = useState(false);
  const list = data?.items.filter((p) => p.entityId);
  async function change(remove = false) {
    wait(true);
    say('');
    try {
      if (remove) {
        await server.unshare();
        save(undefined);
        say('已撤销当前分享码');
      } else {
        save(await server.share(ids));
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
        <p>勾选要比对的实体，只展示共同的公开档案。私人爱称、原片与坐标不会分享。</p>
        {!list ? (
          <Loading error={error} retry={reload} />
        ) : (
          <>
            {!list.length && <p className="muted">先把一件有关联档案的事物带回岛上。</p>}
            {list.map((p) => (
              <label className="sharePick" key={p.personalEntityId}>
                <input
                  type="checkbox"
                  checked={ids.includes(p.entityId!)}
                  onChange={(e) =>
                    check(e.target.checked ? [...ids, p.entityId!] : ids.filter((i) => i !== p.entityId))
                  }
                />
                <Photo src={p.coverMedia.thumbUrl} />
                {p.privateName}
              </label>
            ))}
            <button className="basic" disabled={busy || !ids.length} onClick={() => change()}>
              生成 30 分钟分享码
            </button>
            {share && (
              <>
                <small>已生成，新码会替换旧码。仅发给信任的人。</small>
                <input
                  readOnly
                  aria-label="我的分享码"
                  value={share.shareCode}
                  onFocus={(e) => e.target.select()}
                />
                <button
                  className="textBtn"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(share.shareCode);
                      say('已复制');
                    } catch {
                      say('可选中上方文字手动复制');
                    }
                  }}
                >
                  复制分享码
                </button>
              </>
            )}
            <button className="textBtn" disabled={busy} onClick={() => change(true)}>
              撤销我的分享码
            </button>
            {note && <p role="status">{note}</p>}
            <input placeholder="输入对方的分享码" value={code} onChange={(e) => set(e.target.value)} />
            <button
              className="primary"
              disabled={!ids.length || !code.trim()}
              onClick={() => compare(ids, code.trim())}
            >
              查看重叠
            </button>
          </>
        )}
      </div>
    </Sheet>
  );
}

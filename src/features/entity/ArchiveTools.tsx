import { useState } from 'react';
import { Copy, Sticker, Users } from 'lucide-react';
import type { CreateStickerRequest, Entity, StickerResponse } from '@/contracts/types';
import { message, newId, server } from '@/client/api';
import { Photo, Sheet } from '@/ui/common';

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

function stickerFailure(error: unknown) {
  switch (error instanceof Error && 'code' in error && error.code) {
    case 'STICKER_UNAVAILABLE': return message(error);
    case 'STICKER_TIMEOUT': return '这次等得有点久，冻结的币已退回。';
    case 'STICKER_FAILED': return '贴纸没画好，冻结的币已退回。';
    case 'INSUFFICIENT_COINS': return '可用余额不足 10 币，暂时无法制作。';
    case 'VALIDATION_ERROR':
    case 'NOT_FOUND':
    case 'FORBIDDEN':
      return message(error);
  }
}

export function PrivateSticker({ entity, refreshBalance }: { entity: Pick<Entity, "entityId" | "currentName">; refreshBalance?: () => void }) {
  const [open, setOpen] = useState(false);
  const [caption, write] = useState('');
  const [pending, wait] = useState(false);
  const [issue, warn] = useState('');
  const [attempt, keep] = useState<CreateStickerRequest>();
  const [sticker, done] = useState<StickerResponse>();

  async function generate() {
    if (pending) return;
    const request = attempt ?? { entityId: entity.entityId, caption: caption.trim(), idempotencyKey: newId() };
    keep(request);
    wait(true);
    warn('');
    try {
      done(await server.sticker(request));
      keep(undefined);
    } catch (e) {
      const terminal = stickerFailure(e);
      if (terminal) keep(undefined);
      warn(terminal ?? '还不能确认这次的结果。稍后用原请求重试，同一张只结算一次。');
    } finally {
      wait(false);
      refreshBalance?.();
    }
  }
  return (
    <>
      <section className="stickerDesk" aria-label="私人纪念">
        <div>
          <strong>我的贴纸簿</strong>
          <small>仅自己可见 · 收在「我的」</small>
        </div>
        <button className="textBtn storySticker" onClick={() => setOpen(true)}>
          <Sticker size={16} />{sticker ? '查看我的贴纸' : attempt ? '查看制作进度' : '私有贴纸 · 10 币'}
        </button>
        {!open && issue && <small role="status">{issue}</small>}
      </section>
      {open && (
        <Sheet title="私有贴纸" close={() => setOpen(false)}>
          <div className="cardText stickerSheet">
            <h2>私有贴纸</h2>
            {sticker ? (
              <>
                <a href={sticker.media.originalUrl} target="_blank" rel="noreferrer" aria-label="查看贴纸原图">
                  <Photo src={sticker.media.thumbUrl} alt={sticker.caption || entity.currentName} />
                </a>
                <p>贴纸已收好，仅你可见。花费 {sticker.coinsSpent} 币。</p>
                <button className="basic" onClick={() => { done(undefined); write(''); }}>再做一张</button>
              </>
            ) : (
              <>
                <p>为「{entity.currentName}」画一张 AI 贴纸，仅自己可见。每张先冻结 10 币，成功后扣除，失败退回。</p>
                <input aria-label="贴纸配文" placeholder="给贴纸写句话（选填）" maxLength={40}
                  disabled={!!attempt} value={caption} onChange={(e) => write(e.target.value)} />
                <small>公共名、档案简介和这句配文会发送给生图服务。不会发送你的私照或备注。</small>
                {issue && <p role="alert">{issue}</p>}
                <button className="primary" disabled={pending} onClick={generate}>
                  {pending ? '正在制作…' : attempt ? '重试同一张 · 最多 10 币' : '确认花费 10 币生成'}
                </button>
              </>
            )}
          </div>
        </Sheet>
      )}
    </>
  );
}

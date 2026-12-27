'use client';
import Link from 'next/link';
import { useState } from 'react';
import { ChevronRight, Check, UsersRound, Box, Wallet, Eye } from 'lucide-react';
import { server, message } from '@/client/api';
import { useResource } from '@/client/useResource';
import { Loading, Sheet, dateText } from '@/ui/common';
import type { CoinLedgerReason } from '@/contracts/types';
import { FriendList } from './Friends';

const reasons: Record<CoinLedgerReason, string> = {
  SIGNUP_BONUS: '初次登岛礼', ACTION_FREEZE: '发布心愿 · 冻结', ACTION_SETTLE: '心愿结算',
  ACTION_REFUND: '心愿返还', PLATFORM_FEE: '平台服务费',
};
const signed = (n: number) => n > 0 ? '+' + n : String(n);

export function Harbor() {
  const { data, error, reload } = useResource(server.harbor);
  const [panel, show] = useState<'friends' | 'coins'>();
  const [pending, wait] = useState(false), [problem, warn] = useState('');
  if (!data) return <Loading error={error} retry={reload} />;
  const title = panel === 'friends' ? '我的岛友' : 'Coins 收支';
  return <section className="portBook">
    <div className="portDoors">
      <button onClick={() => show('friends')}><UsersRound />我的岛友 · {data.friends.length}<ChevronRight /></button>
      <Link href="/studio"><Box />3D 造型橱窗<ChevronRight /></Link>
      <button onClick={() => show('coins')}><Wallet />Coins 收支<ChevronRight /></button>
    </div>
    <div className="portSettings">
      <button role="switch" aria-checked={data.open} disabled={pending} onClick={async () => {
        wait(true); warn('');
        try { await server.setOpen(!data.open); reload(); }
        catch (e) { warn(message(e)); }
        finally { wait(false); }
      }}><Eye />允许别人参观我的岛<i>{data.open && <Check size={16} />}</i></button>
      <small>{data.open ? '访客能看到岛上的公共档案和公开摆件。' : '已关闭串门与岛友地图比对。'}橱窗单独管理。</small>
      {problem && <p role="alert">{problem}</p>}
    </div>
    {panel && <Sheet title={title} close={() => show(undefined)}>
      <section className="cardText portSheet">
        <h2>{title}</h2>
        {panel === 'friends' ? <>
          <Link className="textBtn" href="/studio?tab=following">岛友的最新作品<ChevronRight size={16} /></Link>
          <FriendList friends={data.friends} reload={reload} />
        </> : data.entries.map(e => (
          <article key={e.entryId}><div>{reasons[e.reason]}<small>{dateText(e.createdAt)}</small></div>
            <div>{!!e.deltaAvailable && <b>可用 {signed(e.deltaAvailable)}</b>}
              {!!e.deltaFrozen && <small>冻结 {signed(e.deltaFrozen)}</small>}</div>
          </article>
        ))}
      </section>
    </Sheet>}
  </section>;
}

'use client';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { server, message, session } from '@/client/api';
import type { GuestIsland } from '@/contracts/harbor';
import { Loading } from '@/ui/common';
import Island from '@/features/island/Island';

function Visit({ host }: { host: string }) {
  const [guest, enter] = useState<GuestIsland>();
  const [error, warn] = useState('');
  const [version, bump] = useState(0);
  const reload = useCallback(() => bump(v => v + 1), []);
  useEffect(() => {
    let active = true, busy = false;
    async function check() {
      if (document.hidden || busy) return;
      busy = true;
      try {
        const { user } = await session();
        if (!active) return;
        if (user.userId === host) { location.replace('/'); return; }
        const data = await server.visit(host);
        if (!active) return;
        warn('');
        // 岛主关闭参观或撤下内容时及时收起；没变化时保留访客镜头。
        enter(old => JSON.stringify(old) === JSON.stringify(data) ? old : data);
      } catch (e) {
        if (active) { enter(undefined); warn(message(e)); }
      } finally { busy = false; }
    }
    void check();
    const timer = window.setInterval(check, 12000);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, [host, version]);
  if (!guest) return <main className="page visitWaiting"><Loading error={error} retry={reload} />
    <Link className="basic" href="/">回我的岛</Link></main>;
  return <Island guest={guest} />;
}

export default function Page() {
  const { host } = useParams<{ host: string }>();
  return <Visit key={host} host={host} />;
}

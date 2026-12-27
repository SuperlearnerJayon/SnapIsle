'use client';
import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Box, Sailboat, RotateCw } from 'lucide-react';
import { message, server } from '@/client/api';
import { useResource } from '@/client/useResource';
import type { Creation } from '@/contracts/harbor';
import { Top, Loading, Photo, dateText } from '@/ui/common';
import { Follow } from '@/features/harbor/Friends';
import { Turntable } from '@/features/harbor/Turntable';

const tabs = { all: '全部', following: '岛友', mine: '我的作品', imports: '已导入' };
function Studio() {
  const router = useRouter();
  const params = useSearchParams();
  const by = params.get('by');
  const tab = params.get('tab') ?? 'all';
  const source = params.get('entity');
  const { data, error, reload } = useResource(server.studio);
  const [busy, wait] = useState(false), [warning, warn] = useState('');
  const [selected, select] = useState(params.get('entity') ?? '');
  const pieces = data?.filter(p => {
    if (by) return !!p.publishedAt && p.creator.userId === by;
    switch (tab) {
      case 'mine': return p.mine;
      case 'imports': return p.imported;
      case 'following': return p.following && p.publishedAt;
      default: return p.publishedAt || (p.mine && p.entityId === source);
    }
  });
  const piece = pieces?.find(p => p.entityId === selected) ?? pieces?.[0];
  async function change(item: Creation, action: 'publish' | 'place') {
    wait(true); warn('');
    try {
      if (action === 'publish') await server.publish(item.entityId, !item.publishedAt);
      else {
        const world = await server.world();
        const places = world.places.filter(p => p.id !== item.id);
        if (!item.imported) places.push({ id: item.id, island: 'home' });
        await server.saveWorld({ ...world, places });
        if (!item.imported) { router.push('/?open=' + encodeURIComponent(item.id)); return; }
      }
      reload();
    } catch (e) { warn(message(e)); }
    finally { wait(false); }
  }
  return <main className="page studio">
    <Top title="3D 造型橱窗" back={source ? '/e/' + encodeURIComponent(source) : by ? '/visit/' + encodeURIComponent(by) : '/me'}>
      <button className="circle" aria-label="刷新作品" onClick={reload}><RotateCw size={18} /></button>
    </Top>
    <nav className="studioTabs">{Object.entries(tabs).map(([value, label]) =>
      <Link key={value} href={'/studio?tab=' + value} aria-current={!by && tab === value ? 'page' : undefined}
        onClick={() => { select(''); warn(''); }}>{label}</Link>)}</nav>
    {!pieces ? <Loading error={error} retry={reload} /> : piece ? <>
      <section className="displayStand">
        <Turntable key={piece.id} item={piece} />
        <h1>{piece.title}</h1>
        <small>{piece.publishedAt ? dateText(piece.publishedAt) + ' 展出' : '仅自己可见'} · <Link href={'/e/' + encodeURIComponent(piece.entityId)}>查看档案</Link></small>
        <div className="makerLine">
          <Link href={'/visit/' + encodeURIComponent(piece.creator.userId)}><Sailboat size={18} />{piece.creator.nickname}</Link>
          {!piece.mine && <Follow person={{ ...piece.creator, following: piece.following }} changed={reload} />}
        </div>
        {piece.mine && <small>公开后，其他岛主可以导入摆件。撤下时，已导入的摆件也会收起。</small>}
        <button className="primary" disabled={busy} onClick={() => change(piece, piece.mine ? 'publish' : 'place')}>
          {piece.mine ? piece.publishedAt ? '从橱窗撤下' : '公开到橱窗' : piece.imported ? '从我的岛收起' : '导入我的岛'}
        </button>
        {warning && <p role="alert">{warning}</p>}
      </section>
      <div className="workShelf">{pieces.map(item => <button key={item.id} aria-pressed={piece.id === item.id}
        onClick={() => { select(item.entityId); warn(''); }}><Photo src={item.cover} />{item.title}</button>)}</div>
    </> : <section className="displayStand">
      <Box size={46} strokeWidth={1.3} />
      <h2>{tab === 'mine' ? '还没有完成的作品' : tab === 'imports' ? '还没有导入的作品' : '暂时没有公开作品'}</h2>
      <p>{tab === 'mine' ? '从收藏的公共档案发起建模，完成后就可以在这里展出。' : '逛逛别的岛主的作品吧。'}</p>
      <Link className="basic" href={tab === 'mine' ? '/archive' : by || tab !== 'all' ? '/studio' : '/map'}>
        {tab === 'mine' ? '去档案馆' : by || tab !== 'all' ? '查看全部' : '去遇见地图'}
      </Link>
    </section>}
  </main>;
}
export default function Page() {
  return <Suspense fallback={<Loading />}><Studio /></Suspense>;
}

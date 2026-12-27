import Link from 'next/link';
import { useState } from 'react';
import { ArrowLeft, Box, Map, Sailboat } from 'lucide-react';
import type { Sailor, PublicPiece } from '@/contracts/harbor';
import type { World } from '@/contracts/world';
import { Photo, Sheet } from '@/ui/common';
import { Follow } from './Friends';

export function VisitorBar({ host, explore }: { host: Sailor; explore: () => void }) {
  const [person, set] = useState(host);
  return <aside className="visitorBar" aria-label="访客航线">
    <div><Link href="/"><ArrowLeft size={17} />回我的岛</Link><Follow person={person} changed={set} /></div>
    <div>
      <button onClick={explore}><Sailboat size={18} />逛岛</button>
      <Link href={'/studio?by=' + encodeURIComponent(host.userId)}><Box size={18} />看作品</Link>
      <Link href={'/map?with=' + encodeURIComponent(host.userId)}><Map size={18} />共同收藏</Link>
    </div>
  </aside>;
}

export function GuestRoutes({ world, items, visit, close, choose }: {
  world: World; items: PublicPiece[]; visit: (id: string) => void; close: () => void; choose: (id: string) => void;
}) {
  return <Sheet title="访客航线" close={close}>
    <section className="cardText arch">
      <h2>访客航线</h2>
      {world.islands.map(i => <div key={i.id}>
        <button className="basic" onClick={() => visit(i.id)}><Sailboat size={18} />前往{i.name}</button>
        <div className="guestPrints">
          {items.filter(p => world.places.some(s => s.id === p.id && s.island === i.id)).map(p => (
            <button key={p.id} onClick={() => choose(p.id)}><Photo src={p.cover} />{p.title}</button>
          ))}
        </div>
      </div>)}
      {!items.length && <p>岛主还没有摆出公共收藏。</p>}
    </section>
  </Sheet>;
}

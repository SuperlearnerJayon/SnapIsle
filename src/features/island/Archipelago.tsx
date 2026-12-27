'use client';
import { useState } from 'react';
import {
  ChevronRight,
  ArrowLeft,
  Sailboat,
  PawPrint,
  Disc3,
  Building2,
  Flower2,
  TreePalm,
  Plus,
} from 'lucide-react';
import Link from 'next/link';
import { Friends } from '@/features/harbor/Friends';
import { Sheet } from '@/ui/common';
import { newId, server, message } from '@/client/api';
import { themes, type World, type Theme, type IslandInfo } from '@/contracts/world';

const names = { meadow: '晴海岛', pets: '宠物岛', music: '专辑岛', city: '建筑岛', garden: '植物岛' };
const icons = { meadow: TreePalm, pets: PawPrint, music: Disc3, city: Building2, garden: Flower2 };
export function ThemeIcon({ theme }: { theme: Theme }) {
  const Icon = icons[theme];
  return (
    <span className={'crest ' + theme}>
      <Icon size={19} />
    </span>
  );
}
export function islandOf(w: World, id: string) {
  return w.places.find((p) => p.id === id)?.island ?? 'home';
}
export function Archipelago({ world, active, visit, commit, close }: {
  world: World;
  active: IslandInfo;
  visit: (id: string) => void;
  commit: (world: World, id: string) => Promise<void>;
  close: () => void;
}) {
  const [page, go] = useState<'sail' | 'new'>('sail');
  const [theme, set] = useState(active.theme), [name, label] = useState(active.name);
  const [busy, wait] = useState(false), [err, warn] = useState('');
  async function save() {
    if (busy) return;
    wait(true);
    warn('');
    try {
      const id = newId();
      const info = { id, name: name.trim(), theme };
      if (!info.name || world.islands.some(a => a.name === info.name && a.id !== id))
        throw Error('换一个没用过的岛名吧');
      const islands = [...world.islands, info];
      await commit({ ...world, islands }, id);
    } catch (e) {
      warn(message(e));
      wait(false);
    }
  }
  const title = page === 'sail' ? '前往其他岛屿' : '新建主题岛';
  return (
    <Sheet title={title} close={() => { if (!busy) close(); }}>
      <div key={page} className="cardText arch" data-step={page}>
        <header>
          {page === 'new' ? (
            <button type="button" disabled={busy} onClick={() => go('sail')} aria-label="返回航线"><ArrowLeft size={20} /></button>
          ) : <Sailboat aria-hidden="true" />}
          <h2>{title}</h2>
        </header>
        {page === 'sail' ? (
          <div className="sailRoutes">
            {world.islands.filter(a => a.id !== active.id).map(a => (
              <div className="isleRow" key={a.id}>
                <button onClick={() => visit(a.id)}><ThemeIcon theme={a.theme} /><span>{a.name}</span><ChevronRight size={18} /></button>
              </div>
            ))}
            {world.islands.length === 1 && <p>暂无其他岛屿</p>}
            {world.islands.length < 8 && <button className="basic" onClick={() => {
              const theme = themes.find(t => !world.islands.some(i => i.theme === t)) ?? 'garden';
              label(world.islands.some(i => i.name === names[theme]) ? '' : names[theme]);
              set(theme);
              warn('');
              go('new');
            }}><Plus size={17} />新建主题岛</button>}
            <Friends /><Link href="/studio" className="textBtn">逛逛 3D 造型橱窗</Link>
          </div>
        ) : (
          <>
            <input
              aria-label="岛名"
              placeholder="给岛起个名字"
              value={name}
              onChange={(e) => label(e.target.value)}
              maxLength={16}
            />
            <div className="themeOptions">
              {themes.map((t) => (
                <button
                  key={t}
                  aria-pressed={theme === t}
                  onClick={() => {
                    if (!name || name === names[theme]) label(world.islands.some(i => i.name === names[t]) ? '' : names[t]);
                    set(t);
                  }}
                >
                  <ThemeIcon theme={t} />
                  {names[t]}
                </button>
              ))}
            </div>
            {err && <p role="alert">{err}</p>}
            <button className="primary" disabled={busy || !name.trim()} onClick={save}>
              建岛并前往
            </button>
          </>
        )}
      </div>
    </Sheet>
  );
}

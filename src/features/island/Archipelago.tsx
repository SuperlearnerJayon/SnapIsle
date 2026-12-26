'use client';
import { useState } from 'react';
import {
  Check,
  ChevronRight,
  PawPrint,
  Disc3,
  Building2,
  Flower2,
  TreePalm,
  Pencil,
  Plus,
} from 'lucide-react';
import { Sheet, Photo } from '@/ui/common';
import { newId, preview, server, message } from '@/client/api';
import { themes, originalWorld, type World, type Theme, type IslandInfo } from '@/contracts/world';
import type { PersonalEntity } from '@/contracts/types';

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
const storage = () => 'snap:layout:' + localStorage.getItem('snap:empty');
export async function readLayout(): Promise<World> {
  return preview ? (JSON.parse(localStorage.getItem(storage()) || 'null') ?? originalWorld) : server.world();
}
export async function persist(layout: World) {
  if (!preview) return server.saveWorld(layout);
  localStorage.setItem(storage(), JSON.stringify(layout));
  return layout;
}
export function Archipelago({
  world,
  active,
  items: entries,
  visit,
  commit,
  close,
  initial,
  inspect,
  omitted,
}: {
  world: World;
  active: IslandInfo;
  items: PersonalEntity[];
  visit: (id: string) => void;
  commit: (world: World, id: string) => Promise<void>;
  close: () => void;
  initial: 'list' | 'move';
  inspect: (id: string) => void;
  omitted: string[];
}) {
  const items = entries.filter((p) => p.onIsland);
  const [page, go] = useState<'list' | 'new' | 'edit' | 'move'>(initial);
  const [theme, set] = useState(active.theme),
    [name, label] = useState(active.name);
  const [selected, select] = useState(
    items.filter((p) => islandOf(world, p.personalEntityId) === active.id).map((p) => p.personalEntityId),
  );
  const [busy, wait] = useState(false),
    [err, warn] = useState('');
  async function save() {
    if (busy) return;
    wait(true);
    warn('');
    try {
      if (page === 'move') {
        const places = world.places;
        // 只改正在搬动的摆件。收起或取消收藏的条目不在目录里，仍要保留落点。
        const next = new Map(places.map((place) => [place.id, place]));
        for (const p of items) {
          const id = p.personalEntityId,
            was = islandOf(world, id),
            now = selected.includes(id) ? active.id : was === active.id ? 'home' : was;
          if (now === was) continue;
          if (now === 'home') next.delete(id);
          else next.set(id, { id, island: now });
        }
        await commit({ ...world, places: [...next.values()] }, active.id);
      } else {
        const id = page === 'new' ? newId() : active.id;
        const info = { id, name: name.trim(), theme };
        if (!info.name || world.islands.some((a) => a.name === info.name && a.id !== id))
          throw Error('换一个没用过的岛名吧');
        await commit(
          {
            ...world,
            islands:
              page === 'new' ? [...world.islands, info] : world.islands.map((a) => (a.id === id ? info : a)),
          },
          id,
        );
      }
    } catch (e) {
      warn(message(e));
      wait(false);
    }
  }
  return (
    <Sheet
      title="我的群岛"
      close={() => {
        if (!busy) close();
      }}
    >
      <div className="cardText arch">
        {page === 'list' ? (
          <>
            <h2>我的群岛</h2>
            <small>新收藏会留在当前岛。再遇见同一实体时，保留原位置。</small>
            {world.islands.map((a, i) => (
              <div className="isleRow" key={a.id}>
                <button onClick={() => visit(a.id)}>
                  <ThemeIcon theme={a.theme} />
                  <span>
                    {a.name}
                    <small>
                      {items.filter((p) => islandOf(world, p.personalEntityId) === a.id).length} 个偏爱 ·{' '}
                      {i === 0 ? '主岛' : names[a.theme]}
                    </small>
                  </span>
                  {a.id === active.id ? <Check size={16} /> : <ChevronRight size={16} />}
                </button>
                {a.id === active.id && (
                  <button
                    className="circle"
                    aria-label="编辑岛名和主题"
                    onClick={() => {
                      label(a.name);
                      set(a.theme);
                      go('edit');
                    }}
                  >
                    <Pencil size={16} />
                  </button>
                )}
              </div>
            ))}
            <button className="basic" onClick={() => go('move')}>
              整理「{active.name}」的收藏
            </button>
            {items.some(p => islandOf(world, p.personalEntityId) === active.id) && (
              <section aria-label="岛上目录">
                <h3>{active.name}的相遇</h3>
                <div className="isleGrid">
                  {items.filter(p => islandOf(world, p.personalEntityId) === active.id).map(p => (
                    <button key={p.personalEntityId} onClick={() => inspect(p.personalEntityId)}>
                      <Photo src={p.coverMedia.thumbUrl} />
                      <strong>{p.privateName}</strong>
                      <small>{omitted.includes(p.personalEntityId) ? '暂留册中 · 看原片' : '查看相遇'}</small>
                    </button>
                  ))}
                </div>
              </section>
            )}
            {world.islands.length < 8 && (
              <button
                className="primary"
                onClick={() => {
                  label(names.garden);
                  set('garden');
                  go('new');
                }}
              >
                <Plus size={17} />
                新建主题岛
              </button>
            )}
          </>
        ) : (
          <>
            <button
              className="backWorld"
              disabled={busy}
              onClick={() => {
                go('list');
                warn('');
              }}
            >
              ‹ 我的群岛
            </button>
            {page === 'move' ? (
              <>
                <h2>搬到{active.name}</h2>
                <small>
                  {active.id === 'home'
                    ? '勾选其他岛的收藏，把它们搬回主岛。'
                    : '勾选把它搬来，取消勾选会送回主岛。照片和故事都保留。'}
                </small>
                <div className="isleGrid">
                  {items.map((p) => {
                    const id = p.personalEntityId,
                      at = islandOf(world, id),
                      checked = selected.includes(id);
                    return (
                      <button
                        key={id}
                        aria-pressed={checked}
                        disabled={active.id === 'home' && at === 'home'}
                        onClick={() => select(checked ? selected.filter((s) => s !== id) : [...selected, id])}
                      >
                        <Photo src={p.coverMedia.thumbUrl} />
                        <strong>{p.privateName}</strong>
                        <small>{world.islands.find((a) => a.id === at)?.name}</small>
                        {checked && <Check size={16} />}
                      </button>
                    );
                  })}
                </div>
                {!items.length && <p>拍下喜欢的事物，就可以放到这里。</p>}
              </>
            ) : (
              <>
                <h2>{page === 'new' ? '新建主题岛' : '编辑岛名和主题'}</h2>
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
                        if (!name || name === names[theme]) label(names[t]);
                        set(t);
                      }}
                    >
                      <ThemeIcon theme={t} />
                      {names[t]}
                    </button>
                  ))}
                </div>
                <small>{page === 'new' ? '新岛会和相邻的岛架起木桥。' : '切换主题会保留收藏和位置。'}</small>
              </>
            )}
            {err && <p role="alert">{err}</p>}
            <button className="primary" disabled={busy || (page !== 'move' && !name.trim())} onClick={save}>
              {page === 'new' ? '建岛并前往' : '保存'}
            </button>
          </>
        )}
      </div>
    </Sheet>
  );
}

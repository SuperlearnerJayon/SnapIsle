'use client';

import {
  createContext,
  useContext,
  useLayoutEffect,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { Check, Clock3, MoonStar, Sun, Sunset } from 'lucide-react';
import styles from './Lighting.module.css';

export type Daylight = 'day' | 'sunset' | 'night';
type Mode = 'auto' | Daylight;
const preference = 'snap:island-lighting';
const modes: Mode[] = ['auto', 'day', 'sunset', 'night'];
const labels = { auto: '跟随时间', day: '晴日', sunset: '落日', night: '星夜' };
const icons = { auto: Clock3, day: Sun, sunset: Sunset, night: MoonStar };

function period(hour: number): [Daylight, number] {
  if (hour < 6) return ['night', 6];
  if (hour < 17) return ['day', 17];
  if (hour < 19) return ['sunset', 19];
  return ['night', 30]; // 本地时间次日 06:00
}

function useSkyClock() {
  const [mode, setMode] = useState<Mode>('auto');
  const [local, setLocal] = useState<Daylight>('day');

  useLayoutEffect(() => {
    try {
      const saved = localStorage.getItem(preference);
      setMode(modes.find((value) => value === saved) ?? 'auto');
    } catch {
      // 浏览器禁用本地存储时，仍可在当前页面切换。
    }

    function storage(event: StorageEvent) {
      if (event.key === preference) setMode(modes.find((value) => value === event.newValue) ?? 'auto');
    }
    window.addEventListener('storage', storage);
    let timer: number;
    function sync() {
      window.clearTimeout(timer);
      if (document.hidden) return;
      const now = new Date();
      const [light, end] = period(now.getHours());
      setLocal(light);
      const next = new Date(now);
      next.setHours(end, 0, 0, 0);
      timer = window.setTimeout(sync, next.getTime() - now.getTime());
    }
    sync();
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('focus', sync);
    return () => {
      window.removeEventListener('storage', storage);
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('focus', sync);
    };
  }, []);

  function select(value: Mode) {
    setMode(value);
    try {
      localStorage.setItem(preference, value);
    } catch {
      // 存储受限时保留本页的选择。
    }
  }

  return { light: mode === 'auto' ? local : mode, mode, select };
}

const Sky = createContext<ReturnType<typeof useSkyClock> | null>(null);
export function DaylightProvider({ children }: { children: ReactNode }) {
  const sky = useSkyClock();
  useLayoutEffect(() => {
    document.documentElement.dataset.sky = sky.light;
  }, [sky.light]);
  return <Sky.Provider value={sky}>{children}</Sky.Provider>;
}
export function useDaylight() {
  return useContext(Sky)!;
}

export default function Lighting({ light, mode, select }: ReturnType<typeof useDaylight>) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const Icon = icons[light];

  useEffect(() => {
    if (!open) return;
    function outside(event: Event) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside);
    };
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    if (!open) return;
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>('button[aria-pressed]');
      const index = Array.from(buttons).findIndex((button) => button === event.target);
      const next = event.key === 'ArrowDown' ? index + 1 : index <= 0 ? buttons.length - 1 : index - 1;
      buttons[next % buttons.length].focus();
    }
  }

  return (
    <div ref={root} className={styles.control} onKeyDown={navigate}>
      <button
        type="button"
        className="circle"
        ref={trigger}
        aria-label="切换光照"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        data-light={light}
        title={mode === 'auto' ? `跟随时间 · ${labels[light]}` : labels[light]}
        onClick={(event) => {
          event.currentTarget.focus();
          setOpen(!open);
        }}
      >
        <Icon aria-hidden="true" />
      </button>
      {open && (
        <div role="group" aria-label="岛屿光照" id={id} className={styles.options}>
          {modes.map((value) => {
            const OptionIcon = icons[value];
            return (
              <button
                type="button"
                key={value}
                data-light={value}
                aria-pressed={mode === value}
                onClick={() => {
                  select(value);
                  close();
                }}
              >
                <OptionIcon size={19} aria-hidden="true" />
                {labels[value]}
                {mode === value && <Check size={16} aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

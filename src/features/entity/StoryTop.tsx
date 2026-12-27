'use client';

import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { travel } from '@/ui/travel';

/** 只模糊当前页面有权展示的照片。切换或撤回时随照片一起卸载。 */
export function PhotoLight({ url }: { url?: string }) {
  return <div className="photoLight" aria-hidden="true">
    {url && <img key={url} src={url} alt="" />}
  </div>;
}

type PageNavigation = {
  currentEntry: NavigationHistoryEntry | null;
  entries(): NavigationHistoryEntry[];
};

export function StoryTop({ from, contribution, privatePhoto }: {
  from: string | null;
  contribution?: string | null;
  privatePhoto?: boolean;
}) {
  const pathname = from?.startsWith('visit:') ? '/visit/' + encodeURIComponent(from.slice(6))
    : from === 'island' ? '/' : from === 'archive' || from === 'capture' ? '/archive' : '/map';
  const fallback = from === 'archive' && contribution ? '/archive?tab=updates' : pathname;
  return <header className="top">
    <Link className="circle" href={fallback} aria-label="返回" onNavigate={event => {
      const nav = (window as Window & { navigation?: PageNavigation }).navigation;
      const previous = nav?.currentEntry && nav.entries()[nav.currentEntry.index - 1]?.url;
      if (previous && new URL(previous).origin === location.origin && new URL(previous).pathname === pathname) {
        event.preventDefault();
        if (pathname === '/archive') travel(() => history.back(), '.archiveLeaf, .archiveBlank, .archiveSlip, .encounterRow');
        else history.back();
      }
    }}><ArrowLeft /></Link>
    <strong>{privatePhoto ? '私人档案 · 仅自己可见' : '相遇档案'}</strong>
  </header>;
}

import { useEffect, useState } from 'react';
import { server, session } from '@/client/api';

type Reply = { entityId: string; replyId: string; key: string };
type Signals = { photos: Map<string,string>; letter?: Reply };

export function useIslandLights(enabled: boolean) {
  const [signals, set] = useState<Signals>(() => ({ photos: new Map() }));
  useEffect(() => {
    if (!enabled) return;
    let disposed = false, pending = false;
    async function refresh() {
      if (document.hidden || pending) return;
      pending = true;
      try {
        const { user } = await session();
        const [updates, wishes] = await Promise.allSettled([server.subscriptions(), server.wishes()]);
        if (disposed) return;
        if (updates.status === 'fulfilled') {
          const photos = new Map<string,string>();
          for (const sub of updates.value.items) {
            if (sub.latest && sub.unreadCount) photos.set(sub.entityId, sub.latest.contributionId);
          }
          set(before => ({ ...before, photos }));
        }
        if (wishes.status === 'fulfilled') {
          const replies = wishes.value.items.filter(v => v.action.creatorUserId === user.userId && v.action.kind === 'WISH')
            .flatMap(v => v.replies.map(reply => ({
              replyId: reply.replyId, entityId: v.action.entityId, key: 'snap:letter:' + user.userId + ':' + reply.replyId, at: reply.createdAt,
            }))).sort((a,b) => b.at.localeCompare(a.at));
          const letter = replies.find(r => !localStorage.getItem(r.key));
          set(before => ({ ...before, letter }));
        }
      } catch { /* An unavailable inbox must never prevent a visit to the island. */ }
      finally { pending = false; }
    }
    void refresh();
    const timer = window.setInterval(refresh, 30000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      disposed = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [enabled]);
  return signals;
}

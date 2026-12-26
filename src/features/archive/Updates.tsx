import Link from 'next/link';
import { Bookmark, BookmarkCheck, ChevronRight } from 'lucide-react';
import { server } from '@/client/api';
import type { ArchiveSubscription } from '@/contracts/types';
import { dateText, Photo } from '@/ui/common';

export async function loadUpdates(): Promise<ArchiveSubscription[]> {
  const { items }: { items: ArchiveSubscription[] } = await server.subscriptions();
  return items.sort((a, b) => Number(b.unreadCount > 0) - Number(a.unreadCount > 0)
    || (b.latest?.createdAt ?? '').localeCompare(a.latest?.createdAt ?? ''));
}

export function PaperTab({ item: { latest, currentName, unreadCount, entityId } }: { item: ArchiveSubscription }) {
  const query = new URLSearchParams();
  if (latest) query.set('contribution', latest.contributionId);
  query.set('from', 'archive');
  return (
    <Link className="archiveSlip" data-new={unreadCount > 0} prefetch={false}
      href={'/e/' + encodeURIComponent(entityId) + '?' + query}>
      {latest ? <Photo src={latest.media.thumbUrl} /> : <BookmarkCheck />}
      <span>
        <strong>{currentName}</strong>
        {latest && <span>{latest.caption || latest.authorNickname + ' 留下了一张照片'}</span>}
        <small>
          {unreadCount > 0 ? <b>{unreadCount} 条未读</b> : '暂无新动态'}
          {latest && dateText(latest.createdAt)}
        </small>
      </span>
      {unreadCount > 0 ? <Bookmark fill="currentColor" /> : <ChevronRight size={18} />}
    </Link>
  );
}

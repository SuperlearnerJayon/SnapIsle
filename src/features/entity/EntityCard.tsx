'use client';
import { useCallback, useEffect, useState } from 'react';
import {
  ArrowUpRight,
  LockKeyhole,
  MapPin,
  Maximize2,
  Heart,
  Share2,
  ImagePlus,
  Send,
  ChevronRight,
  ArrowLeft,
} from 'lucide-react';
import Link from 'next/link';
import type { PersonalEntity, UpdateCollectionRequest } from '@/contracts/types';
import { usePathname } from 'next/navigation';
import { PhotoTimeline } from './PhotoTimeline';
import { DiscussionGroup, PrivateSticker } from './ArchiveTools';
import { useDetail } from './useDetail';
import './story.css';
import Squeeze, { ToyButton } from './Squeeze';
import { preview, api, server, message } from '@/client/api';
import { useResource } from '@/client/useResource';
import { dateText, Photo, Sheet, Loading } from '@/ui/common';
import type { EntityComment } from '@/contracts/types';
import { ModelControl, CollectionTools } from './PersonalTools';
import { LinkMemory } from './LinkMemory';
import './personal.css';
import { FlashPanel } from '../actions/Flash';
import { Wishes } from '../actions/Wishes';
import { ActionBoard } from '@/features/actions/ActionBoard';
export function EntityCard({
  item: initial,
  close,
  memoryId,
  fromBook = false,
}: {
  item: PersonalEntity;
  close: (changed: boolean, removed?: boolean) => void;
  memoryId?: string;
  fromBook?: boolean;
}) {
  const [zoom, setZoom] = useState(false),
    [toy, squeeze] = useState(false),
    [updated, setUpdated] = useState<PersonalEntity>(),
    [busy, wait] = useState(false),
    [failure, warn] = useState(''),
    [notice, notify] = useState('');
  const pathname = usePathname();
  const id = memoryId || initial.primaryMemoryId;
  const { data, error, reload } = useResource(
    useCallback(async () => {
      const res = await (await api()).memory(id);
      if (res.memory.personalEntityId !== initial.personalEntityId || res.memory.memoryId !== id)
        throw new Error('没有找到对应的照片');
      return res;
    }, [id, initial.personalEntityId]),
  );
  const item = updated ?? data?.personalEntity ?? initial;
  async function patch(body: UpdateCollectionRequest) {
    if (busy) return false;
    wait(true);
    warn('');
    notify('');
    try {
      const { personalEntity } = await (await api()).updateCollection(item.personalEntityId, body);
      setUpdated(personalEntity);
      if (body.privateName) notify('私名已保存。');
      else if (body.collected !== undefined) notify(body.collected ? '已加入收藏。' : '已取消收藏，相遇和公开副本都保留。');
      else notify(body.onIsland ? '已放上岛。' : '已从岛上收起，原来的位置会保留。');
      return true;
    } catch (e) {
      warn(message(e));
      return false;
    } finally {
      wait(false);
    }
  }
  async function link(entityId: string, key: string) {
    wait(true);
    warn('');
    notify('');
    try {
      const result = await server.link(item.personalEntityId, entityId, key);
      setUpdated(result.personalEntity);
      notify('已关联，照片仍然只对你可见。');
    } finally {
      wait(false);
    }
  }
  // 关闭时等到写入完成再刷新，避免旧的列表响应覆盖刚提交的操作。
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    if (closing && !busy) {
      setClosing(false);
      close(!!updated, updated?.onIsland === false);
    }
  }, [closing, busy, close, updated]);
  const memory = data?.memory;
  return (
    <Sheet title={item.privateName} close={() => busy ? setClosing(true) : close(!!updated, updated?.onIsland === false)}>
      {memory ? (
        <>
          <div className="privateFrame">
            {toy ? (
              <Squeeze memoryId={id} />
            ) : (
              <button
                className={'cover ' + (zoom ? 'zoom' : '')}
                aria-label="查看完整原片"
                onClick={() => setZoom(!zoom)}
              >
                <Photo src={memory.media.originalUrl} alt={item.privateName} />
                <Maximize2 size={18} />
              </button>
            )}
            {!preview && !toy && <ToyButton onClick={() => squeeze(true)} />}
          </div>
          <div className="cardText">
            {toy && (
              <button className="toyToggle" onClick={() => squeeze(false)}>
                看原片
              </button>
            )}
            <div className="meta">
              <LockKeyhole size={13} /> 我的原片 <span>·</span> {dateText(memory.takenAt)}
            </div>
            {memory.location && (
              <div className="meta">
                <MapPin size={14} />
                {memory.location.zoneLabel}
              </div>
            )}
            {memory.note && <p>{memory.note}</p>}
            <CollectionTools item={item} patch={patch} busy={busy} islandMemory={fromBook ? id : undefined} />
            {failure && <p role="alert">{failure}</p>}
            {notice && <p className="personalNotice" role="status">{notice}</p>}
            {item.entityId ? (
              <>
                <small>大家叫它「{item.publicCurrentName}」</small>
                <Link className="primary" href={'/e/' + encodeURIComponent(item.entityId) + (pathname === '/archive' ? '?from=archive' : '')}>
                  看看它的后来 <ArrowUpRight size={18} />
                </Link>
                {!preview && <ModelControl id={item.entityId} />}
              </>
            ) : preview ? (
              <small>仅自己可见 · 还没关联公共档案</small>
            ) : (
              <LinkMemory memory={memory} link={link} busy={busy} />
            )}
          </div>
        </>
      ) : (
        <Loading error={error} retry={reload} />
      )}
    </Sheet>
  );
}
type PageNavigation = {
  currentEntry: NavigationHistoryEntry | null;
  entries(): NavigationHistoryEntry[];
};

function EntityTop({ from, contribution }: { from: string | null; contribution: string | null }) {
  const pathname = from === 'archive' ? '/archive' : '/map';
  const fallback = from === 'archive' && contribution ? '/archive?tab=updates' : pathname;
  return (
    <header className="top">
      <Link className="circle" href={fallback} aria-label="返回" onNavigate={(event) => {
        // When opened from a book page, go back to its exact tab and query, including page ID.
        const nav = (window as Window & { navigation?: PageNavigation }).navigation;
        const previous = nav?.currentEntry && nav.entries()[nav.currentEntry.index - 1]?.url;
        if (previous && new URL(previous).origin === location.origin && new URL(previous).pathname === pathname) {
          event.preventDefault();
          window.history.back();
        }
      }}><ArrowLeft /></Link>
      <strong>实体档案</strong>
      <span className="topTag">{preview ? '本机样例' : '拍拍岛'}</span>
    </header>
  );
}

export function EntityDetail({ id, from, contribution }: {
  id: string;
  from: string | null;
  contribution: string | null;
}) {
  const { data, error, reload, selected, select } = useDetail(id, contribution);
  const [wallet, updateWallet] = useState(0);
  const [name, setName] = useState(''),
    [note, write] = useState(''),
    [shareMemory, setShareMemory] = useState(''),
    [share, showShare] = useState(false),
    [sending, wait] = useState(false),
    [msg, status] = useState(''),
    [large, zoom] = useState(''),
    [commentOpen, setCommentOpen] = useState(false),
    [commentDraft, setCommentDraft] = useState('');
  useEffect(() => {
    if (!msg || share) return;
    const timer = setTimeout(() => status(''), 4500);
    return () => clearTimeout(timer);
  }, [msg, share]);
  if (!data)
    return (
      <main className="page">
        <EntityTop from={from} contribution={contribution} />
        <Loading error={error} retry={reload} />
      </main>
    );
  const e = data.entity;
  const viewer = data.viewerPersonal;
  async function vote(existing?: string, remove = false) {
    if (!existing && !name.trim()) return;
    wait(true);
    status('');
    try {
      await (
        await api()
      ).vote(
        id,
        remove ? {} : existing ? { nameId: existing } : { newName: name.trim() },
      );
      setName('');
      reload();
      status('名字记下啦');
    } catch (x) {
      status(message(x));
    } finally {
      wait(false);
    }
  }
  async function publish() {
    wait(true);
    status('');
    try {
      const { contribution } = await (await api()).publish(id, { memoryId: shareMemory, caption: note.trim() });
      await reload();
      select(contribution.contributionId);
      showShare(false);
      write('');
      setShareMemory('');
      status('这张照片已公开到档案');
    } catch (x) {
      status(message(x));
    } finally {
      wait(false);
    }
  }
  async function revoke(contributionId: string) {
    if (!window.confirm('撤回这张公开照片？你的私人原片仍会保留。')) return;
    wait(true);
    try {
      await (await api()).revoke(contributionId);
      if (selected === contributionId) select(null);
      await reload();
      status('照片已从公共档案撤回');
    } catch (x) {
      status(message(x));
    } finally {
      wait(false);
    }
  }
  async function submitComment() {
    if (!commentDraft.trim()) return;
    wait(true);
    status('');
    try {
      await (await api()).comment(id, commentDraft.trim());
      setCommentDraft('');
      setCommentOpen(false);
      reload();
      status('这句话留在档案里了。');
    } catch (x) {
      status(message(x));
    } finally {
      wait(false);
    }
  }
  return (
    <main className="page entityPage">
      <EntityTop from={from} contribution={contribution} />
      {error && <button className="textBtn" onClick={reload}>更新失败，点此重新读取档案</button>}
      <header className="storyTitle">
        <div>
          <h1>{e.currentName}</h1>
          <span><Heart size={14} /> {e.keeperCount} 个偏爱</span>
        </div>
        <Link href={'/map?entity=' + encodeURIComponent(id)}>
          <MapPin size={15} /> {e.publicLocation.zoneLabel} · 在地图上看 <ChevronRight size={14} />
        </Link>
      </header>
      <PhotoTimeline detail={data} selected={selected} select={select} />
      <section className="storyIdentity">
        <small>公共档案 · {dateText(e.createdAt)} 建档 · {e.publicPhotoCount} 张照片</small>
        <p>{e.summary}</p>
        <div>
          <Link className="textBtn" href={'/capture?entity=' + encodeURIComponent(id)}>
            <ImagePlus size={16} />拍下它
          </Link>
        </div>
      </section>
      {!preview && <PrivateSticker entity={e} refreshBalance={() => updateWallet((v) => v + 1)} />}
      {viewer && (
        <section className="my-memory">
          <Photo src={viewer.memories[0]?.media.thumbUrl || viewer.personalEntity.coverMedia.thumbUrl} />
          <div>
            <span className="meta">
              <LockKeyhole size={13} />
              只对你可见
            </span>
            <b>你叫它「{viewer.personalEntity.privateName}」</b>
            <small>你的遇见也留在这里</small>
          </div>
          <Link
            href={viewer.personalEntity.onIsland
              ? '/?' + new URLSearchParams({ open: viewer.personalEntity.personalEntityId })
              : '/me?' + new URLSearchParams({ memory: viewer.personalEntity.primaryMemoryId })}
            aria-label={viewer.personalEntity.onIsland ? '在我的岛上打开' : '查看相遇记录'}
          >
            <ChevronRight />
          </Link>
        </section>
      )}
      {viewer && (
        <>
          <section className="timelineHead">
            <h2>我的原片 <em>{viewer.memories.length}</em></h2>
            {viewer.memories.some((m) => !m.activeContributionId) && (
              <button className="basic" onClick={() => {
                status('');
                write('');
                setShareMemory(viewer.memories.find((m) => !m.activeContributionId)!.memoryId);
                showShare(true);
              }}>
                <ImagePlus size={17} />分享一张
              </button>
            )}
          </section>
          <section className="timeline">
            {viewer.memories.map((memory) => {
              const published = memory.activeContributionId;
              return (
                <article className="memoryCard" key={memory.memoryId}>
                  <button className="memoryPhoto" aria-label="放大我的原片" onClick={() => zoom(memory.media.originalUrl)}>
                    <Photo src={memory.media.thumbUrl} />
                    <span><Maximize2 size={16} /></span>
                  </button>
                  <div className="memoryCopy">
                    <span className="meta">{dateText(memory.takenAt)} · {published ? '已公开副本，备注私密' : '只对你可见'}</span>
                    {memory.note && <p>{memory.note}</p>}
                    {published ? (
                      <button className="textBtn" disabled={sending} onClick={() => revoke(published)}>
                        撤回这张公开照片
                      </button>
                    ) : (
                      <button className="textBtn" onClick={() => {
                        status('');
                        write('');
                        setShareMemory(memory.memoryId);
                        showShare(true);
                      }}><Share2 size={14} />选中这张，分享给大家</button>
                    )}
                  </div>
                </article>
              );
            })}
          </section>
        </>
      )}
      {!preview && <FlashPanel id={id} name={e.currentName} />}
      <section className="entityLove">
        <span className="eyebrow">我也很在意它</span>
        <h2>给它留个称呼</h2>
        <div className="loveInput">
          <input
            maxLength={32}
            placeholder="你会怎么叫它？"
            aria-label="新名字"
            value={name}
            onChange={(x) => setName(x.target.value)}
          />
          <button className="primary" disabled={!name.trim() || sending} onClick={() => vote()}>
            <Heart size={17} />
            送一颗心
          </button>
        </div>
        {data.names.length > 0 && (
          <div className="nameList">
            {data.names.map((n) => (
              <button
                className="nameChoice"
                aria-pressed={n.viewerVoted}
                disabled={sending}
                onClick={() => vote(n.nameId, n.viewerVoted)}
                key={n.nameId}
              >
                {n.viewerVoted ? '♥ ' : '♡ '}
                {n.name} · {n.totalLikes}
              </button>
            ))}
          </div>
        )}
      </section>
      {preview ? (
        <ActionBoard entityId={id} name={e.currentName} />
      ) : (
        <Wishes key={wallet} entityId={id} name={e.currentName} />
      )}
      <DiscussionGroup entity={e} offerEditor={!preview && data.canEditQqGroup} refresh={reload} />
      <section className="discussion">
        <span className="eyebrow">留下的几句话</span>
        {data.comments.length ? (
          data.comments.map((c) => <Comment key={c.commentId} comment={c} />)
        ) : (
          <p>暂时没有留言。喜欢同一件东西的人，或许会慢慢在这里相遇。</p>
        )}
        {commentOpen ? (
          <div className="commentComposer">
            <textarea
              maxLength={240}
              autoFocus
              aria-label="留句话"
              value={commentDraft}
              onChange={(e) => setCommentDraft(e.target.value)}
              placeholder="对同样在意它的人说一句"
            />
            <div>
              <button className="basic" onClick={() => setCommentOpen(false)}>
                先不说
              </button>
              <button className="primary" disabled={!commentDraft.trim() || sending} onClick={submitComment}>
                <Send size={15} />
                留下这句话
              </button>
            </div>
          </div>
        ) : (
          <button className="basic" onClick={() => setCommentOpen(true)}>
            <Send />
            写一句
          </button>
        )}
      </section>
      {msg && (
        <p className="notice" role="status">
          {msg}
        </p>
      )}
      {share && (
        <Sheet title="分享照片" close={() => showShare(false)}>
          <div className="cardText">
            {msg && <small role="alert">{msg}</small>}
            <h2>把这一刻放进它的后来？</h2>
            <p>你的私人原片会继续留在自己的记忆里，分享会创建可单独撤回的公开副本。</p>
            {viewer?.memories.map((m) => (
              <button
                key={m.memoryId}
                className={'sharePick ' + (m.memoryId === shareMemory ? 'selected' : '')}
                disabled={!!m.activeContributionId || sending}
                onClick={() => setShareMemory(m.memoryId)}
              >
                <Photo src={m.media.thumbUrl} />
                <span>
                  {dateText(m.takenAt)}
                  {m.note && <small>{m.note}</small>}
                </span>
                {m.activeContributionId && <small>已公开</small>}
              </button>
            ))}
            <textarea
              value={note}
              maxLength={240}
              onChange={(x) => write(x.target.value)}
              placeholder="给看到它的人留一句话"
            />
            <button
              className="primary"
              disabled={
                sending ||
                !viewer?.memories.some((m) => m.memoryId === shareMemory && !m.activeContributionId)
              }
              onClick={publish}
            >
              确认分享照片
            </button>
          </div>
        </Sheet>
      )}
      {large && (
        <Sheet title="查看照片" close={() => zoom('')}>
          <Photo className="expanded" src={large} />
        </Sheet>
      )}
    </main>
  );
}
function Comment({ comment }: { comment: EntityComment }) {
  return (
    <article className="comment">
      <span>{comment.authorNickname.slice(0, 1)}</span>
      <div>
        <b>{comment.authorNickname}</b>
        <p>{comment.body}</p>
      </div>
    </article>
  );
}

'use client';
import { useCallback, useState } from 'react';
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
  Users,
} from 'lucide-react';
import Link from 'next/link';
import type { PersonalEntity } from '@/contracts/types';
import Squeeze from './Squeeze';
import { preview, api } from '@/client/api';
import { useResource } from '@/client/useResource';
import { dateText, Photo, Sheet, Loading, Top } from '@/ui/common';
import { message } from '@/client/api';
import type { EntityComment } from '@/contracts/types';
import { ModelControl, LinkMemory } from './PersonalTools';
import { FlashPanel } from '../actions/Flash';
import { Wishes } from '../actions/Wishes';
import { ActionBoard } from '@/features/actions/ActionBoard';
export function EntityCard({
  item,
  close,
  memoryId,
}: {
  item: PersonalEntity;
  close: () => void;
  memoryId?: string;
}) {
  const [zoom, setZoom] = useState(false),
    [toy, squeeze] = useState(false);
  const id = memoryId || item.primaryMemoryId;
  const { data, error, reload } = useResource(
    useCallback(async () => {
      const res = await (await api()).memory(id);
      if (res.memory.personalEntityId !== item.personalEntityId || res.memory.memoryId !== id)
        throw new Error('没有找到对应的照片');
      return res.memory;
    }, [id, item.personalEntityId]),
  );
  return (
    <Sheet title={item.privateName} close={close}>
      {data ? (
        <>
          {toy ? (
            <Squeeze id={id} />
          ) : (
            <button
              className={'cover ' + (zoom ? 'zoom' : '')}
              aria-label="查看完整原片"
              onClick={() => setZoom(!zoom)}
            >
              <Photo src={data.media.originalUrl} alt={item.privateName} />
              <Maximize2 size={18} />
            </button>
          )}
          <div className="cardText">
            {!preview && (
              <button className="toyToggle" onClick={() => squeeze(!toy)}>
                {toy ? '看原片' : '捏捏乐'}
              </button>
            )}
            <div className="meta">
              <LockKeyhole size={13} /> 我的原片 <span>·</span> {dateText(data.takenAt)}
            </div>
            <h2>{item.privateName}</h2>
            {data.location && (
              <div className="meta">
                <MapPin size={14} />
                {data.location.zoneLabel}
              </div>
            )}
            {data.note && <p>{data.note}</p>}
            {item.entityId ? (
              <Link className="primary" href={'/e/' + encodeURIComponent(item.entityId)}>
                看看它的后来 <ArrowUpRight size={18} />
              </Link>
            ) : preview ? (
              <small>只在我的岛上 · 还没关联公共档案</small>
            ) : (
              <LinkMemory item={item} />
            )}
            {!preview && item.entityId && <ModelControl id={item.entityId} />}
          </div>
        </>
      ) : (
        <Loading error={error} retry={reload} />
      )}
    </Sheet>
  );
}
export function EntityDetail({ id }: { id: string }) {
  const { data, error, reload } = useResource(useCallback(() => api().then((a) => a.detail(id)), [id]));
  const [name, setName] = useState(''),
    [note, write] = useState(''),
    [shareMemory, setShareMemory] = useState(''),
    [share, showShare] = useState(false),
    [sending, wait] = useState(false),
    [msg, status] = useState(''),
    [large, zoom] = useState(''),
    [commentOpen, setCommentOpen] = useState(false),
    [commentDraft, setCommentDraft] = useState('');
  if (!data)
    return (
      <main className="page">
        <Loading error={error} retry={reload} />
      </main>
    );
  const e = data.entity,
    viewer = data.viewerPersonal,
    photos = [
      ...(viewer?.memories.map((m) => ({
        key: m.memoryId,
        photo: m.media.originalUrl,
        title: m.note || '我的照片',
        date: m.takenAt,
        owner: '我',
        mine: true,
        contributionId: m.activeContributionId,
      })) ?? []),
      ...data.contributions
        .filter(
          (c) =>
            c.status === 'ACTIVE' &&
            !viewer?.memories.some((m) => m.activeContributionId === c.contributionId),
        )
        .map((c) => ({
          key: c.contributionId,
          photo: c.media.originalUrl,
          title: c.caption || '有人也记下了它',
          date: c.takenAt,
          owner: c.authorNickname,
          mine: false,
          contributionId: c.contributionId,
        })),
    ].sort((a, b) => a.date.localeCompare(b.date));
  async function vote(existing?: string, remove = false) {
    if (!existing && !name.trim()) return;
    wait(true);
    status('');
    try {
      await (
        await api()
      ).vote(
        id,
        remove ? {} : existing ? { nameId: existing } : { newName: name.trim(), nameSource: 'ASSISTED' },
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
      await (await api()).publish(id, { memoryId: shareMemory, caption: note.trim() });
      showShare(false);
      write('');
      setShareMemory('');
      reload();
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
      reload();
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
      <Top title="实体档案" back="/map" />
      <section className="entityHero">
        {e.coverMedia && <Photo src={e.coverMedia.originalUrl} alt={e.currentName} />}
        <div className="entityOverlay">
          <span>现实中的一件事 · {e.publicLocation.zoneLabel}</span>
          <h1>{e.currentName}</h1>
          <p>{e.summary}</p>
          <div>
            <span>
              <Heart size={15} />
              {e.keeperCount} 个偏爱
            </span>
            <span>
              <ImagePlus size={15} />
              {e.publicPhotoCount} 张后来
            </span>
          </div>
        </div>
      </section>
      <section className="identity">
        <span className="eyebrow">它的身份证</span>
        <div>
          <b>{e.currentName}</b>
          <small>
            {e.publicLocation.zoneLabel} · 实体 {e.entityId}
          </small>
        </div>
        <Link href={'/map?entity=' + encodeURIComponent(id)} className="basic identityMap">
          <MapPin size={16} />
          在地图上看
        </Link>
      </section>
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
            href={'/?' + new URLSearchParams({ open: viewer.personalEntity.personalEntityId })}
            aria-label="在我的岛上打开"
          >
            <ChevronRight />
          </Link>
        </section>
      )}
      <section className="timelineHead">
        <div>
          <span className="eyebrow">时间在这里经过</span>
          <h2>
            它的后来 <em>{photos.length}</em>
          </h2>
        </div>
        {viewer?.memories.some((m) => !m.activeContributionId) ? (
          <button
            className="basic"
            onClick={() => {
              status('');
              setShareMemory(viewer.memories.find((m) => !m.activeContributionId)!.memoryId);
              showShare(true);
            }}
          >
            <ImagePlus size={17} />
            分享一张
          </button>
        ) : (
          <Link className="basic" href={'/capture?entity=' + encodeURIComponent(id)}>
            拍下它
          </Link>
        )}
      </section>
      {photos.length ? (
        <section className="timeline">
          {photos.map((p, i) => (
            <article className="memoryCard" key={p.key}>
              <div className="memoryRail">
                <i />
                <small>{new Date(p.date).getFullYear()}</small>
              </div>
              <button className="memoryPhoto" onClick={() => zoom(p.photo)}>
                <Photo src={p.photo} alt={p.title} />
                <span>
                  <Maximize2 size={16} />
                </span>
              </button>
              <div className="memoryCopy">
                <span className="meta">
                  {dateText(p.date)} · {p.owner}
                  {p.mine ? (p.contributionId ? ' · 已分享照片，备注私密' : ' · 只对你可见') : ''}
                </span>
                <p>{p.title}</p>
                {p.mine && !p.contributionId && (
                  <button
                    className="textBtn"
                    onClick={() => {
                      write('');
                      setShareMemory(p.key);
                      showShare(true);
                    }}
                  >
                    <Share2 size={14} />
                    选中这张，分享给大家
                  </button>
                )}
                {p.mine && p.contributionId && (
                  <button className="textBtn" disabled={sending} onClick={() => revoke(p.contributionId!)}>
                    撤回这张公开照片
                  </button>
                )}
              </div>
            </article>
          ))}
        </section>
      ) : (
        <div className="emptyStory">
          <span>
            <Heart />
          </span>
          <p>这里还没有公开的后来。</p>
          <small>你可以自己先留下一页，之后再决定要不要分享。</small>
          <Link className="basic" href={'/capture?entity=' + encodeURIComponent(id)}>
            留一页
          </Link>
        </div>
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
            {data.names.slice(0, 6).map((n) => (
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
        <Wishes entityId={id} name={e.currentName} />
      )}
      {e.qqGroupNumber && (
        <button
          className="basic"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(e.qqGroupNumber!);
              status('群号已复制');
            } catch {
              status('请手动复制群号');
            }
          }}
        >
          <Users />
          复制实体讨论群号 {e.qqGroupNumber}
        </button>
      )}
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

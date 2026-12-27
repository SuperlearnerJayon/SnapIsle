'use client';
import { StoryComments } from './StoryComments';

import { useEffect, useState } from 'react';
import {
  LockKeyhole, MapPin,
  Maximize2,
  Heart,
  ImagePlus,
  ChevronRight,
} from 'lucide-react';
import Link from 'next/link';
import type { PersonalEntity, UpdateCollectionRequest } from '@/contracts/types';
import { useSearchParams } from 'next/navigation';
import { PhotoTimeline, Subscription } from './PhotoTimeline';
import { DiscussionGroup } from './ArchiveTools';
import { useDetail } from './useDetail';
import './story.css';
import { api, message } from '@/client/api';
import { dateText, Photo, Sheet, Loading } from '@/ui/common';
import type { EntityName } from '@/contracts/types';
import { ModelControl, CollectionTools } from './PersonalTools';
import { StoryTop, PhotoLight } from './StoryTop';
import './personal.css';
import './album.css';
import { Wishes } from '../actions/Wishes';
export function EntityDetail({ id, from, contribution, inline = false, update }: { update?: (item: PersonalEntity) => void;
  inline?: boolean;
  id: string;
  from: string | null;
  contribution: string | null;
}) {
  const { data, error, reload, selected, select } = useDetail(id, contribution);
  const params = useSearchParams();
  const memoryId = params.get('memory');
  const Root = inline ? 'section' : 'main';
  const [naming, nominate] = useState(false);
  const [name, setName] = useState(''),
    [note, write] = useState(''),
    [shareMemory, setShareMemory] = useState(''),
    [share, showShare] = useState(false),
    [sending, wait] = useState(false),
    [msg, status] = useState(''),
    [large, zoom] = useState('');
  useEffect(() => {
    if (!msg || share) return;
    const timer = setTimeout(() => status(''), msg.length > 14 ? 4500 : 2300);
    return () => clearTimeout(timer);
  }, [msg, share]);
  useEffect(() => {
    if (!data || inline) return;
    const target = memoryId && from !== 'capture' ? 'personal' : null;
    if (target) document.getElementById(target)?.scrollIntoView({ block: 'start' });
  }, [!!data, params, inline, from, memoryId]);
  if (!data)
    return (
      <Root className="page">
        {!inline && <StoryTop from={from} contribution={contribution} />}
        <Loading error={error} retry={reload} />
      </Root>
    );
  const e = data.entity;
  const activePhoto = data.contributions.find(c => c.contributionId === selected && c.status === 'ACTIVE');
  function toPhoto() {
    if (inline) document.getElementById('storyStart')?.scrollIntoView();
    else window.scrollTo({ top: 0 });
  }
  const viewer = data.viewerPersonal;
  const nextVote = data.nextVoteAt;
  const supported = data.names.find(n => n.viewerVoted);
  const voteDate = nextVote && new Date(nextVote).toLocaleString('zh-CN', {
    month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
  });
  const memories = viewer ? [...viewer.memories].sort((a, b) => Number(b.memoryId === memoryId) - Number(a.memoryId === memoryId)) : [];
  function choice(n: EntityName) {
    return <button className="nameChoice" aria-pressed={n.viewerVoted} disabled={sending || !!nextVote}
      onClick={() => vote(n.nameId)} key={n.nameId}>
      <Heart size={15} fill={n.viewerVoted ? 'currentColor' : 'none'} /><span title={n.name}>{n.name}</span><b>{n.totalLikes}</b>
    </button>;
  }
  async function patch(body: UpdateCollectionRequest) {
    if (sending || !viewer) return false;
    wait(true);
    try {
      const result = await (await api()).updateCollection(viewer.personalEntity.personalEntityId, body);
      update?.(result.personalEntity);
      await reload();
      return true;
    } catch (e) { status(message(e)); return false; }
    finally { wait(false); }
  }
  async function vote(existing?: string, remove = false) {
    if (sending || (!remove && (nextVote || (!existing && !name.trim())))) return;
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
      nominate(false);
      await reload();
      status(remove ? '收回了这颗心' : '名字记下啦');
    } catch (x) {
      if (x instanceof Error && 'code' in x && x.code === 'VOTE_COOLDOWN') await reload();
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
      toPhoto();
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
  return (
    <Root className="page entityPage sharedJournal" id="storyStart">
      {!inline && <StoryTop from={from} contribution={contribution} />}
      {!inline && <PhotoLight url={activePhoto?.media.thumbUrl} />}
      {error && <button className="textBtn" onClick={reload}>重新加载档案</button>}
      <div className="journalSpread">
      <div className="journalLeft">
      <PhotoTimeline detail={data} selected={selected} select={select} />
      <div className="photoColophon">
        <Link href={'/map?entity=' + encodeURIComponent(id)}>
          <MapPin size={15} />{e.publicLocation.zoneLabel}<ChevronRight size={14} />
        </Link>
        <Subscription id={id} revision={e.updatedAt}
          displayed={data.contributions.find(c => c.contributionId === selected && c.authorUserId !== viewer?.personalEntity.ownerUserId)?.contributionId}
          show={photo => { select(photo); toPhoto(); }} />
      </div>
      </div>
      <div className="journalRight">
      <header className="storyTitle">
        <div>
          <h1><button aria-label={'给' + e.currentName + '起新名或投票'} onClick={() => { status(''); nominate(true); }}>
            {e.currentName}<ChevronRight size={17}/>
          </button></h1>
          <span><Heart size={14} fill="currentColor" />{e.keeperCount} 人收藏</span>
        </div>
      </header>
      {naming && <Sheet title="大家怎么叫它" close={() => nominate(false)}>
        <div className="cardText titleEditor">
          <h2>{nextVote ? '大家怎么叫它' : '你叫它什么？'}</h2>
          {!nextVote && <div className="loveInput">
            <input autoFocus maxLength={32} placeholder="给它起个名字" aria-label="新名字" value={name} onChange={x => setName(x.target.value)} />
            <button className="primary" disabled={!name.trim() || sending} onClick={() => vote()}><Heart size={17} />投票</button>
          </div>}
          <small>每个档案每 7 天可投一次，撤回不重置时间。{nextVote ? `${voteDate} 后可以再投。` : '可支持原名，也可换票。'}</small>
          {data.names.length > 0 && <>{!nextVote && <h3>全部名字</h3>}<div className="moreNames">{data.names.map(choice)}</div></>}
          {supported && <div className="voteTime">
            <small>已支持「{supported.name}」</small>
            <button className="textBtn" disabled={sending} onClick={() => vote(undefined, true)}>收回爱心</button>
          </div>}
          {msg && <p role="alert">{msg}</p>}
        </div>
      </Sheet>}

      <div className="notebook">
        <div className="chapterBody">
      <StoryComments key={id} id={id} comments={data.comments} reload={reload}/>
      <Wishes key={id} entityId={id} name={e.currentName}
        initialReply={params.get('chapter') === 'wishes' ? params.get('reply') ?? '' : undefined}/>
      <ModelControl update={update} entity={e} item={viewer?.personalEntity} reload={reload} />
      <details className="storyOrigins">
        <summary>它的来历与曾用名</summary>
      <DiscussionGroup entity={e} offerEditor={data.canEditQqGroup} refresh={reload} />
        <section className="storyIdentity">
        <h2>建档于 {dateText(e.createdAt)}</h2>
        <p>{e.summary}</p>
        {data.crownHistory.length > 0 && <ol className="oldNames" aria-label="大名变迁">
          {data.crownHistory.map(c => <li key={c.crownedAt + c.nameId}>
            <time>{dateText(c.crownedAt)}</time><b>{c.name}</b>
          </li>)}
        </ol>}
        </section>
      </details>
      {viewer && <details className="privateSettings" id="personal" open={!!memoryId}>
        <summary className="privateSectionTitle"><LockKeyhole size={15}/> 我的相遇 <small>仅自己可见</small><ChevronRight size={15}/></summary>
        <CollectionTools item={viewer.personalEntity} patch={patch} busy={sending} />
        {!!memories.length && <>
              <section className="timelineHead">
                <h2>我的原片 <em>{viewer.memories.length}</em></h2>
                {viewer.memories.some((m) => !m.activeContributionId) && (
                  <button className="basic" onClick={() => {
                    status('');
                    write('');
                    setShareMemory(memories.find((m) => !m.activeContributionId)!.memoryId);
                    showShare(true);
                  }}>
                    <ImagePlus size={17} />分享一张
                  </button>
                )}
              </section>
              <section className="timeline">
                {memories.map((memory) => {
                  const published = memory.activeContributionId;
                  return (
                    <article className="memoryCard" key={memory.memoryId}>
                      <button className="memoryPhoto" aria-label="放大我的原片" onClick={() => zoom(memory.media.originalUrl)}>
                        <Photo src={memory.media.thumbUrl} />
                        <span><Maximize2 size={16} /></span>
                      </button>
                      <div className="memoryCopy">
                        <span className="meta">{dateText(memory.takenAt)} · {published ? '已公开副本，备注私密' : '仅自己可见'}</span>
                        {memory.note && <p>{memory.note}</p>}
                        {published && <button className="textBtn" disabled={sending} onClick={() => revoke(published)}>
                          撤回这张公开照片
                        </button>}
                      </div>
                    </article>
                  );
                })}
              </section>
            </>}
      </details>}
        </div>
      </div>
      </div>
      </div>
      {msg && !share && !naming && (
        <p className="notice" role="status">
          {msg}
        </p>
      )}
      {share && (
        <Sheet title="分享照片" close={() => showShare(false)}>
          <div className="cardText">
            {msg && <small role="alert">{msg}</small>}
            <h2>公开这张照片？</h2>
            <p>公开的是整张照片，包括背景。你的爱称和备注不会公开，副本随时可以撤回。</p>
            {viewer?.memories.map((m) => (
              <button
                key={m.memoryId}
                className={'sharePick ' + (m.memoryId === shareMemory ? 'selected' : '')}
                disabled={!!m.activeContributionId || sending}
                onClick={() => setShareMemory(m.memoryId)}
              >
                <Photo src={m.media.originalUrl} />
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
    </Root>
  );
}

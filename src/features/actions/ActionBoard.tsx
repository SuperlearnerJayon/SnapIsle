'use client';
import { useEffect, useState } from 'react';
import { CalendarClock, Coins, Gift, Heart, Users, Plus, Check, ArrowRight } from 'lucide-react';
import type { ActionKind, ActionStatus, EntityAction } from '@/contracts/types';
import { preview } from '@/client/api';
import { Sheet } from '@/ui/common';
type Draft = {
  kind: ActionKind;
  title: string;
  description: string;
  coinAmount: number;
  targetThreshold: number;
};
const labels: Record<ActionKind, string> = { FLASH_MEET: '闪聚', WISH: '心愿委托', CROWDFUND: '一起筹' };
const icons = { FLASH_MEET: CalendarClock, WISH: Heart, CROWDFUND: Gift };
const initial = (entityId: string): EntityAction[] =>
  entityId === 'E17'
    ? [
        {
          actionId: 'flash-E17',
          entityId,
          kind: 'FLASH_MEET',
          creatorUserId: 'U_BETA',
          creatorNickname: '小周',
          title: '周六去给南门猫搭个挡雨窝',
          description: '周六下午三点，带点旧纸箱和胶带。够 5 个人就开始。',
          status: 'OPEN',
          coinAmount: 2,
          currentProgress: 3,
          targetThreshold: 5,
          expiresAt: new Date(Date.now() + 36e5 * 28).toISOString(),
          createdAt: new Date(Date.now() - 36e5 * 4).toISOString(),
        },
      ]
    : [];
export function ActionBoard({ entityId, name }: { entityId: string; name: string }) {
  const [actions, setActions] = useState<EntityAction[]>([]),
    [coins, balance] = useState(24),
    [ready, loaded] = useState(false),
    [create, showCreate] = useState(false),
    [kind, choose] = useState<ActionKind>('FLASH_MEET'),
    [title, setTitle] = useState(''),
    [description, setDescription] = useState(''),
    [amount, setAmount] = useState(2),
    [target, setTarget] = useState(5),
    [toast, notify] = useState('');
  const key = 'snap:actions:' + entityId;
  useEffect(() => {
    if (!preview) {
      loaded(true);
      return;
    }
    try {
      const stored = localStorage.getItem(key);
      if (stored) {
        const parsed = JSON.parse(stored);
        setActions(parsed.actions);
        balance(parsed.coins);
      } else {
        const seed = initial(entityId);
        setActions(seed);
        localStorage.setItem(key, JSON.stringify({ actions: seed, coins: 24 }));
      }
    } catch {
      setActions(initial(entityId));
    }
    loaded(true);
  }, [entityId, key]);
  function persist(next: EntityAction[], left = coins) {
    setActions(next);
    balance(left);
    if (preview) localStorage.setItem(key, JSON.stringify({ actions: next, coins: left }));
  }
  function join(a: EntityAction) {
    if (a.status !== 'OPEN') return;
    const cost = a.kind === 'FLASH_MEET' ? a.coinAmount : a.kind === 'CROWDFUND' ? 5 : 0;
    if (coins < cost) {
      notify('Coins 不够啦，先看看别的活动。');
      return;
    }
    const amount = a.kind === 'CROWDFUND' ? 5 : 1,
      progress = a.currentProgress + amount,
      next = actions.map((x) =>
        x.actionId !== a.actionId
          ? x
          : {
              ...x,
              currentProgress: progress,
              status:
                progress >= x.targetThreshold ? ('IN_PROGRESS' as ActionStatus) : ('OPEN' as ActionStatus),
            },
      );
    persist(next, coins - cost);
    notify(
      a.kind === 'FLASH_MEET' && next.find((x) => x.actionId === a.actionId)?.status === 'IN_PROGRESS'
        ? '人够啦，组局开始！'
        : a.kind === 'WISH'
          ? '你接下了这份小委托。'
          : a.kind === 'CROWDFUND'
            ? '已支持 5 Coins，心意放进去了。'
            : '你也报名啦。',
    );
  }
  function publish() {
    if (!title.trim()) return;
    if (kind === 'WISH' && coins < amount) {
      notify('Coins 不够啦，先看看别的活动。');
      return;
    }
    const now = new Date().toISOString(),
      action: EntityAction = {
        actionId: crypto.randomUUID(),
        entityId,
        kind,
        creatorUserId: 'U_ALPHA',
        creatorNickname: '我',
        title: title.trim(),
        description: description.trim(),
        status: 'OPEN',
        coinAmount: amount,
        currentProgress: kind === 'CROWDFUND' ? 0 : 0,
        targetThreshold: kind === 'WISH' ? 1 : target,
        expiresAt: null,
        createdAt: now,
      };
    persist([action, ...actions], kind === 'WISH' ? coins - amount : coins);
    showCreate(false);
    setTitle('');
    setDescription('');
    notify('这场围绕它的活动已经挂出来啦。');
  }
  const displayed = actions;
  return (
    <section className="entityCommunity">
      <div className="actionsHeading">
        <div>
          <span className="eyebrow">围绕它发生</span>
          <h2>一起做点什么</h2>
        </div>
        <span className="coinPill">
          <Coins size={14} />
          {coins} Coins
        </span>
      </div>
      <div className="actionFilters">
        {(['FLASH_MEET', 'WISH', 'CROWDFUND'] as ActionKind[]).map((k) => {
          const I = icons[k];
          return (
            <button
              key={k}
              onClick={() => {
                choose(k);
                showCreate(true);
              }}
            >
              <I />
              {labels[k]}
              <Plus size={13} />
            </button>
          );
        })}
      </div>
      {displayed.length ? (
        <div className="actionList">
          {displayed.map((a) => {
            const I = icons[a.kind],
              full =
                a.kind === 'FLASH_MEET'
                  ? a.currentProgress + '/' + a.targetThreshold
                  : a.kind === 'CROWDFUND'
                    ? a.currentProgress + ' / ' + a.targetThreshold + ' Coins'
                    : a.coinAmount + ' Coins 报酬';
            return (
              <article className="actionCard" key={a.actionId}>
                <div className="actionIcon">
                  <I size={18} />
                </div>
                <div className="actionBody">
                  <div className="actionMeta">
                    {labels[a.kind]} <span>·</span>{' '}
                    {a.status === 'OPEN' ? '等你加入' : a.kind === 'FLASH_MEET' ? '已经开始' : '已达目标'}
                  </div>
                  <b>{a.title}</b>
                  {a.description && <p>{a.description}</p>}
                  <div className="progressLine">
                    <span>{full}</span>
                    <i>
                      <b
                        style={{
                          width: Math.min(100, (a.currentProgress / a.targetThreshold) * 100) + '%',
                        }}
                      />
                    </i>
                    {a.status === 'IN_PROGRESS' ? (
                      <span className="readyTag">
                        <Check size={12} />
                        已成局
                      </span>
                    ) : (
                      <button onClick={() => join(a)} disabled={!preview}>
                        {a.kind === 'CROWDFUND' ? '支持 5 Coins' : '我也想'} <ArrowRight size={14} />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="actionEmpty">
          还没有围绕它发起的活动。
          <button onClick={() => showCreate(true)}>
            发起第一场 <ArrowRight size={14} />
          </button>
        </div>
      )}
      {!preview && (
        <p className="meta">
          <Coins size={14} />
          活动操作会在服务端接口接通后开放。
        </p>
      )}
      {toast && (
        <button className="actionToast" role="status" onClick={() => notify('')}>
          {toast}　×
        </button>
      )}
      {create && (
        <Sheet title="围绕实体发起活动" close={() => showCreate(false)}>
          <div className="cardText">
            <span className="eyebrow">关于「{name}」</span>
            <h2>发起一场{labels[kind]}</h2>
            <div className="createKinds">
              {(['FLASH_MEET', 'WISH', 'CROWDFUND'] as ActionKind[]).map((k) => {
                const I = icons[k];
                return (
                  <button className={kind === k ? 'selected' : ''} key={k} onClick={() => choose(k)}>
                    <I />
                    {labels[k]}
                  </button>
                );
              })}
            </div>
            <label className="formLabel">
              说说要做什么
              <input
                maxLength={60}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={kind === 'FLASH_MEET' ? '周末来看看它' : '给它做一件小事'}
              />
            </label>
            <label className="formLabel">
              活动描述
              <textarea
                maxLength={300}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="时间、地点和希望大家带什么"
              />
            </label>
            <label className="formLabel">
              {kind === 'FLASH_MEET' ? '成局人数' : kind === 'CROWDFUND' ? '目标 Coins' : '完成奖励'}
              <input
                type="number"
                min={kind === 'WISH' ? 1 : 2}
                max={kind === 'CROWDFUND' ? 1000 : 30}
                value={kind === 'WISH' ? amount : target}
                onChange={(e) =>
                  kind === 'WISH' ? setAmount(+e.target.value) : setTarget(+e.target.value)
                }
              />
            </label>
            <p className="meta">
              {kind === 'FLASH_MEET'
                ? '每位参加者消耗 ' + amount + ' Coins，人数达标后成局。'
                : kind === 'WISH'
                  ? '完成任务并验收后，从冻结的 ' + amount + ' Coins 中结算报酬。'
                  : '达到目标后再讨论实体周边，当前只展示意向。'}
            </p>
            <button
              className="primary"
              disabled={!preview || !title.trim() || (kind === 'WISH' && coins < amount)}
              onClick={publish}
            >
              发布到「{name}」的档案
            </button>
          </div>
        </Sheet>
      )}
    </section>
  );
}

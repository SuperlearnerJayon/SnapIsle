import { Gift, Mail, Zap } from 'lucide-react';
import './actions.css';

/** The offline sample has neither other participants nor a ledger. */
export function ActionBoard({ name }: { entityId: string; name: string }) {
  return (
    <section className="entityCommunity actionPreview">
      <span className="eyebrow">本机样例 · 仅供预览</span>
      <h2>围绕「{name}」</h2>
      <p><Zap size={16} />邀约 · 约附近的人免费见面。</p>
      <p><Mail size={16} />心愿 · 请人替你看一眼，私下回信。</p>
      <p><Gift size={16} />共同心愿与平台周边众筹还在构想中。</p>
      <small>本页不发起活动，也不会扣除 Coins。</small>
    </section>
  );
}

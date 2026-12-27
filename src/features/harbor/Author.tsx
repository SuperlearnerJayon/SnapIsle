import Link from 'next/link';
import { Sailboat } from 'lucide-react';

type Credit = { avatarUrl?: string | null; authorNickname: string; authorUserId: string };
export function Author({ user, avatar }: { user: Credit; avatar?: boolean }) {
  const name = user.authorNickname;
  const text = avatar ? Array.from(name)[0] : name;
  return <Link className="visitAuthor" href={'/visit/' + encodeURIComponent(user.authorUserId)} title={'参观' + name + '的岛'}
    aria-label={avatar ? '参观' + name + '的岛' : name}>
    {avatar && user.avatarUrl ? <img src={user.avatarUrl} alt="" style={{width:'100%',height:'100%',borderRadius:'50%'}}/> : text}{!avatar && <Sailboat size={15} aria-hidden="true" />}
  </Link>;
}

'use client';
import { Wishes } from '@/features/actions/Wishes';
import { api, preview } from '@/client/api';
import { useResource } from '@/client/useResource';
import { Photo, Nav, Top, Loading, dateText } from '@/ui/common';
import { EntityCard } from '@/features/entity/EntityCard';
import { useState } from 'react';
import type { PersonalEntity } from '@/contracts/types';
import Link from 'next/link';
const load = async () => (await api()).island();
export default function Book() {
  const { data, error, reload } = useResource(load);
  const [item, set] = useState<PersonalEntity>();
  return (
    <main className="page book">
      <Top title="我的图鉴" />
      {data ? (
        <>
          <h1>
            带回家的偏爱 <em>{data.items.length}</em>
          </h1>
          <p className="muted">
            {preview ? '样例模式 · 新照片仅保存在此浏览器' : '点开一张照片，回到遇见它的那一天。'}
          </p>
          <section className="photos">
            {data.items.map((p) => (
              <button key={p.personalEntityId} onClick={() => set(p)}>
                <Photo src={p.coverMedia.thumbUrl} alt={p.privateName} />
                <strong>{p.privateName}</strong>
                <small>{dateText(p.createdAt)}</small>
              </button>
            ))}
          </section>
          {!data.items.length && (
            <Link className="primary" href="/capture">
              拍第一张照片
            </Link>
          )}
        </>
      ) : (
        <Loading error={error} retry={reload} />
      )}
      {!preview && <Wishes />}
      <Nav active="me" />
      {item && <EntityCard item={item} close={() => set(undefined)} />}
    </main>
  );
}

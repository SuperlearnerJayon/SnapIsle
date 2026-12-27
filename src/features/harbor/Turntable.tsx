import { useEffect, useRef, useState } from 'react';
import { server, message } from '@/client/api';
import { Photo } from '@/ui/common';

export function Turntable({ item }: { item: { entityId: string | null; id: string; cover: string } }) {
  const host = useRef<HTMLDivElement>(null);
  const [state, set] = useState('正在打开模型…');
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const holder = host.current!;
    let dispose: (() => void) | undefined;
    Promise.all([import('./display'), item.entityId === null ? server.privateModel(item.id, false, signal) : server.model(item.entityId, false, signal)]).then(([{ display }, model]) => {
      if (signal.aborted) return;
      if (!model.spec) throw Error('这件作品已不可见');
      dispose = display(holder, model.spec);
      set('');
    }).catch(e => { if (!signal.aborted) set(message(e)); });
    return () => { controller.abort(); dispose?.(); };
  }, [item.entityId, item.id]);
  return <div className="turntable">
    <div ref={host} />
    {state && <Photo src={item.cover} />}
    <small>{state || '左右拖动，转一转'}</small>
  </div>;
}

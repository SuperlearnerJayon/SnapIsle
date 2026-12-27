'use client';
import { useEffect, useRef, useState } from 'react';
import { softTouch } from './softTouch';
import './squeeze.css';
import { Hand } from 'lucide-react';
import { Loading } from '@/ui/common';
type Source = { memoryId: string } | { contributionId: string };

export function ToyButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="storyToy" aria-label="捏一捏" onClick={onClick}>
      <Hand size={23} />捏一捏
    </button>
  );
}

export default function Squeeze(source: Source) {
  const isPublic = 'contributionId' in source;
  const id = isPublic ? source.contributionId : source.memoryId;
  const effects = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [phase, set] = useState<'loading' | 'error' | 'ready'>('loading');
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const el = canvas.current!,
      controller = new AbortController();
    let release = () => {};
    set('loading');
    async function start() {
      const [T, { loadKeepsake, loadPublicKeepsake }] = await Promise.all([
        import('three'),
        import('../island/scene/keepsake'),
      ]);
      if (controller.signal.aborted) return;
      const load = isPublic ? loadPublicKeepsake : loadKeepsake;
      const asset = await load(id, controller.signal);
      if (controller.signal.aborted) {
        asset.dispose();
        return;
      }
      const { mesh, spring } = asset;
      release = asset.dispose;
      const renderer = new T.WebGLRenderer({ canvas: el, antialias: true, alpha: true });
      renderer.setSize(600, 600, false);
      const scene = new T.Scene(),
        camera = new T.OrthographicCamera(-1.42, 1.42, 1.42, -1.42, 0.1, 10);
      camera.position.z = 4;
      const key = new T.DirectionalLight(0xfff4df, 2.5);
      key.position.set(-3, 4, 5);
      scene.add(key, new T.HemisphereLight(0xfffdea, 0xffdbc3, 2), mesh);
      const stop = softTouch(el, effects.current!, mesh, spring, () => renderer.render(scene, camera));
      release = () => {
        stop();
        asset.dispose();
        renderer.dispose();
      };
      set('ready');
    }
    start().catch(() => {
      if (!controller.signal.aborted) set('error');
    });
    return () => {
      controller.abort();
      release();
    };
  }, [id, isPublic, attempt]);
  return (
    <div className="squeeze">
      <div className="toyStage" hidden={phase !== 'ready'}>
      <canvas
        ref={canvas}
        hidden={phase !== 'ready'}
        tabIndex={0}
        role="button"
        aria-label="按住揉捏纪念章"
      />
      <div className="squeezeFX" ref={effects} aria-hidden/>
      </div>
      {phase !== 'ready' && (
        <Loading
          error={phase === 'error'
            ? isPublic ? '捏一捏暂时打不开，照片可能已撤回。' : '这枚纪念章暂时打不开，原片仍在。'
            : undefined}
          retry={() => retry((n) => n + 1)}
        />
      )}
    </div>
  );
}

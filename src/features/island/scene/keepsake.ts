import * as T from 'three';
import type { Keepsake, PublicKeepsake } from '@/contracts/keepsake';

export async function loadKeepsake(id: string, signal: AbortSignal) {
  const res = await fetch('/api/me/memories/' + encodeURIComponent(id) + '/keepsake', {
    signal,
    cache: 'no-store',
  });
  if (!res.ok) throw Error('暂时无法取到这枚纪念章');
  const data: Keepsake = await res.json();
  if (data.memoryId !== id) throw Error('照片不匹配');
  return buildKeepsake(data, signal);
}

export async function loadPublicKeepsake(id: string, signal: AbortSignal) {
  const res = await fetch('/api/contributions/' + encodeURIComponent(id) + '/keepsake', {
    signal,
    cache: 'no-store',
  });
  if (!res.ok) throw Error('这张照片暂不可用，或已被撤回。');
  const data: PublicKeepsake = await res.json();
  if (data.contributionId !== id) throw Error('公开照片不匹配');
  return buildKeepsake(data, signal);
}

async function buildKeepsake(data: Keepsake | PublicKeepsake, signal: AbortSignal) {
  signal.throwIfAborted();
  const texture = await new T.TextureLoader().loadAsync(data.surfaceUrl);
  if (signal.aborted) {
    texture.dispose();
    throw Error('cancelled');
  }
  texture.colorSpace = T.SRGBColorSpace;
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(data.positions, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(data.uv, 2));
  g.setIndex(data.triangles);
  g.computeVertexNormals();
  const mesh = new T.Mesh(
    g,
    new T.MeshStandardMaterial({ map: texture, roughness: 0.38, metalness: 0.04 }),
  );
  return {
    mesh,
    spring: data.spring,
    dispose() {
      texture.dispose();
      g.dispose();
      mesh.material.dispose();
    },
  };
}

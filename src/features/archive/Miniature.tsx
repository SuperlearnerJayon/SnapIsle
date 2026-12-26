import { useLayoutEffect, useRef } from 'react';
import type { IslandModelHint } from '@/contracts/types';
import { buildModel } from '@/shared/island-model';
import * as T from 'three';

// Five local templates, independent of private photos. Cache static renders so
// turning a page never leaves multiple WebGL contexts fighting the island.
const renders = new Map<IslandModelHint, HTMLCanvasElement>();
export default function Miniature({ kind }: { kind: IslandModelHint }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const page = canvas.current!;
    const print = page.getContext('2d');
    page.width = page.height = 320;
    const cached = renders.get(kind);
    if (cached) {
      print?.drawImage(cached, 0, 0);
      return;
    }
    const el = document.createElement('canvas');
    const context = el.getContext('webgl2', { alpha: true, antialias: true, preserveDrawingBuffer: true });
    if (!context) return;
    const renderer = new T.WebGLRenderer({ canvas: el, context, alpha: true, antialias: true });
    renderer.setSize(320, 320, false);
    const scene = new T.Scene(),
      root = new T.Group(),
      groups = [root];
    scene.add(root, new T.HemisphereLight(0xfff8ea, 0xffdfca, 1.9));
    const key = new T.DirectionalLight(0xffefd5, 2.25);
    key.position.set(-4, 7, 3);
    scene.add(key);
    const model = buildModel(kind);
    for (const part of model.parts) {
      const { op, args, parent } = part;
      const nums = args.map(Number);
      if (op === 'group') {
        const group = new T.Group();
        group.position.set(nums[0] || 0, nums[1] || 0, nums[2] || 0);
        group.rotation.y = nums[3] || 0;
        groups[parent].add(group);
        groups.push(group);
        continue;
      }
      const [x, y, z, w, h, d = 8, a = 0, b = 0, c = 0] = op === 'lit' ? nums : nums.slice(1);
      const geo =
        op === 'rock'
          ? new T.DodecahedronGeometry(0.58)
          : op === 'cyl'
            ? new T.CylinderGeometry(nums[7] ?? 1, 1, 1, d)
            : new T.BoxGeometry();
      const mesh = new T.Mesh(
        geo,
        new T.MeshStandardMaterial({ color: op === 'lit' ? '#ffc873' : String(args[0]), flatShading: true }),
      );
      mesh.position.set(x, y, z);
      mesh.scale.set(w, h, op === 'cyl' ? w : d);
      mesh.rotation.set(b, op === 'cyl' ? c : a, op === 'box' ? c : 0);
      groups[parent].add(mesh);
    }
    const box = new T.Box3().setFromObject(root);
    root.position.sub(box.getCenter(new T.Vector3()));
    const r = box.getSize(new T.Vector3()).length() * 0.42;
    const camera = new T.OrthographicCamera(-r, r, r, -r, 0.01, 100);
    camera.position.set(4, 3, 8);
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
    const still = document.createElement('canvas');
    still.width = still.height = 320;
    still.getContext('2d')?.drawImage(el, 0, 0);
    renders.set(kind, still);
    print?.drawImage(still, 0, 0);
    root.traverse((obj) => {
      if (obj instanceof T.Mesh) {
        obj.geometry.dispose();
        obj.material.dispose();
      }
    });
    renderer.dispose();
    renderer.forceContextLoss();
  }, [kind]);
  return <canvas aria-hidden="true" ref={canvas} />;
}

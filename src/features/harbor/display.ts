import * as T from 'three';
import type { EntityThreeModelSpec } from '@/contracts/types';

// 整个橱窗只为当前展品保留一个画布，视角改变时才重绘。
export function display(host: HTMLElement, spec: EntityThreeModelSpec) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', { antialias: true, alpha: true });
  if (!context) throw Error('当前设备只能显示照片');
  const renderer = new T.WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  renderer.setSize(540, 540, false);
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-.82, .82, .82, -.82, .1, 20);
  camera.position.set(0, 1.7, 5);
  camera.lookAt(0,0,0);
  const sun = new T.DirectionalLight(0xfff1d4, 2);
  sun.position.set(-3, 6, 5);
  const group = new T.Group();
  group.position.y = -spec.bounds.max[1] / 2;
  scene.add(group, sun, new T.HemisphereLight(0xfffbef, 0xffc6a1, 2));
  for (const p of spec.primitives) {
    const geo = p.kind === 'rock' ? p.low ? new T.IcosahedronGeometry() : new T.DodecahedronGeometry()
      : p.kind === 'cyl' ? new T.CylinderGeometry(p.topRatio, 1, 1, p.segments) : new T.BoxGeometry();
    const mesh = new T.Mesh(geo, new T.MeshStandardMaterial({ color: p.color, flatShading: true,
      emissive: p.kind === 'lit' ? '#e19943' : '#000000' }));
    mesh.position.set(...p.position);
    mesh.rotation.set(...p.rotation);
    if (p.kind === 'cyl') mesh.scale.set(p.radius,p.height,p.radius);
    else mesh.scale.set(...(p.kind === 'rock' ? p.radii : p.size));
    group.add(mesh);
  }
  host.appendChild(canvas);
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', '旋转模型，使用左右方向键或拖动');
  function turn(angle: number) { group.rotation.y += angle; renderer.render(scene,camera); }
  let start = 0;
  canvas.onpointerdown = e => { canvas.setPointerCapture(e.pointerId); start = e.clientX; };
  canvas.onpointermove = e => {
    if (!canvas.hasPointerCapture(e.pointerId)) return;
    turn((e.clientX - start) * .028);
    start = e.clientX;
  };
  canvas.onkeydown = e => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') turn(e.key === 'ArrowLeft' ? -.3 : .3);
  };
  turn(-.38);
  return () => {
    group.traverse(obj => {
      if (obj instanceof T.Mesh) { obj.geometry.dispose(); obj.material.dispose(); }
    });
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  };
}

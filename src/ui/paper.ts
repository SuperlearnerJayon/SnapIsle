import * as T from 'three';

/** 弯曲上一张已解码的照片；下一张始终由原生 img 显示。渲染器只在实际翻页时创建。 */
export function paper(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' });
  if (!context) return;
  const renderer = new T.WebGLRenderer({ canvas, context, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(0, 1, 1, 0, .1, 6);
  camera.position.z = 3;
  const surface = new T.PlaneGeometry(1, 1, 40, 8);
  const { position, uv } = surface.attributes;
  const front = new T.MeshBasicMaterial({ vertexColors: true });
  const tint = new T.BufferAttribute(new Float32Array(position.count * 3), 3);
  surface.setAttribute('color', tint);
  const back = new T.MeshBasicMaterial({ color: 0xfff4d4, vertexColors: true, side: T.BackSide });
  scene.add(new T.Mesh(surface, front), new T.Mesh(surface, back));
  let pending = 0;
  function stop() {
    cancelAnimationFrame(pending);
    canvas.hidden = true;
    front.map?.dispose();
    front.map = null;
  }
  function flip(photo: HTMLImageElement, direction: number) {
    stop();
    const { clientWidth: w, clientHeight: h } = canvas.parentElement!;
    if (!w || !h || context?.isContextLost()) return;
    renderer.setSize(w, h, false);
    const texture = new T.Texture(photo);
    texture.colorSpace = T.SRGBColorSpace;
    // 与原图的 object-fit:contain 对齐。翻动照片本身，留白处继续露出下一帧。
    const ratio = (photo.naturalWidth / photo.naturalHeight) / (w / h);
    const width = Math.min(1, ratio), height = Math.min(1, 1 / ratio);
    texture.needsUpdate = true;
    front.map = texture;
    front.needsUpdate = true;
    const since = performance.now();
    function draw(now: number) {
      const t = Math.max(0, (now - since) / 520);
      if (t >= 1 || document.hidden || context?.isContextLost()) return stop();
      const progress = t * t * (3 - 2 * t);
      const bend = Math.sin(Math.PI * progress);
      for (let i = 0; i < position.count; i++) {
        const x = uv.getX(i), y = uv.getY(i);
        const distance = direction > 0 ? x : 1 - x;
        const angle = Math.PI * progress + bend * (.85 * distance + .16 * (1 - y));
        const reach = distance * Math.cos(angle);
        const lift = distance * Math.sin(angle);
        position.setXYZ(i,
          (1 - width) / 2 + width * (direction > 0 ? reach : 1 - reach),
          (1 - height) / 2 + height * (y + lift * .067), lift);
        const light = .71 + .29 * Math.cos(angle * 2);
        tint.setXYZ(i, light, light, light);
      }
      position.needsUpdate = tint.needsUpdate = true;
      renderer.render(scene, camera);
      canvas.hidden = false;
      pending = requestAnimationFrame(draw);
    }
    draw(since);
  }
  function destroy() {
    stop();
    surface.dispose();
    front.dispose();
    back.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
  return { flip, stop, destroy };
}

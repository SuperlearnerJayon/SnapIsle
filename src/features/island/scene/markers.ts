import * as T from 'three';

/** 船标跟随桅顶，远岛只挂岛名，不注册点击或换岛操作。 */
export function fleetMarkers(
  marker: HTMLButtonElement, boat: T.Object3D, head: T.Object3D, islands: T.Object3D[],
  renderer: T.WebGLRenderer, camera: T.OrthographicCamera, signal: AbortSignal,
) {
  const point = new T.Vector3(), viewport = new T.Vector2();
  const names = islands.map(island => {
    const label = document.createElement('span');
    label.className = 'distantName';
    label.textContent = island.name;
    marker.after(label);
    return label;
  });
  signal.addEventListener('abort', () => names.forEach(label => label.remove()), { once: true });
  return (atPier: boolean, zoom: number, editing: boolean) => {
    renderer.getSize(viewport);
    point.set(0, 4.1, 0).applyMatrix4(boat.matrixWorld).project(camera);
    const x = Math.round((1 + point.x) * viewport.x / 2);
    const y = Math.round((1 - point.y) * viewport.y / 2);
    const pixelsPerUnit = viewport.y / (camera.top - camera.bottom);
    let labelY = y;
    if (atPier) {
      // 靠岸后只沿竖直方向避开帽檐，保持文字中心对准桅杆。
      point.set(0, 0.7, 0).applyMatrix4(head.matrixWorld).project(camera);
      const hatY = (1 - point.y) * viewport.y / 2 - 0.5 * pixelsPerUnit;
      labelY = Math.min(labelY, Math.round(hatY));
    }
    const visible = x >= 0 && x <= viewport.x && labelY >= 44 && y <= viewport.y;
    marker.style.visibility = visible ? 'visible' : 'hidden';
    if (visible) {
      marker.style.setProperty('--mast-x', x + 'px');
      marker.style.setProperty('--label-y', labelY + 'px');
    }
    islands.forEach((island, i) => {
      point.copy(island.position);
      point.project(camera);
      const left = Math.round((1 + point.x) * viewport.x / 2);
      // 俯视时模型高度在屏幕上趋近于零，给岛名保留足够的平面间距。
      const offset = 2 * pixelsPerUnit;
      const top = Math.round((1 - point.y) * viewport.y / 2 - offset - 2);
      const label = names[i];
      label.hidden = editing || zoom > 1.2 || left < 33 || left > viewport.x - 33 || top < 85 || top > viewport.y - 108;
      if (!label.hidden) label.style.transform = `translate(${left}px, ${top}px) translate(-50%, -100%)`;
    });
  };
}

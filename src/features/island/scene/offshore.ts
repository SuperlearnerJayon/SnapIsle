import { islandScale, type IslandInfo } from '@/contracts/world';
import * as T from 'three';
import { miniature, vessel } from './maritime';
import { seaLevel } from './coast';

// 前两个岛在初始视野的左右两侧，其余岛沿外海展开，旋转或拉远即可看见。
const moorings = [
  [-5.35, -18.3], [5.05, -19.8], [19.8, -9], [-20.7, -5.6],
  [16.4, 13.6], [-17.6, 12.4], [1.2, 20.7],
];

export function offshore(neighbours: IslandInfo[]) {
  const root = new T.Group();
  const surface = new T.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const geometries = new Map<string, T.BufferGeometry>();
  function model(key: string, create: () => T.BufferGeometry, x: number, z: number) {
    if (!geometries.has(key)) geometries.set(key, create());
    const mesh = new T.Mesh(geometries.get(key), surface);
    mesh.position.set(x * islandScale, seaLevel, z * islandScale);
    root.add(mesh);
    return mesh;
  }
  const islands = neighbours.map(({ theme, name }, i) => {
    const [x, z] = moorings[i];
    const island = model(theme, () => miniature(theme), x, z);
    island.name = name;
    island.rotation.y = Math.atan2(-x, -z);
    return island;
  });
  // 小范围往返的航道错开岛岸和玩家的码头。远景物件不注册拾取目标。
  function passage(kind: 'sloop' | 'trawler' | 'ferry', x: number, z: number, angle: number, length: number, phase: number, scale: number) {
    const boat = model(kind, () => vessel(kind), x, z);
    boat.scale.setScalar(scale);
    boat.rotation.y = angle;
    return (time: number) => {
      const travel = length * Math.sin(phase + time * 0.085);
      boat.position.x = x * islandScale + travel * Math.cos(angle);
      boat.position.z = z * islandScale - travel * Math.sin(angle);
      boat.position.y = seaLevel + 0.035 * Math.sin(time * 1.6 + phase);
      boat.rotation.z = 0.036 * Math.sin(time * 1.28 + phase);
    };
  }
  const crossings = [
    passage('sloop', 0, -18.2, 0.14, 1.5, 0.3, 0.84),
    passage('trawler', 5.6, 16.6, 2.9, 2.55, 1.4, 0.92),
    passage('ferry', -11.5, -16, -0.6, 1.9, 2.4, 1.03),
    passage('trawler', 12.9, -14.9, -2.58, 2.3, 0.6, 0.76),
    passage('sloop', -20.9, 4.6, 1.18, 2.7, 3.8, 1),
    passage('ferry', 20.5, 2.4, -1.24, 2.1, 5.2, 1.08),
  ];
  return {
    root, islands, farRadius: 23.5 * islandScale,
    update(time: number) { for (const move of crossings) move(time); },
    dispose() {
      surface.dispose();
      for (const geometry of geometries.values()) geometry.dispose();
    },
  };
}

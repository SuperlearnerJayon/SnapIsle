import { islandScale, placementRadii, withinPlacement, type Place, type IslandInfo, type PresetPose } from '@/contracts/world';
import { sceneryFor } from '@/contracts/scenery';
import type { Slot } from './model';

type Point = { x: number; z: number };
type Obstacle = Point & { w: number; d: number };
type Occupant = Point & { id: string; radius: number };
export type Behavior = 'STILL' | 'NEARBY' | 'FOLLOW';
export type Site = Occupant & { slot: Slot; rotationY: number; pinned: boolean; behavior?: Behavior };

// Reserve space for a turn and for future geometry at the very same footpoint.
const minimum = 0.95;
const hero = { x: 0.18, z: 1.35 };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
export const angle = (radians: number) => Math.atan2(Math.sin(radians), Math.cos(radians));

type PresetSite = Occupant & PresetPose & {
  home: Point & { y: number; rotationY: number };
};

export function presetSites(island: IslandInfo) {
  const scenery = sceneryFor(island.theme);
  function site(kind: PresetPose['kind'], index: number, x: number, z: number,
    y: number, rotationY: number, radius: number): PresetSite {
    const home = { x: x * islandScale, z: z * islandScale, y, rotationY };
    const pose = island.presets?.find(p => p.kind === kind && p.index === index) ?? home;
    return { id: `preset:${kind}:${index}`, kind, index, home, radius,
      x: pose.x, z: pose.z, rotationY: pose.rotationY };
  }
  return [
    ...scenery.pines.map(([x, z, h, y], i) => site('pine', i, x, z, y, 0, Math.max(0.46, h * 0.2))),
    ...scenery.cottages.map(([x, z, yaw, , size], i) => site('cottage', i, x, z, 0, yaw, 1.85 * size)),
  ];
}

// 山顶的树移到草地后贴地，拖回初始位置时吸附到原来的高度。
export function placementHeight(p: Point & { home?: PresetSite['home'] }) {
  return p.home && distance(p, p.home) === 0 ? p.home.y : 0;
}

export function changedPresets(sites: Iterable<PresetSite | Site>): PresetPose[] {
  const changes: PresetPose[] = [];
  for (const site of sites) {
    if (!('home' in site)) continue;
    const { kind, index, x, z, rotationY, home } = site;
    if (x !== home.x || z !== home.z || rotationY !== home.rotationY)
      changes.push({ kind, index, x, z, rotationY });
  }
  return changes;
}

export function layoutFor(
  slots: Slot[],
  places: (Place & { behavior?: Behavior })[],
  presets: PresetSite[],
  blocks: Obstacle[],
  edge: (x: number, z: number, margin: number) => boolean,
) {
  const saved = new Map(places.map(p => [p.id, p]));
  const sites = new Map<string, Site>();
  const occupied: Occupant[] = [...presets];
  function clear(p: Point, radius: number) {
    return withinPlacement(p.x, p.z) && edge(p.x, p.z, radius) &&
      distance(p, hero) >= radius + 0.52 &&
      // 码头通道始终留给人物行走。
      !(p.z > 9.7 * islandScale - radius && Math.abs(p.x + 4.35 * islandScale) < 1.25 + radius) &&
      !blocks.some(b => Math.hypot(Math.max(0, Math.abs(p.x - b.x) - b.w),
        Math.max(0, Math.abs(p.z - b.z) - b.d)) < radius);
  }
  function valid(id: string, p: Point, radius: number, others: Iterable<Occupant>, atHome = false) {
    if (!atHome && !clear(p, radius)) return false;
    for (const other of others) {
      if (other.id !== id && distance(p, other) < radius + other.radius + 0.05) return false;
    }
    return true;
  }
  function destination(item: Site | PresetSite, point: Point, others: Iterable<Occupant>) {
    const snap = 'home' in item && distance(point, item.home) < 0.65;
    const target = snap ? item.home : { x: point.x, z: point.z, y: 0 };
    return valid(item.id, target, item.radius, others, snap) ? target : null;
  }
  function add(slot: Slot, point: Point, pinned: boolean) {
    const { x, z } = point;
    const savedYaw = saved.get(slot.id)?.rotationY ?? Math.atan2(-x, 13);
    const rotationY = Math.abs(savedYaw) <= Math.PI ? savedYaw : angle(savedYaw);
    const site = { id: slot.id, slot, x, z, rotationY, pinned, behavior: saved.get(slot.id)?.behavior, radius: minimum };
    sites.set(slot.id, site);
    occupied.push(site);
  }
  // Reserve all legal saved positions before searching for replacements or new spots.
  for (const slot of slots) {
    const place = saved.get(slot.id);
    if (place?.x == null || place.z == null) continue;
    const point = { x: place.x, z: place.z };
    if (valid(slot.id, point, minimum, occupied)) add(slot, point, true);
  }

  // Start near the path. Progressively fill gaps between curated items and scenery;
  // a rejected candidate stays invalid as the occupied area can only grow.
  function* candidates(): Generator<Point, void, unknown> {
    yield { x: -1.5, z: 0.65 };
    // Broad clearings between the hills, fences and the landmark.
    yield { x: -4.28, z: -2.8 };
    yield { x: 4.14, z: -3.25 };
    yield { x: 2, z: 1.07 };
    yield { x: 0.1, z: -3.5 };
    yield { x: -2, z: 3.25 };
    for (const pitch of [3.6, 2, 0.2]) {
      const points: Point[] = [];
      const rows = Math.floor(placementRadii.z / (pitch * 0.866));
      for (let j = -rows; j <= rows; j++) {
        for (let i = -Math.ceil(placementRadii.x / pitch); i <= placementRadii.x / pitch; i++) {
          points.push({ x: (i + (j % 2) / 2) * pitch, z: j * pitch * 0.866 });
        }
      }
      yield* points.sort((a, b) => a.x ** 2 + a.z ** 2 - b.x ** 2 - b.z ** 2);
    }
  }
  const spots = candidates();
  // 在人物身边留出视线，优先为大轮廓寻找足够宽的空地；不占用别人已保存的位置。
  const wide = candidates();
  const large = (slot: Slot) => ['building', 'cafe', 'tree'].includes(slot.kind);
  const omitted: string[] = [];
  for (const slot of slots) {
    if (sites.has(slot.id)) continue;
    if (large(slot)) {
      for (let i = 0; i < 24; i++) {
        const next = wide.next();
        if (next.done) break;
        if (!valid(slot.id, next.value, 2.15, occupied)) continue;
        add(slot, next.value, false);
        break;
      }
      if (sites.has(slot.id)) continue;
    }
    while (true) {
      const next = spots.next();
      if (next.done) {
        omitted.push(slot.id);
        break;
      }
      if (valid(slot.id, next.value, minimum, occupied)) {
        add(slot, next.value, false);
        break;
      }
    }
  }
  // Use extra clearance for bigger silhouettes without displacing any other item.
  for (const site of sites.values()) {
    const preferred = large(site.slot) ? 2.15 : 1.05;
    for (let r = preferred; r > minimum; r -= 0.1) {
      if (valid(site.id, site, r, occupied)) {
        site.radius = r;
        break;
      }
    }
  }
  return { sites, omitted, destination };
}

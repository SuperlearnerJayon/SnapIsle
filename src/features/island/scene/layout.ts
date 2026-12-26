import type { Place } from '@/contracts/world';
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

export function layoutFor(
  slots: Slot[],
  places: (Place & { behavior?: Behavior })[],
  blocks: Obstacle[],
  edge: (x: number, z: number, margin: number) => boolean,
) {
  const saved = new Map(places.map(p => [p.id, p]));
  const sites = new Map<string, Site>();
  function clear(p: Point, radius: number) {
    return Math.hypot(p.x / 14, p.z / 11) <= 1 && edge(p.x, p.z, radius) &&
      distance(p, hero) >= radius + 0.52 &&
      // Keep the bridge approaches and the jetty clear, even before adding a neighbour.
      !(Math.abs(p.x) > 12.8 - radius && Math.abs(p.z) < 1 + radius) &&
      !(p.z > 9.7 - radius && Math.abs(p.x + 4.35) < 1.25 + radius) &&
      !blocks.some(b => Math.hypot(Math.max(0, Math.abs(p.x - b.x) - b.w),
        Math.max(0, Math.abs(p.z - b.z) - b.d)) < radius);
  }
  function valid(id: string, p: Point, radius: number, others: Iterable<Occupant>) {
    if (!clear(p, radius)) return false;
    for (const other of others) {
      if (other.id !== id && distance(p, other) < radius + other.radius + 0.05) return false;
    }
    return true;
  }
  function add(slot: Slot, point: Point, pinned: boolean) {
    const { x, z } = point;
    const savedYaw = saved.get(slot.id)?.rotationY ?? Math.atan2(-x, 13);
    const rotationY = Math.abs(savedYaw) <= Math.PI ? savedYaw : angle(savedYaw);
    sites.set(slot.id, { id: slot.id, slot, x, z, rotationY, pinned, behavior: saved.get(slot.id)?.behavior, radius: minimum });
  }
  // Reserve all legal saved positions before searching for replacements or new spots.
  for (const slot of slots) {
    const place = saved.get(slot.id);
    if (place?.x == null || place.z == null) continue;
    const point = { x: place.x, z: place.z };
    if (valid(slot.id, point, minimum, sites.values())) add(slot, point, true);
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
      const rows = Math.floor(11 / (pitch * 0.866));
      for (let j = -rows; j <= rows; j++) {
        for (let i = -Math.ceil(14 / pitch); i <= 14 / pitch; i++) {
          points.push({ x: (i + (j % 2) / 2) * pitch, z: j * pitch * 0.866 });
        }
      }
      yield* points.sort((a, b) => a.x ** 2 + a.z ** 2 - b.x ** 2 - b.z ** 2);
    }
  }
  const spots = candidates();
  const omitted: string[] = [];
  for (const slot of slots) {
    if (sites.has(slot.id)) continue;
    while (true) {
      const next = spots.next();
      if (next.done) {
        omitted.push(slot.id);
        break;
      }
      if (valid(slot.id, next.value, minimum, sites.values())) {
        add(slot, next.value, false);
        break;
      }
    }
  }
  // Use extra clearance for bigger silhouettes without displacing any other item.
  const placed = [...sites.values()];
  for (const site of placed) {
    const { kind } = site.slot;
    const preferred = kind === 'cat' || kind === 'dog' || kind === 'object' ? 1.05 : 2.15;
    for (let r = preferred; r > minimum; r -= 0.1) {
      if (clear(site, r) && placed.every(p => p.id === site.id || distance(site, p) >= 2 * r + 0.05)) {
        site.radius = r;
        break;
      }
    }
  }
  return { sites, omitted, valid };
}

import { roadSlackId, relocate, type Seg } from '../elements/clearance';
import { distTo, type Footprint } from '../elements/construcciones';
import type { Kind } from './catalog';

export type Issue = { kind: 'calle' | 'edificio'; id: string } | null;
export type Guard = { axes: Seg[]; feet: Footprint[] };
type Rule = { extra: number; margin: boolean; foot: number };
// plants keep the same clearances as the generator (plantAll); stones / posts live at the road edge so only the ribbon itself is forbidden
const RULE: Record<Kind, Rule> = { tree: { extra: 0.5, margin: true, foot: 1.5 }, patch: { extra: 0, margin: false, foot: 0 }, stone: { extra: 0, margin: false, foot: 0.3 }, pole: { extra: 0, margin: false, foot: 0.3 }, prop: { extra: 1, margin: true, foot: 0.5 }, construccion: { extra: 0, margin: false, foot: 0 }, cofre: { extra: 0, margin: false, foot: 0 } };

/** Warning for a point (x, z): on a road ribbon (calle) or inside / too close to a house, construction or well (edificio). `r` = radius of the element itself (buildings), `self` = ids to ignore (its own footprint). */
export function placementIssue(g: Guard, kind: Kind, x: number, z: number, r = 0, self: string[] = []): Issue {
  const k = RULE[kind], road = roadSlackId(g.axes, x, z, k.extra + r, k.margin);
  if (road.slack < 0) return { kind: 'calle', id: road.id! };
  const f = g.feet.find((q) => !self.includes(q.id) && distTo(q, x, z) < k.foot + r);
  return f ? { kind: 'edificio', id: f.id } : null;
}

/** Magnet: nearest spot (<= 25 m) without issue, or null. */
export const magnetTo = (g: Guard, kind: Kind, x: number, z: number, r = 0, self: string[] = []): { x: number; z: number } | null => relocate(x, z, (a, b) => !placementIssue(g, kind, a, b, r, self), 25);

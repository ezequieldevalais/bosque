import type { Calibration } from '../geo';
import { asLines, runs } from './polyline';
import { marginOf, widthFn } from './road';
import { clearOf, type Footprint } from './construcciones';

export type Seg = { ax: number; az: number; bx: number; bz: number; half: number; margin: number; id: string };

/** Road axes as segments (1 m sampling) with half width and role margin. `need` for a plant = max(role margin from the axis, half width + extra): never on the ribbon. */
export function roadAxes(roads: any[], c: Calibration): Seg[] {
  const out: Seg[] = [];
  for (const s of roads) {
    const wf = widthFn(s, c);
    for (const line of asLines(s.placement.polyline_px)) for (const run of runs(c, line, 1)) for (let i = 0; i + 1 < run.length; i++) {
      const a = run[i], b = run[i + 1];
      out.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, half: wf((a.x + b.x) / 2, (a.z + b.z) / 2) / 2, margin: marginOf(s), id: s.id });
    }
  }
  return out;
}

const segDist = (s: Seg, x: number, z: number) => {
  const dx = s.bx - s.ax, dz = s.bz - s.az, t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - (s.ax + dx * t), z - (s.az + dz * t));
};
/** Same as roadSlack plus the id of the nearest-violating road. */
export function roadSlackId(axes: Seg[], x: number, z: number, extra = 0.5, useMargin = true): { slack: number; id?: string } {
  let best: { slack: number; id?: string } = { slack: 1e9 };
  for (const s of axes) { const v = segDist(s, x, z) - Math.max(useMargin ? s.margin : 0, s.half + extra); if (v < best.slack) best = { slack: v, id: s.id }; }
  return best;
}
/** Smallest (distance - need) over all axes; >= 0 means clear. `extra`: metres beyond the half width (plants 0.5, furniture 1). */
export const roadSlack = (axes: Seg[], x: number, z: number, extra = 0.5, useMargin = true): number => axes.reduce((m, s) => Math.min(m, segDist(s, x, z) - Math.max(useMargin ? s.margin : 0, s.half + extra)), 1e9);

/** Nearest clear spot to (x, z): rings of 0.5 m up to `maxR`, 24 angles each; null when none (caller drops the plant). */
export function relocate(x: number, z: number, ok: (x: number, z: number) => boolean, maxR = 25): { x: number; z: number } | null {
  if (ok(x, z)) return { x, z };
  for (let r = 0.5; r <= maxR; r += 0.5) for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2, nx = x + Math.cos(a) * r, nz = z + Math.sin(a) * r; if (ok(nx, nz)) return { x: nx, z: nz }; }
  return null;
}

export type Plant = { x: number; z: number; h: number; sp: string; hedge?: boolean };
export type Report = { kept: number; moved: number; omitted: number };
/** One filter for all plants (planted and scattered): clear of every road (role margin) and of the footprints. Hedge plants are never moved: they only need to be off the ribbon (half width + 0.5). `move` = relocate (points / clumps), else omit (rows). */
export function clearPlants<T extends Plant>(plants: T[], axes: Seg[], feet: Footprint[], opts: { move: boolean; footMargin?: number }): { plants: T[]; report: Report } {
  const fm = opts.footMargin ?? 1.5, rep: Report = { kept: 0, moved: 0, omitted: 0 }, out: T[] = [];
  for (const p of plants) {
    const ok = (x: number, z: number) => roadSlack(axes, x, z, 0.5, !p.hedge) >= 0 && clearOf(feet, x, z, fm);
    if (ok(p.x, p.z)) { out.push(p); rep.kept++; continue; }
    const q = opts.move && !p.hedge ? relocate(p.x, p.z, ok) : null;
    if (q) { out.push({ ...p, ...q }); rep.moved++; } else rep.omitted++;
  }
  return { plants: out, report: rep };
}

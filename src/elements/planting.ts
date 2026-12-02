import { scatterTrees, inQuad, type Img } from '../trees';
import { rowTrees, type PlacedTree } from './tree';
import { hedgePoints, moduleOfRoad, ringHedge, roadSamples } from './road';
import { islandCenter } from './island';
import { wingsOf } from './house';
import { clearOf, obstacles, solids } from './construcciones';
import { specsOf, num } from './specs';
import { pxToLocal, type Calibration } from '../geo';
import { clearPlants, roadAxes, type Plant, type Report } from './clearance';
import type { House } from '../houses';
import { assignIds } from '../builder/ids';

/** Every plant of the scene (planted by spec + scattered forest) through ONE filter against the road network (role margins) and the footprints. Points / clumps are relocated, rows and scattered trees are skipped where they cross a road; hedges (cypress rings, live hedge of the entrance street) are never moved and only need to be off the ribbon. */
export function plantAll(cal: Calibration, img: Img | undefined, houses: House[], cache?: PlacedTree[]): { trees: PlacedTree[]; scattered: PlacedTree[]; report: Record<string, Report> } {
const A = specsOf('arboles'), S = specsOf('arbustos-plantas'), casas = specsOf('casas');
const H = (id: string) => num((A[id] ?? S[id])?.dimensions?.height_m, 6);
const sizes = Object.fromEntries(Object.entries({ ...A, ...S }).map(([id, s]: [string, any]) => [id, (s.dimensions?.height_m?.range ?? [H(id) * 0.8, H(id) * 1.2]) as [number, number]]));

// planted features first, so the scatter can keep clear of them
const hil = A['abeto-azul-hileras'];
const rows: PlacedTree[] = rowTrees(cal, hil.placement.polyline_px, num(hil.spacing_m ?? hil.dimensions.spacing_m, 3.5), num(hil.dimensions.rows, 2), 4, { id: 'abeto-azul-ejemplar', h: num(hil.dimensions.height_m, 9) });
const planted: PlacedTree[] = [];
let seed = 3; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const near = (id: string, n: number, spread: number, at?: [number, number], hm?: number) => {
  const px = at ?? A[id]?.placement?.px ?? S[id]?.placement?.px; if (!px) return;
  const [x, z] = pxToLocal(cal, px);
  for (let i = 0; i < n; i++) planted.push({ x: x + (rnd() - 0.5) * spread, z: z + (rnd() - 0.5) * spread, h: hm ?? H(id) * (0.85 + rnd() * 0.3), sp: id });
};
near('conifera-dorada', 3, 6); near('arbol-caducifolio-grande', 1, 0); near('espino-rojo', 1, 0); near('retama-amarilla', 3, 4);
// no px in spec: birches by the S4 front wing, round shrubs by S1/S3 (estimate: offsets from the first wing)
const w0 = (id: string) => casas[id]?.wings?.[0]?.center_px as [number, number] | undefined;
if (w0('mi-casa')) near('abedul-joven', 2, 3, [w0('mi-casa')![0] - 25, w0('mi-casa')![1] + 25]);
for (const id of ['casa-2', 'casa-3']) if (w0(id)) near('arbusto-redondo-verde', 3, 4, [w0(id)![0] + 20, w0(id)![1] + 20]);

const isla = specsOf('pasto-suelo')['isla-empalme-s4'];
if (isla?.tree) { const [x, z] = islandCenter(isla, cal); planted.push({ x, z, h: num(isla.tree.height_m, 5), sp: isla.tree.species }); }

// species with explicit points (placement.points: [{px, n, spread_m}]) from the station photos
for (const sp of Object.values({ ...A, ...S }) as any[]) for (const q of sp.placement?.points ?? []) near(sp.id, q.n, q.spread_m, q.px, q.h_m);
// user: planted rows -> regular spacing, no jitter. Blue spruce wall west of the southern road
const wall = A['abeto-azul-ejemplar']?.wall_row;
if (wall) rows.push(...rowTrees(cal, [wall.polyline_px], wall.spacing_m, 1, 0, { id: 'abeto-azul-ejemplar', h: wall.height_m }, 8, 0.2));
// golden cypress hedges on the outer side of the rings of the modules listed in the spec (hedges.modules); rings are the `secundario` roads, assigned to their nearest module
const hedge: Plant[] = [];
const hd = A['conifera-dorada']?.hedges, allRoads = Object.values(specsOf('camino-terreno')), shed = [...wingsOf(casas['galpon'] ?? {}, cal), ...solids(cal)];
const modCenter: Record<string, [number, number]> = {};
for (const m of new Set(Object.values(casas).map((h: any) => /^S\d/.exec(h.module ?? '')?.[0]).filter(Boolean) as string[])) {
  const ws = Object.values(casas).filter((h: any) => h.module?.startsWith(m)).flatMap((h: any) => h.wings ?? []).filter((w: any) => w.center_px?.[0] != null);
  modCenter[m] = [ws.reduce((t: number, w: any) => t + w.center_px[0], 0) / ws.length, ws.reduce((t: number, w: any) => t + w.center_px[1], 0) / ws.length];
}
if (hd) for (const road of allRoads.filter((r) => r.role === 'secundario')) {
  const m = moduleOfRoad(road, modCenter);
  if (!m || !(hd.modules as string[]).includes(m)) continue;
  const mid = pxToLocal(cal, modCenter[m]), others = roadSamples(allRoads.filter((r) => r !== road), cal, 0.3, shed);
  const [lo, hi] = hd.height_m.range as [number, number];
  for (const p of ringHedge(road, cal, mid, hd.offset_m, hd.spacing_m, others)) hedge.push({ x: p.x, z: p.z, h: lo + (hi - lo) * (0.5 + 0.5 * Math.sin(p.i * 0.045 + m.charCodeAt(1))), sp: hd.south_of?.module === m && p.z > mid[1] ? hd.south_of.species : 'conifera-dorada', hedge: true }); // user: the cypresses south of S1 are golden-green
}

const roadSamplesAll = roadSamples(allRoads, cal, 1, shed); // whole network, margin per role
// live hedge between camino-entrada and Campichuelo (spec camino-entrada.edges, south side); shrub species from the specs
const entrada = specsOf('camino-terreno')['camino-entrada'];
const hedgeFromX = entrada?.hedge?.from_px ? pxToLocal(cal, entrada.hedge.from_px)[0] : -Infinity; // user: no plants along the street at the shed; hedge only east of the bend
if (entrada && S['arbusto-redondo-verde']) for (const p of hedgePoints(entrada, cal, 1).filter((q) => q.x >= hedgeFromX)) hedge.push({ x: p.x, z: p.z, h: H('arbusto-redondo-verde') * (0.8 + rnd() * 0.4), sp: 'arbusto-redondo-verde', hedge: true });
// keep lawns (parque común / jardines) free of scattered forest
const lawnAvoid: { x: number; z: number; r: number }[] = [];
const lw = specsOf('pasto-suelo')['cesped-diente-de-leon']?.placement;
for (const poly of (lw ? [lw.polygon_px, ...(lw.others ?? [])] : []) as [number, number][][]) {
  const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
  for (let x = Math.min(...xs); x <= Math.max(...xs); x += 20) for (let y = Math.min(...ys); y <= Math.max(...ys); y += 20) if (inQuad(poly, [x, y])) { const [lx, lz] = pxToLocal(cal, [x, y]); lawnAvoid.push({ x: lx, z: lz, r: 5 }); }
}
const axes = roadAxes(allRoads, cal), feet = [...obstacles(cal), ...Object.values(casas).flatMap((h: any) => wingsOf(h, cal).map((w) => ({ ...w, id: h.id, kind: 'casa', circle: false })))];
const P = clearPlants(planted, axes, feet, { move: true }), R = clearPlants(rows, axes, feet, { move: false }), Hd = clearPlants(hedge, axes, feet, { move: false });
const avoid = [...lawnAvoid, ...houses.map((h) => ({ x: h.x, z: h.z, r: Math.max(h.w, h.d) / 2 + 3 })), ...roadSamplesAll, ...[...P.plants, ...R.plants, ...Hd.plants].map((t) => ({ x: t.x, z: t.z, r: 2.5 }))];
const built = obstacles(cal); // user constructions + galpon + casa de tejas: no tree within 2.5 m
// scattered forest = the only part that needs the (private) satellite image: reuse the cached result when given (same order -> same ids), else compute it, else none
let Sc: { plants: PlacedTree[]; report: Report };
if (cache) Sc = { plants: cache.map((t) => ({ ...t })), report: { kept: cache.length, moved: 0, omitted: 0 } };
else if (img) { const S0 = scatterTrees(cal, img, avoid, 1, 4, sizes).filter((t) => clearOf(built, t.x, t.z, 2.5)); Sc = clearPlants(S0, axes, feet, { move: false }); }
else { console.warn('plantAll: no scattered-trees cache and no image: forest without scattered trees'); Sc = { plants: [], report: { kept: 0, moved: 0, omitted: 0 } }; }
return { trees: assignIds([...P.plants, ...R.plants, ...Hd.plants.filter((t) => clearOf(built, t.x, t.z, 2.5)), ...Sc.plants]), scattered: Sc.plants, report: { planted: P.report, rows: R.report, hedges: Hd.report, scattered: Sc.report } };
}


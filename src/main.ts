import { startScene } from './scene';
import { placeHouses, type HouseSpec } from './houses';
import { scatterTrees, inQuad } from './trees';
import { rowTrees, type PlacedTree } from './elements/tree';
import { hedgePoints, moduleOfRoad, ringHedge, roadSamples } from './elements/road';
import { islandCenter } from './elements/island';
import { wingsOf } from './elements/house';
import { clearOf, obstacles, solids } from './elements/construcciones';
import { specsOf, num } from './elements/specs';
import { pxToLocal } from './geo';
import type { Calibration } from './geo';
import type { Dem } from './dem';

const base = import.meta.env.BASE_URL + 'imagery/';
const cal: Calibration & { image: string } = await (await fetch(base + 'calibration.json')).json();
const demRes = await fetch(base + 'dem.json');
const dem: Dem | undefined = demRes.ok ? await demRes.json() : undefined;
const { houses: specs }: { houses: HouseSpec[] } = await (await fetch(base + 'features.json')).json();
const houses = placeHouses(cal, specs);

const bmp = await createImageBitmap(await (await fetch(base + cal.image)).blob());
const cv = new OffscreenCanvas(bmp.width, bmp.height);
const ctx = cv.getContext('2d')!;
ctx.drawImage(bmp, 0, 0);
const img = ctx.getImageData(0, 0, bmp.width, bmp.height);
const A = specsOf('arboles'), S = specsOf('arbustos-plantas'), casas = specsOf('casas');
const H = (id: string) => num((A[id] ?? S[id])?.dimensions?.height_m, 6);
const sizes = Object.fromEntries(Object.entries({ ...A, ...S }).map(([id, s]: [string, any]) => [id, (s.dimensions?.height_m?.range ?? [H(id) * 0.8, H(id) * 1.2]) as [number, number]]));

// planted features first, so the scatter can keep clear of them
const hil = A['abeto-azul-hileras'];
const planted: PlacedTree[] = rowTrees(cal, hil.placement.polyline_px, num(hil.spacing_m ?? hil.dimensions.spacing_m, 3.5), num(hil.dimensions.rows, 2), 4, { id: 'abeto-azul-ejemplar', h: num(hil.dimensions.height_m, 9) });
let seed = 3; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const near = (id: string, n: number, spread: number, at?: [number, number]) => {
  const px = at ?? A[id]?.placement?.px ?? S[id]?.placement?.px; if (!px) return;
  const [x, z] = pxToLocal(cal, px);
  for (let i = 0; i < n; i++) planted.push({ x: x + (rnd() - 0.5) * spread, z: z + (rnd() - 0.5) * spread, h: H(id) * (0.85 + rnd() * 0.3), sp: id });
};
near('conifera-dorada', 3, 6); near('arbol-caducifolio-grande', 1, 0); near('espino-rojo', 1, 0); near('retama-amarilla', 3, 4);
// no px in spec: birches by the S4 front wing, round shrubs by S1/S3 (estimate: offsets from the first wing)
const w0 = (id: string) => casas[id]?.wings?.[0]?.center_px as [number, number] | undefined;
if (w0('mi-casa')) near('abedul-joven', 2, 3, [w0('mi-casa')![0] - 25, w0('mi-casa')![1] + 25]);
for (const id of ['casa-2', 'casa-3']) if (w0(id)) near('arbusto-redondo-verde', 3, 4, [w0(id)![0] + 20, w0(id)![1] + 20]);

const isla = specsOf('pasto-suelo')['isla-empalme-s4'];
if (isla?.tree) { const [x, z] = islandCenter(isla, cal); planted.push({ x, z, h: num(isla.tree.height_m, 5), sp: isla.tree.species }); }

// species with explicit points (placement.points: [{px, n, spread_m}]) from the station photos
for (const sp of Object.values({ ...A, ...S }) as any[]) for (const q of sp.placement?.points ?? []) near(sp.id, q.n, q.spread_m, q.px);
// user: planted rows -> regular spacing, no jitter. Blue spruce wall west of the southern road
const wall = A['abeto-azul-ejemplar']?.wall_row;
if (wall) planted.push(...rowTrees(cal, [wall.polyline_px], wall.spacing_m, 1, 0, { id: 'abeto-azul-ejemplar', h: wall.height_m }, 8, 0.2));
// golden cypress hedges on the outer side of the rings of the modules listed in the spec (hedges.modules); rings are the `secundario` roads, assigned to their nearest module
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
  for (const p of ringHedge(road, cal, mid, hd.offset_m, hd.spacing_m, others)) planted.push({ x: p.x, z: p.z, h: lo + (hi - lo) * (0.5 + 0.5 * Math.sin(p.i * 0.045 + m.charCodeAt(1))), sp: hd.south_of?.module === m && p.z > mid[1] ? hd.south_of.species : 'conifera-dorada' }); // user: the cypresses south of S1 are golden-green
}

const roadSamplesAll = roadSamples(allRoads, cal, 1, shed); // whole network, margin per role
// live hedge between camino-entrada and Campichuelo (spec camino-entrada.edges, south side); shrub species from the specs
const entrada = specsOf('camino-terreno')['camino-entrada'];
const hedgeFromX = entrada?.hedge?.from_px ? pxToLocal(cal, entrada.hedge.from_px)[0] : -Infinity; // user: no plants along the street at the shed; hedge only east of the bend
if (entrada && S['arbusto-redondo-verde']) for (const p of hedgePoints(entrada, cal, 1).filter((q) => q.x >= hedgeFromX)) planted.push({ x: p.x, z: p.z, h: H('arbusto-redondo-verde') * (0.8 + rnd() * 0.4), sp: 'arbusto-redondo-verde' });
// keep lawns (parque común / jardines) free of scattered forest
const lawnAvoid: { x: number; z: number; r: number }[] = [];
const lw = specsOf('pasto-suelo')['cesped-diente-de-leon']?.placement;
for (const poly of (lw ? [lw.polygon_px, ...(lw.others ?? [])] : []) as [number, number][][]) {
  const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
  for (let x = Math.min(...xs); x <= Math.max(...xs); x += 20) for (let y = Math.min(...ys); y <= Math.max(...ys); y += 20) if (inQuad(poly, [x, y])) { const [lx, lz] = pxToLocal(cal, [x, y]); lawnAvoid.push({ x: lx, z: lz, r: 5 }); }
}
const avoid = [...lawnAvoid, ...houses.map((h) => ({ x: h.x, z: h.z, r: Math.max(h.w, h.d) / 2 + 3 })), ...roadSamplesAll, ...planted.map((t) => ({ x: t.x, z: t.z, r: 2.5 }))];
const built = obstacles(cal); // user constructions + galpon + casa de tejas: no tree within 2.5 m
const trees = [...planted, ...scatterTrees(cal, img, avoid, 1, 4, sizes)].filter((t) => clearOf(built, t.x, t.z, 2.5));

startScene(document.getElementById('app')!, cal, dem, base + 'ground.png', houses, trees); // ground.png: ver scripts/make-ground.py

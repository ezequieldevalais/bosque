// Downloads AWS Terrarium elevation tiles (open data) and samples a height grid over the whole mosaic.
// Output: public/imagery/dem.json  { minX, minZ, step, cols, rows, base, heights[] (m above base, row-major over z then x) }
import fs from 'node:fs';
import { PNG } from 'pngjs';
import { localToLatLng, pxToLocal } from '../src/geo.ts';

const Z = 15, STEP = 4, MARGIN = 10;
const cal = JSON.parse(fs.readFileSync('public/imagery/calibration.json', 'utf8'));
// whole mosaic (not just the parcel quad): the scene shows the surroundings too
const [W, H] = cal.imageSize;
const loc = [[0, 0], [W, 0], [W, H], [0, H]].map((p) => pxToLocal(cal, p));
const minX = Math.floor(Math.min(...loc.map((p) => p[0])) - MARGIN), maxX = Math.ceil(Math.max(...loc.map((p) => p[0])) + MARGIN);
const minZ = Math.floor(Math.min(...loc.map((p) => p[1])) - MARGIN), maxZ = Math.ceil(Math.max(...loc.map((p) => p[1])) + MARGIN);
const cols = Math.floor((maxX - minX) / STEP) + 1, rows = Math.floor((maxZ - minZ) / STEP) + 1;

const world = (lat, lng) => {
  const n = 256 * 2 ** Z, s = Math.sin((lat * Math.PI) / 180);
  return [((lng + 180) / 360) * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n];
};
const tiles = new Map();
async function tile(tx, ty) {
  const k = `${tx}/${ty}`;
  if (!tiles.has(k)) {
    const res = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${tx}/${ty}.png`);
    if (!res.ok) throw new Error(`tile ${k}: ${res.status}`);
    tiles.set(k, PNG.sync.read(Buffer.from(await res.arrayBuffer())));
  }
  return tiles.get(k);
}
async function px(wx, wy) {
  const t = await tile(Math.floor(wx / 256), Math.floor(wy / 256));
  const i = ((Math.floor(wy) % 256) * 256 + (Math.floor(wx) % 256)) * 4;
  return t.data[i] * 256 + t.data[i + 1] + t.data[i + 2] / 256 - 32768;
}
async function elevation(lat, lng) { // bilinear between tile pixel centers
  const [wx, wy] = world(lat, lng), x0 = Math.floor(wx - 0.5), y0 = Math.floor(wy - 0.5), fx = wx - 0.5 - x0, fy = wy - 0.5 - y0;
  const [a, b, c, d] = await Promise.all([px(x0, y0), px(x0 + 1, y0), px(x0, y0 + 1), px(x0 + 1, y0 + 1)]);
  return a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + c * (1 - fx) * fy + d * fx * fy;
}

const raw = [];
for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
  const [lat, lng] = localToLatLng(cal, minX + q * STEP, minZ + r * STEP);
  raw.push(await elevation(lat, lng));
}
const base = Math.min(...raw);
const heights = raw.map((h) => +(h - base).toFixed(2));
fs.writeFileSync('public/imagery/dem.json', JSON.stringify({ minX, minZ, step: STEP, cols, rows, base: +base.toFixed(1), heights }));
console.log(`grid ${cols}x${rows}, ${tiles.size} tiles, base ${base.toFixed(1)} m, relief ${Math.max(...heights).toFixed(1)} m`);

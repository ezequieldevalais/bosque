import { it, expect } from 'vitest';
import fs from 'node:fs';
import { PNG } from 'pngjs';
import calibration from '../../public/imagery/calibration.json';
import features from '../../public/imagery/features.json';
import cacheJson from '../../public/imagery/trees-cache.json';
import { cacheKey, fromCache, toCache } from './treecache';
import { plantAll } from './planting';
import { scatterSpecs } from './specs';
import { placeHouses, type HouseSpec } from '../houses';
import type { Calibration } from '../geo';

const cal = calibration as unknown as Calibration;
const houses = placeHouses(cal, (features as any).houses as HouseSpec[]);
const key = cacheKey(cal, features, scatterSpecs());

it('the committed trees-cache.json belongs to the current specs / calibration / features (else: npx vite, open the page, commit the new cache)', () => {
  expect(cacheJson.key).toBe(key);
  expect(fromCache(cacheJson)!.length).toBeGreaterThan(1000);
});
it('key changes with the inputs', () => {
  expect(cacheKey(cal, features, { ...scatterSpecs(), x: 1 })).not.toBe(key);
  expect(cacheKey({ ...cal, perimeterM: 1 }, features, scatterSpecs())).not.toBe(key);
});

it('with the cache plantAll reproduces the same trees, order and ids as computing from an image (synthetic image)', () => {
  const [w, h] = cal.imageSize, data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, dark = (Math.sin(x / 37) + Math.cos(y / 53)) > 0.2; data.set(dark ? [30, 70, 35, 255] : [150, 140, 120, 255], i); }
  const a = plantAll(cal, { data, width: w, height: h }, houses);
  expect(a.scattered.length).toBeGreaterThan(100);
  const b = plantAll(cal, undefined, houses, fromCache(toCache('k', a.scattered)));
  expect(b.trees.map((t) => `${t.id}`)).toEqual(a.trees.map((t) => `${t.id}`));
  expect(b.trees.map((t) => t.sp)).toEqual(a.trees.map((t) => t.sp));
  b.trees.forEach((t, i) => { expect(Math.abs(t.x - a.trees[i].x)).toBeLessThan(2e-4); expect(Math.abs(t.z - a.trees[i].z)).toBeLessThan(2e-4); });
});
it('without cache and without image: no scattered trees, no crash', () => {
  const r = plantAll(cal, undefined, houses);
  expect(r.scattered).toEqual([]); expect(r.trees.length).toBeGreaterThan(10);
});

const img = 'private/imagery/bosque.png';
it.skipIf(!fs.existsSync(img))('the committed cache equals the computation from the real (private) image', () => {
  const png = PNG.sync.read(fs.readFileSync(img));
  const a = plantAll(cal, { data: new Uint8ClampedArray(png.data), width: png.width, height: png.height }, houses);
  const c = plantAll(cal, undefined, houses, fromCache(cacheJson));
  expect(c.trees.length).toBe(a.trees.length);
  expect(c.trees.map((t) => t.id)).toEqual(a.trees.map((t) => t.id));
  expect(c.trees.map((t) => t.sp)).toEqual(a.trees.map((t) => t.sp));
}, 60000);

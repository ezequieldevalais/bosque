import { startScene, type GameView } from './scene';
import { placeHouses, type HouseSpec } from './houses';
import { plantAll } from './elements/planting';
import { scatterSpecs } from './elements/specs';
import { cacheKey, fromCache, toCache } from './elements/treecache';
import { DEV, url } from './url';
import type { Calibration } from './geo';
import type { Dem } from './dem';
import type { Img } from './trees';

/** Loads the terrain, houses and trees and starts the scene. `game`: no builder / walking, Lugares hidden. */
export async function bootWorld(game: boolean): Promise<GameView> {
  const base = url('imagery/');
  const cal: Calibration = await (await fetch(base + 'calibration.json')).json();
  const demRes = await fetch(base + 'dem.json');
  const dem: Dem | undefined = demRes.ok ? await demRes.json() : undefined;
  const features: { houses: HouseSpec[] } = await (await fetch(base + 'features.json')).json();
  const houses = placeHouses(cal, features.houses);

  // The scattered forest needs the private satellite image (never published, never in the build): it is cached in public/imagery/trees-cache.json.
  // Production only reads the cache; the dev server recomputes it (and writes it back) when the inputs changed.
  const key = cacheKey(cal, features, scatterSpecs());
  const cj = await fetch(base + 'trees-cache.json').then((r) => (r.ok ? r.json() : undefined)).catch(() => undefined); // (dev server answers index.html for a missing file)
  let cache = cj?.key === key ? fromCache(cj) : undefined, img: Img | undefined;
  if (!cache && DEV) {
    const r = await fetch(url('__builder/bosque.png')).catch(() => undefined);
    if (r?.ok) {
      const bmp = await createImageBitmap(await r.blob());
      const cv = new OffscreenCanvas(bmp.width, bmp.height), ctx = cv.getContext('2d')!;
      ctx.drawImage(bmp, 0, 0);
      img = ctx.getImageData(0, 0, bmp.width, bmp.height);
    }
  }
  if (!cache && !img && cj) { console.warn('trees-cache.json is out of date (inputs changed) and the private image is not available: using it as is'); cache = fromCache(cj); }
  const { trees, scattered, report } = plantAll(cal, img, houses, cache);
  if (DEV && img && !cache) fetch(url('__builder/trees-cache'), { method: 'POST', body: JSON.stringify(toCache(key, scattered)) }).then((r) => console.info(r.ok ? 'trees-cache.json updated' : 'trees-cache.json NOT written'));
  (window as any).__plantas = report; // debugging: kept / moved / omitted per group

  return startScene(document.getElementById('app')!, cal, dem, base + 'ground.png', houses, trees, game); // ground.png: ver scripts/make-ground.py
}

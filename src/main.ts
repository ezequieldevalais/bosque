import { startScene } from './scene';
import { placeHouses, type HouseSpec } from './houses';
import { scatterTrees } from './trees';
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
const trees = scatterTrees(cal, img, houses.map((h) => ({ x: h.x, z: h.z, r: Math.max(h.w, h.d) / 2 + 3 })));

startScene(document.getElementById('app')!, cal, dem, base + cal.image, houses, trees);

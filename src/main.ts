import { startScene } from './scene';
import { placeHouses, type HouseSpec } from './houses';
import { plantAll } from './elements/planting';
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
const { trees, report } = plantAll(cal, img, houses);
(window as any).__plantas = report; // debugging: kept / moved / omitted per group

startScene(document.getElementById('app')!, cal, dem, base + 'ground.png', houses, trees); // ground.png: ver scripts/make-ground.py

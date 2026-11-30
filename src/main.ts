import { startScene } from './scene';
import type { Calibration } from './geo';
import type { Dem } from './dem';

const base = import.meta.env.BASE_URL + 'imagery/';
const cal: Calibration & { image: string } = await (await fetch(base + 'calibration.json')).json();
const demRes = await fetch(base + 'dem.json');
const dem: Dem | undefined = demRes.ok ? await demRes.json() : undefined;
startScene(document.getElementById('app')!, cal, dem, base + cal.image);

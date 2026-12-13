// Uso: node scripts/plan-race.mjs [--force]   (Lugares 1..5 = cofres lugar-1..lugar-5 de data/user-edits.json)
// Emite en private/race/: recorridos.md (tabla de Recorridos y códigos) y qr.html (15 QR imprimibles).
import fs from 'node:fs';
import QRCode from 'qrcode';
import { lugaresFromEdits } from '../src/race/lugares.ts';
import { generateCodes, planRoutes } from '../src/race/planner.ts';
import { TEAMS } from '../src/race/engine.ts';

const force = process.argv[2] === '--force';
// Regenerar cambia todos los códigos: los QR ya impresos dejarían de servir.
if (fs.existsSync('private/race/config.json') && !force) { console.error('private/race/config.json ya existe: usá --force para regenerar los códigos.'); process.exit(1); }
let places;
try { places = lugaresFromEdits(JSON.parse(fs.readFileSync('data/user-edits.json', 'utf8'))); } catch (e) { console.error(e.message); process.exit(1); }
const { routes, minSeparation } = planRoutes(places);
const codes = generateCodes();

const out = 'private/race';
fs.mkdirSync(out, { recursive: true });
let md = `# Recorridos (separación mínima ${minSeparation.toFixed(1)} m)\n\n| Equipo | Recorrido (Lugar por Pista) |\n|---|---|\n`;
for (const t of TEAMS) md += `| ${t} | ${routes[t].join(' → ')} |\n`;
md += `\n# Códigos QR\n\n| Equipo | Lugar | Código |\n|---|---|---|\n`;
for (const t of TEAMS) for (let p = 1; p <= 5; p++) md += `| ${t} | ${p} | ${codes[t][p]} |\n`;
fs.writeFileSync(`${out}/recorridos.md`, md);
fs.writeFileSync(`${out}/config.json`, JSON.stringify({ routes, codes }, null, 2));

let cards = '';
for (const t of TEAMS) for (let p = 1; p <= 5; p++) {
  const svg = await QRCode.toString(codes[t][p], { type: 'svg', margin: 1, width: 240 });
  cards += `<figure>${svg}<figcaption>Equipo ${t} · Lugar ${p}<br><b>${codes[t][p]}</b></figcaption></figure>\n`;
}
fs.writeFileSync(`${out}/qr.html`, `<!doctype html><meta charset="utf-8"><title>QR</title><style>body{display:flex;flex-wrap:wrap;font:16px sans-serif}figure{margin:8px;text-align:center;break-inside:avoid}b{font:bold 28px monospace;letter-spacing:4px}</style>\n${cards}`);
console.log(md);

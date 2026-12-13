// Fails when dist/ holds something that must not be published (satellite image, photos, notes, exact GPS).
import fs from 'node:fs';
import path from 'node:path';

const dist = process.argv[2] ?? 'dist';
if (!fs.existsSync(dist)) { console.error(`check-dist: ${dist}/ not found (run the build first)`); process.exit(2); }
const BAD_NAME = /(^|\/)(bosque\.png|photos\.json|photo-notes|plan-fotos|aerial)(\/|$)|library\/photos|\.jpe?g$/i;
const GPS = [/-41\.1[0-9]{4,}/, /-71\.3[0-9]{4,}/]; // exact coordinates of the plot area (3-decimal rounding is fine)
const TEXT = /\.(json|js|css|html|map|txt|svg|mjs)$/i;
const problems = [];
for (const page of ['index.html', 'constructor/index.html']) if (!fs.existsSync(path.join(dist, page))) problems.push(`missing page: ${page}`);
const walk = (d) => {
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f), rel = path.relative(dist, p);
    if (fs.statSync(p).isDirectory()) { if (BAD_NAME.test(rel + '/')) problems.push(`forbidden folder: ${rel}`); walk(p); continue; }
    if (BAD_NAME.test(rel)) problems.push(`forbidden file: ${rel}`);
    if (TEXT.test(f)) { const t = fs.readFileSync(p, 'utf8'); for (const re of GPS) { const m = re.exec(t); if (m) problems.push(`GPS-like coordinate "${m[0]}" in ${rel}`); } }
  }
};
walk(dist);
if (problems.length) { console.error('check-dist FAILED:\n - ' + problems.join('\n - ')); process.exit(1); }
const size = (d) => fs.readdirSync(d).reduce((t, f) => { const p = path.join(d, f); return t + (fs.statSync(p).isDirectory() ? size(p) : fs.statSync(p).size); }, 0);
console.log(`check-dist OK: ${(size(dist) / 1e6).toFixed(1)} MB, nothing private in ${dist}/`);

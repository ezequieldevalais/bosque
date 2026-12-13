import { defineConfig, type Plugin } from 'vite';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync, copyFileSync, existsSync } from 'node:fs';
import { isSafeSlug } from './src/builder/slug.ts';
import { precacheUrls } from './src/offline/precache.ts';

const DIR = process.env.BUILDER_DATA ?? 'data'; // BUILDER_DATA=<dir> redirects the dev store (tests)
const FILE = `${DIR}/user-edits.json`;
/** Dev only: the builder mode saves / loads its edits in the repo (data/user-edits.json). */
const builderStore = (): Plugin => ({
  name: 'builder-store',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use('/__builder/save', (req, res) => {
      if (req.method !== 'POST') { res.statusCode = 405; return res.end(); }
      let body = '';
      req.on('data', (d) => { body += d; if (body.length > 5e6) req.destroy(); });
      req.on('end', () => {
        try { JSON.parse(body); mkdirSync(DIR, { recursive: true }); writeFileSync(FILE, body); res.statusCode = 200; res.end('ok'); } catch { res.statusCode = 400; res.end('bad json'); }
      });
    });
    // named versions: data/saves/<slug>.json (GET list, GET / POST / DELETE <slug>)
    server.middlewares.use('/__builder/saves', (req, res) => {
      const slug = decodeURIComponent((req.url ?? '/').split('?')[0].replace(/^\//, ''));
      const done = (code: number, body = '') => { res.statusCode = code; res.end(body); };
      const file = `${DIR}/saves/${slug}.json`;
      if (!slug) {
        if (req.method !== 'GET') return done(405);
        let list: unknown[] = [];
        try { list = readdirSync(`${DIR}/saves`).filter((f) => f.endsWith('.json') && isSafeSlug(f.slice(0, -5))).map((f) => { const j = JSON.parse(readFileSync(`${DIR}/saves/${f}`, 'utf8')); return { slug: f.slice(0, -5), name: j.name ?? f.slice(0, -5), note: j.note ?? '', saved_at: j.saved_at ?? '', count: j.ops?.length ?? 0 }; }); } catch { /* no folder yet */ }
        res.setHeader('content-type', 'application/json'); return done(200, JSON.stringify(list));
      }
      if (!isSafeSlug(slug)) return done(400, 'bad slug');
      if (req.method === 'GET') { try { const t = readFileSync(file); res.setHeader('content-type', 'application/json'); return done(200, t as unknown as string); } catch { return done(404); } }
      if (req.method === 'DELETE') { try { rmSync(file); return done(200, 'ok'); } catch { return done(404); } }
      if (req.method !== 'POST') return done(405);
      let body = '';
      req.on('data', (d) => { body += d; if (body.length > 5e6) req.destroy(); });
      req.on('end', () => { try { if (!Array.isArray(JSON.parse(body).ops)) throw 0; mkdirSync(`${DIR}/saves`, { recursive: true }); writeFileSync(file, body); done(200, 'ok'); } catch { done(400, 'bad json'); } });
    });
    server.middlewares.use('/__builder/load', (_req, res) => {
      try { res.setHeader('content-type', 'application/json'); res.end(readFileSync(FILE)); } catch { res.statusCode = 404; res.end(); }
    });
  },
});

/** Dev only: the private satellite image (not in public/, so never in the build) and the tree-cache writer. */
const devAssets = (): Plugin => ({
  name: 'dev-assets',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use('/__builder/bosque.png', (_req, res) => { try { res.setHeader('content-type', 'image/png'); res.end(readFileSync('private/imagery/bosque.png')); } catch { res.statusCode = 404; res.end(); } });
    server.middlewares.use('/__builder/trees-cache', (req, res) => {
      if (req.method !== 'POST') { res.statusCode = 405; return res.end(); }
      let body = '';
      req.on('data', (d) => { body += d; if (body.length > 5e6) req.destroy(); });
      req.on('end', () => { try { if (JSON.parse(body).version !== 1) throw 0; writeFileSync('public/imagery/trees-cache.json', body); res.end('ok'); } catch { res.statusCode = 400; res.end('bad'); } });
    });
  },
});

/** Build only: publish the author's edits and versions next to the app and keep private things out of dist/. */
const publishData = (): Plugin => {
  let out = 'dist';
  return {
    name: 'publish-data',
    apply: 'build',
    configResolved(c) { out = c.build.outDir; },
    closeBundle() {
      rmSync(`${out}/imagery/bosque.png`, { force: true });
      // approximate centre only (3 decimals ~ 100 m); no source note
      const cp = `${out}/imagery/calibration.json`;
      if (existsSync(cp)) { const c = JSON.parse(readFileSync(cp, 'utf8')); c.centerLatLng = c.centerLatLng.map((v: number) => Math.round(v * 1e3) / 1e3); delete c.note; delete c.image; writeFileSync(cp, JSON.stringify(c)); }
      mkdirSync(`${out}/data/saves`, { recursive: true });
      if (existsSync('data/user-edits.json')) copyFileSync('data/user-edits.json', `${out}/data/user-edits.json`);
      const index: unknown[] = [];
      if (existsSync('data/saves')) for (const f of readdirSync('data/saves').filter((f) => f.endsWith('.json') && isSafeSlug(f.slice(0, -5)))) {
        copyFileSync(`data/saves/${f}`, `${out}/data/saves/${f}`);
        const j = JSON.parse(readFileSync(`data/saves/${f}`, 'utf8'));
        index.push({ slug: f.slice(0, -5), name: j.name ?? f.slice(0, -5), note: j.note ?? '', saved_at: j.saved_at ?? '', count: j.ops?.length ?? 0 });
      }
      writeFileSync(`${out}/data/saves/index.json`, JSON.stringify(index));
    },
  };
};
/** The game's offline validation data (routes + codes) comes from private/race/config.json: served as /race.json in dev, emitted into dist for the build. Private folder stays out of dist otherwise. */
const raceConfig = (): Plugin => ({
  name: 'race-config',
  configureServer(server) { server.middlewares.use('/race.json', (_req, res) => { try { res.setHeader('content-type', 'application/json'); res.end(readFileSync('private/race/config.json')); } catch { res.statusCode = 404; res.end(); } }); },
  generateBundle() { if (existsSync('private/race/config.json')) this.emitFile({ type: 'asset', fileName: 'race.json', source: readFileSync('private/race/config.json', 'utf8') }); },
});
/** Build only: emit sw.js with every file of dist/ (the whole game, ~7 MB) so it runs offline after the first load. Must run after the plugins that touch dist/. */
const serviceWorker = (): Plugin => {
  let out = 'dist';
  const walk = (d: string, pre = ''): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`, `${pre}${e.name}/`) : [pre + e.name]));
  return {
    name: 'service-worker',
    apply: 'build',
    enforce: 'post',
    configResolved(c) { out = c.build.outDir; },
    closeBundle() {
      const list = precacheUrls(walk(out));
      const h = createHash('sha1').update(list.join());
      for (const u of list) if (u !== './') h.update(readFileSync(`${out}/${u.slice(2)}`));
      const version = h.digest('hex').slice(0, 10);
      writeFileSync(`${out}/sw.js`, `const V='carrera-${version}',LIST=${JSON.stringify(list)};
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(V).then(c=>c.addAll(LIST)))});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n!==V).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET')return;e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(r=>r||fetch(e.request)))});
`);
    },
  };
};
export default defineConfig({ base: '/', plugins: [builderStore(), devAssets(), publishData(), raceConfig(), serviceWorker()],
  // two pages in one build: / (the game) and /constructor/ (map + builder)
  build: { rollupOptions: { input: { main: 'index.html', constructor: 'constructor/index.html' } } } });

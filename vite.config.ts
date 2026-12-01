import { defineConfig, type Plugin } from 'vite';
import { mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { isSafeSlug } from './src/builder/slug.ts';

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
export default defineConfig({ plugins: [builderStore()] });

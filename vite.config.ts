import { defineConfig, type Plugin } from 'vite';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const FILE = 'data/user-edits.json';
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
        try { JSON.parse(body); mkdirSync('data', { recursive: true }); writeFileSync(FILE, body); res.statusCode = 200; res.end('ok'); } catch { res.statusCode = 400; res.end('bad json'); }
      });
    });
    server.middlewares.use('/__builder/load', (_req, res) => {
      try { res.setHeader('content-type', 'application/json'); res.end(readFileSync(FILE)); } catch { res.statusCode = 404; res.end(); }
    });
  },
});
export default defineConfig({ plugins: [builderStore()] });

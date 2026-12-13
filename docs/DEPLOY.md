# Deploy to Vercel

Site: root `/` (the game) and `/constructor/` (map + builder). Vite `base` is `/`. Vercel deploys from `main` via its Git integration.

## Build
`npm run build` = typecheck + `vite build` + `scripts/check-dist.mjs` (fails the build if something private reaches `dist/`). `vercel.json` points Vercel at it (output `dist/`), so a failing check blocks the deploy.

## First deploy (manual, once)
```
npx vercel login
npx vercel link                      # create/link the project to ezequieldevalais/bosque
npx vercel git connect               # or connect the repo in the dashboard; production branch: main
npx vercel deploy --prod             # first production deploy (or just push to main)
```
Then open `<url>/` and `<url>/constructor/`.

## Local check of the production build
```
npm run build && npx vite preview --port 4173
```

## What is published
- The app (`dist/`), `imagery/ground.png`, `dem.json`, `features.json`, `trees-cache.json`, a sanitized `calibration.json` (centre rounded to 3 decimals, no source note).
- `data/user-edits.json` and `data/saves/*.json` + `index.json` (read-only "publicadas" in the builder panel). Edit them in the dev server (`npx vite`), commit, push.
- `race.json` (from `private/race/config.json`): ALL Teams' routes and codes, so phones validate offline. Anyone can read it in dev tools; accepted tradeoff (see `src/game.ts`).
- NOT published: the rest of `private/` (satellite image), photos, `library/photos*`, notes.

## The scattered forest (trees-cache.json)
The scattered trees come from the private image. `public/imagery/trees-cache.json` (versioned) holds the result; production only reads it. The dev server recomputes it when its `key` no longer matches (specs / calibration / features / `ALGO_VERSION` in `src/elements/treecache.ts` changed). Commit the updated cache. Tree ids (`<species>:<n>`) depend on that order, so regenerate only when you accept that saved edits on scattered trees may shift.

## Retired
GitHub Pages (`gh-pages` branch, workflow, deploy script). Disable it in Settings -> Pages manually if still on.

## Sync backend (issue #10): provisioning still to do
`api/sync.ts` is one Vercel function (GET = read all, POST = write one key) over a Redis REST store; it holds no game logic (the merge lives in `src/race/engine.ts`). Nothing is provisioned yet. Without it the game works offline as before (the client just fails silently).
1. In the Vercel project: Storage / Marketplace -> add Upstash Redis and connect it to the project (Production + Preview).
2. That sets `KV_REST_API_URL` and `KV_REST_API_TOKEN` (the function also accepts `UPSTASH_REDIS_REST_URL`/`_TOKEN`). Check with `npx vercel env ls`.
3. Redeploy; check `curl <url>/api/sync` returns `{"admin":null,"1":null,...}`.
4. To wipe the race state between events use the Administrator "Reiniciar" (bumps the epoch; no need to touch the store).
Keys: `race:admin` (start time + epoch), `race:1..3` (Pistas reached per team). Plain `vite` dev has no `/api`: sync is skipped there.

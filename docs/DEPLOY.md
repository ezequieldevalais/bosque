# Deploy to GitHub Pages (no GitHub Actions)

Final URL: https://ezequieldevalais.github.io/bosque/

## One-time setup
Repository Settings -> Pages -> Source: **Deploy from a branch** -> Branch `gh-pages`, folder `/ (root)`.

## Deploy
```
npm run build:pages        # tsc + vite build with base /bosque/ + scripts/check-dist.mjs (fails if something private is in dist/)
scripts/deploy-pages.sh --dry-run   # builds and lists what would be uploaded, pushes nothing
scripts/deploy-pages.sh             # same, then force-pushes ONE orphan commit to the `gh-pages` branch
```
The script copies `dist/` (+ `.nojekyll`) into a temporary scratch repository, commits it there with your git identity and force-pushes only `gh-pages`. Your working branch and files are not touched.

## What is published
- The app (`dist/`), `imagery/ground.png` (repainted ground texture), `dem.json`, `features.json`, `trees-cache.json`, a sanitized `calibration.json` (centre rounded to 3 decimals, no source note).
- `data/user-edits.json` (the author's edits, loaded on start) and `data/saves/*.json` + `index.json` (versions, read-only "publicadas" in the builder panel). Edit those in the dev server (`npx vite`), commit them, then redeploy.
- NOT published: `private/imagery/bosque.png` (third-party satellite image, git-ignored, served only by the dev server), photos, `library/photos*`, notes.

## The scattered forest (trees-cache.json)
The scattered trees come from the private image. `public/imagery/trees-cache.json` (versioned) holds the result; production only reads it. The dev server recomputes and rewrites it when its `key` no longer matches (specs / calibration / features / `ALGO_VERSION` in `src/elements/treecache.ts` changed). Commit the updated cache. Tree ids (`<species>:<n>`) depend on that order, so regenerate it only when you accept that saved edits on scattered trees may shift.

## Local check of the production build
```
PAGES_BASE=/bosque/ npm run build:pages && npx vite preview --base /bosque/ --port 4173
# open http://localhost:4173/bosque/
```

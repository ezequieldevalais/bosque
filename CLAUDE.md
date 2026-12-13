## Agent skills

### Issue tracker

Issues live in GitHub Issues (`ezequieldevalais/bosque`), via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.

### Review

Standards para el reviewer: `CODING_STANDARDS.md`. Config de la Carrera generada por `scripts/plan-race.mjs` (entrada: los 5 cofres `lugar-1..5` de `data/user-edits.json`, vía `src/race/lugares.ts`) en `private/race/config.json`.

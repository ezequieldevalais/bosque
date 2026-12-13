import { execFileSync } from 'node:child_process'
import { expect, it } from 'vitest'

// Los scripts de scripts/ corren en Node plano (sin vite): sus imports de src/ deben resolver ahí.
it.each(['./src/race/planner.ts', './src/race/lugares.ts'])('%s se importa desde Node plano', (f) => {
  expect(() => execFileSync('node', ['-e', `import('${f}')`], { stdio: 'pipe' })).not.toThrow()
})

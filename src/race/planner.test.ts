import { describe, expect, it } from 'vitest'
import { TEAMS, initial, step } from './engine'
import { ALPHABET, generateCodes, planRoutes } from './planner'

// 5 Lugares en pentágono de 100 m de radio
const pent: [number, number][] = [0, 1, 2, 3, 4].map((i) => [100 * Math.cos((i * 2 * Math.PI) / 5), 100 * Math.sin((i * 2 * Math.PI) / 5)])
// y uno irregular
const odd: [number, number][] = [[0, 0], [150, 20], [90, 140], [-60, 110], [-120, -30]]

describe.each([['pentagono', pent], ['irregular', odd]])('planRoutes %s', (_n, places) => {
  const { routes, minSeparation } = planRoutes(places)
  it('cada Recorrido visita los 5 Lugares una vez', () => {
    for (const t of TEAMS) expect([...routes[t]].sort()).toEqual([1, 2, 3, 4, 5])
  })
  it('nunca dos Equipos en el mismo Lugar en la misma Pista (finales distintos incluidos)', () => {
    for (let k = 0; k < 5; k++) expect(new Set(TEAMS.map((t) => routes[t][k])).size).toBe(3)
  })
  it('la separación mínima informada es la real y es positiva', () => {
    let m = Infinity
    for (let k = 0; k < 5; k++) for (const a of TEAMS) for (const b of TEAMS) if (a < b) {
      const [p, q] = [places[routes[a][k] - 1], places[routes[b][k] - 1]]
      m = Math.min(m, Math.hypot(p[0] - q[0], p[1] - q[1]))
    }
    expect(minSeparation).toBeCloseTo(m)
    expect(m).toBeGreaterThan(0)
  })
})

describe('generateCodes', () => {
  const codes = generateCodes()
  const all = TEAMS.flatMap((t) => Object.values(codes[t]))
  it('15 códigos únicos de 4 caracteres sin 0/O/1/I', () => {
    expect(all).toHaveLength(15)
    expect(new Set(all).size).toBe(15)
    for (const c of all) expect(c).toMatch(/^[A-HJ-NP-Z2-9]{4}$/)
    expect(ALPHABET).not.toMatch(/[01OI]/)
  })
  it('cada Equipo tiene un código por Lugar 1..5', () => {
    for (const t of TEAMS) expect(Object.keys(codes[t]).map(Number)).toEqual([1, 2, 3, 4, 5])
  })
})

describe('con el motor', () => {
  it('un Equipo completa la Carrera con los Recorridos y códigos planificados', () => {
    const cfg = { routes: planRoutes(pent).routes, codes: generateCodes() }
    for (const t of TEAMS) {
      let s = step(cfg, initial(), { type: 'start', at: 0 }).state
      let out = ''
      cfg.routes[t].forEach((place, i) => { const r = step(cfg, s, { type: 'scan', team: t, code: cfg.codes[t][place], at: i + 1 }); s = r.state; out = r.outcome })
      expect(out).toBe('finished')
    }
  })
})

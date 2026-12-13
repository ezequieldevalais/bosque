import { describe, expect, it } from 'vitest'
import { rivals, Config, decodeReset, decodeStart, encodeReset, encodeStart, Event, initial, merge, PLACES, ranking, restoreState, step, TeamId, view } from './engine'

const routes = { 1: [0, 1, 2, 3, 4], 3: [2, 3, 4, 0, 1], 2: [3, 2, 1, 4, 0] }
const codes = Object.fromEntries([1, 2, 3].map((t) => [t, Object.fromEntries([0, 1, 2, 3, 4].map((p) => [p, `T${t}P${p}`]))])) as Config['codes']
const cfg: Config = { routes, codes }
const run = (evs: Event[]) => evs.reduce((s, e) => step(cfg, s, e).state, initial())
const scan = (team: TeamId, place: number, at: number): Event => ({ type: 'scan', team, code: codes[team][place], at })
const lap = (team: TeamId, t0: number, dt: number): Event[] => routes[team].map((p, i) => scan(team, p, t0 + dt * (i + 1)))

describe('motor de la Carrera', () => {
  it('antes de iniciar no acepta escaneos y no muestra Pista', () => {
    const r = step(cfg, initial(), scan(1, 0, 5))
    expect(r.outcome).toBe('rejected')
    expect(r.state).toEqual(initial())
    expect(view(cfg, initial(), 1)).toMatchObject({ waiting: true, clue: null })
  })
  it('al iniciar muestra la primera Pista como Bandera, sin escanear', () => {
    const s = run([{ type: 'start', at: 100 }])
    expect(view(cfg, s, 2).clue).toEqual({ kind: 'flag', place: 3 })
  })
  it('avanza por los 5 Lugares; la 5.ª Pista es Cofre y cierra el tiempo', () => {
    let s = run([{ type: 'start', at: 0 }, ...lap(1, 0, 10).slice(0, 4)])
    expect(view(cfg, s, 1).clue).toEqual({ kind: 'chest', place: 4 })
    const r = step(cfg, s, scan(1, 4, 50))
    expect(r.outcome).toBe('finished')
    s = r.state
    expect(view(cfg, s, 1)).toMatchObject({ clue: null, totalMs: 50, partials: [10, 10, 10, 10, 10].map((ms) => ({ ms, source: 'scan' })) })
  })
  it('rechaza QR de otro Equipo, fuera de orden y desconocido sin cambiar nada', () => {
    const s = run([{ type: 'start', at: 0 }])
    for (const e of [scan(2, 0, 5), scan(1, 3, 5), { type: 'scan', team: 1, code: 'ZZZZ', at: 5 } as Event])
      expect(step(cfg, s, e)).toEqual({ state: s, outcome: 'rejected' })
  })
  it('un QR repetido no cambia nada', () => {
    const s = run([{ type: 'start', at: 0 }, scan(1, 0, 5)])
    expect(step(cfg, s, scan(1, 0, 9))).toEqual({ state: s, outcome: 'repeated' })
  })
  it('acepta el código escrito en minúsculas y con espacios', () => {
    const s = run([{ type: 'start', at: 0 }])
    expect(step(cfg, s, { type: 'scan', team: 1, code: ' t1p0 ', at: 3 }).outcome).toBe('advanced')
  })
  it('el avance manual queda marcado y no pasa del Lugar 5', () => {
    let s = run([{ type: 'start', at: 0 }, { type: 'manual', team: 3, at: 7 }])
    expect(view(cfg, s, 3).partials).toEqual([{ ms: 7, source: 'manual' }])
    for (let i = 0; i < 6; i++) s = step(cfg, s, { type: 'manual', team: 3, at: 8 + i }).state
    expect(s.reached[3]).toHaveLength(PLACES)
    expect(step(cfg, run([{ type: 'manual', team: 3, at: 1 }]), { type: 'manual', team: 3, at: 2 }).outcome).toBe('rejected')
  })
  it('reinicio vuelve al estado inicial', () => {
    expect(run([{ type: 'start', at: 0 }, scan(1, 0, 5), { type: 'reset', at: 1 }])).toEqual({ ...initial(), epoch: 1 })
  })
  it('ranking: por tiempo del Lugar 5 y luego por Pistas alcanzadas', () => {
    const s = run([{ type: 'start', at: 0 }, ...lap(1, 0, 20), ...lap(3, 0, 10), scan(2, 3, 5), scan(2, 2, 6)])
    expect(ranking(s)).toEqual([
      { team: 3, reached: 5, totalMs: 50 },
      { team: 1, reached: 5, totalMs: 100 },
      { team: 2, reached: 2, totalMs: null },
    ])
  })
  it('recargar conserva el progreso: guardar y restaurar da el mismo estado', () => {
    const s = run([{ type: 'start', at: 0 }, scan(1, 0, 5), { type: 'manual', team: 1, at: 9 }])
    expect(restoreState(JSON.parse(JSON.stringify(s)))).toEqual(s)
  })
  it('un guardado ausente o corrupto vuelve al estado inicial', () => {
    for (const bad of [null, undefined, 'x', 3, {}, { startedAt: 'a', reached: {} }, { startedAt: 1, reached: { 1: [{ at: 'x' }], 2: [], 3: [] } }])
      expect(restoreState(bad)).toEqual(initial())
  })
  it('QR de inicio: lleva la hora de arranque y se decodifica; lo ajeno se descarta', () => {
    expect(encodeStart(1700000000000)).toBe('BOSQUE-START:1700000000000')
    expect(decodeStart(' bosque-start:1700000000000 ')).toBe(1700000000000)
    for (const bad of ['T1P0', 'BOSQUE-START:', 'BOSQUE-START:abc', 'BOSQUE-START:-5']) expect(decodeStart(bad)).toBeNull()
  })
  it('escanear el QR de inicio arranca con la hora del Administrador; reiniciar permite volver a iniciar', () => {
    const at = decodeStart(encodeStart(42))!
    const s = run([{ type: 'start', at }])
    expect(s.startedAt).toBe(42)
    expect(step(cfg, s, { type: 'start', at: 99 }).outcome).toBe('repeated')
    expect(run([{ type: 'start', at }, { type: 'reset', at: 1 }, { type: 'start', at: 7 }]).startedAt).toBe(7)
  })

  describe('merge (sincronización)', () => {
    const a = run([{ type: 'start', at: 10 }, scan(1, 0, 20), scan(1, 1, 30), scan(2, 3, 25)])
    const b = run([{ type: 'start', at: 12 }, scan(1, 0, 22), { type: 'manual', team: 3, at: 40 }])
    it('es conmutativo e idempotente', () => {
      expect(merge(a, b)).toEqual(merge(b, a))
      expect(merge(a, a)).toEqual(a)
      expect(merge(merge(a, b), b)).toEqual(merge(a, b))
    })
    it('un teléfono nuevo se pone al día y la hora de inicio común es la más temprana', () => {
      expect(merge(initial(), a)).toEqual(a)
      expect(merge(a, b).startedAt).toBe(10)
    })
    it('crece sin retroceder: conserva lo más avanzado y el origen manual', () => {
      const m = merge(a, b)
      expect(m.reached[1]).toEqual(a.reached[1])
      expect(m.reached[3]).toEqual([{ at: 40, source: 'manual' }])
      expect(m.reached[2]).toHaveLength(1)
    })
    it('un reinicio posterior gana sobre el estado viejo, en cualquier orden', () => {
      const r = step(cfg, a, { type: 'reset', at: 1000 }).state
      expect(merge(a, r)).toEqual(r)
      expect(merge(r, a)).toEqual(r)
      expect(merge(r, { ...a, epoch: 0 }).startedAt).toBeNull()
    })
    it('un guardado viejo sin epoch se restaura como epoch 0', () => {
      const { epoch, ...old } = a
      expect(restoreState(old)).toEqual(a)
    })
  })
  it('rivales: solo Pista y tiempos parciales de los otros Equipos, nada de ubicacion ni Bandera', () => {
    const s = run([{ type: 'start', at: 0 }, scan(1, 0, 10), scan(1, 1, 25), scan(2, 3, 7)])
    const r = rivals(s, 1)
    expect(r).toEqual([
      { team: 2, pista: 2, partials: [7] },
      { team: 3, pista: 1, partials: [] },
    ])
    expect(Object.keys(r[0]).sort()).toEqual(['partials', 'pista', 'team'])
  })
  it('rivales: sin iniciar no hay Pista; al cerrar el Lugar 5 la Pista es null', () => {
    expect(rivals(initial(), 1)[0]).toEqual({ team: 2, pista: null, partials: [] })
    const s = run([{ type: 'start', at: 0 }, ...lap(2, 0, 10)])
    expect(rivals(s, 1)[0]).toMatchObject({ team: 2, pista: null, partials: [10, 10, 10, 10, 10] })
  })
})

describe('reinicio por QR (respaldo sin red)', () => {
  it('encode/decode del QR de reinicio; no confunde con el de inicio', () => {
    expect(decodeReset(encodeReset(1700000000000))).toBe(1700000000000)
    expect(decodeReset(encodeStart(5))).toBeNull()
    expect(decodeStart(encodeReset(5))).toBeNull()
  })
  it('tras un reinicio se pueden volver a escanear los códigos', () => {
    const s = run([{ type: 'start', at: 0 }, ...lap(1, 0, 5), { type: 'reset', at: 100 }, { type: 'start', at: 200 }, scan(1, 0, 210)])
    expect(s.reached[1].length).toBe(1)
  })
  it('un QR de reinicio ya aplicado no vuelve a borrar el progreso', () => {
    const a = run([{ type: 'reset', at: 100 }, { type: 'start', at: 200 }, scan(1, 0, 210)])
    const r = step(cfg, a, { type: 'reset', at: 100 })
    expect(r.outcome).toBe('rejected')
    expect(r.state).toEqual(a)
  })
})

// Motor de la Carrera: puro, sin DOM. Estado + evento -> estado + resultado.
export type TeamId = 1 | 2 | 3
export type Source = 'scan' | 'manual'
export const TEAMS: TeamId[] = [1, 2, 3]
export const PLACES = 5

export interface Config {
  routes: Record<TeamId, number[]> // Lugar (1..5) por número de Pista
  codes: Record<TeamId, Record<number, string>> // Código QR de cada Equipo en cada Lugar
}
export interface Reach { at: number; source: Source }
export interface RaceState {
  startedAt: number | null
  epoch: number // generación: un reinicio la sube y gana sobre todo lo anterior al sincronizar
  reached: Record<TeamId, Reach[]> // monótono: una entrada por Pista alcanzada
}
export type Event =
  | { type: 'start'; at: number }
  | { type: 'scan'; team: TeamId; code: string; at: number }
  | { type: 'manual'; team: TeamId; at: number }
  | { type: 'reset'; at: number } // at: marca de tiempo del reinicio (epoch)
// 'rejected' no distingue la causa: no revela nada. 'repeated' no cambia el estado.
export type Outcome = 'started' | 'advanced' | 'finished' | 'repeated' | 'rejected' | 'reset'

export const initial = (): RaceState => ({ startedAt: null, epoch: 0, reached: { 1: [], 2: [], 3: [] } })

// Estado guardado en el teléfono: cualquier cosa mal formada vuelve al inicio (no rompe el juego).
export function restoreState(raw: unknown): RaceState {
  const r = raw as RaceState | null | undefined
  const ok = (x: Reach) => Number.isFinite(x?.at) && (x.source === 'scan' || x.source === 'manual')
  const valid = r && typeof r === 'object' && (r.startedAt === null || Number.isFinite(r.startedAt)) && TEAMS.every((t) => Array.isArray(r.reached?.[t]) && r.reached[t].length <= PLACES && r.reached[t].every(ok))
  return valid ? { startedAt: r.startedAt, epoch: Number.isFinite(r.epoch) ? r.epoch : 0, reached: { 1: r.reached[1], 2: r.reached[2], 3: r.reached[3] } } : initial()
}

const norm = (s: string) => s.trim().toUpperCase()

export function step(cfg: Config, s: RaceState, e: Event): { state: RaceState; outcome: Outcome } {
  if (e.type === 'reset') return e.at <= s.epoch ? { state: s, outcome: 'rejected' } : { state: { ...initial(), epoch: e.at }, outcome: 'reset' } // un reinicio ya aplicado (mismo QR) no borra de nuevo
  if (e.type === 'start') {
    if (s.startedAt !== null) return { state: s, outcome: 'repeated' }
    return { state: { ...s, startedAt: e.at }, outcome: 'started' }
  }
  const no = { state: s, outcome: 'rejected' as Outcome }
  if (s.startedAt === null) return no
  const done = s.reached[e.team].length
  if (e.type === 'scan') {
    const code = norm(e.code)
    const place = Object.entries(cfg.codes[e.team]).find(([, c]) => norm(c) === code)?.[0]
    if (place === undefined) return no // otro Equipo o código desconocido
    const route = cfg.routes[e.team]
    const idx = route.indexOf(Number(place))
    if (idx >= 0 && idx < done) return { state: s, outcome: 'repeated' }
    if (idx !== done) return no // fuera de orden
  }
  if (done >= PLACES) return no
  const reached = { ...s.reached, [e.team]: [...s.reached[e.team], { at: e.at, source: e.type === 'scan' ? 'scan' : 'manual' } as Reach] }
  return { state: { ...s, reached }, outcome: done + 1 === PLACES ? 'finished' : 'advanced' }
}

// Une dos estados (de otro teléfono o del servidor): conmutativo, idempotente y monótono dentro de una epoch.
// Gana la epoch mayor; en la misma, el inicio más temprano y, por Pista, la llegada más temprana (desempate por origen).
const pick = (a: Reach, b: Reach) => (a.at !== b.at ? (a.at < b.at ? a : b) : a.source <= b.source ? a : b)
export function merge(a: RaceState, b: RaceState): RaceState {
  if (a.epoch !== b.epoch) return a.epoch > b.epoch ? a : b
  const startedAt = a.startedAt === null ? b.startedAt : b.startedAt === null ? a.startedAt : Math.min(a.startedAt, b.startedAt)
  const team = (t: TeamId) => Array.from({ length: Math.max(a.reached[t].length, b.reached[t].length) }, (_, i) => (a.reached[t][i] && b.reached[t][i] ? pick(a.reached[t][i], b.reached[t][i]) : a.reached[t][i] ?? b.reached[t][i]))
  return { startedAt, epoch: a.epoch, reached: { 1: team(1), 2: team(2), 3: team(3) } }
}

export interface TeamView {
  waiting: boolean
  clue: { kind: 'beacon' | 'chest'; place: number } | null // una sola Pista a la vez
  partials: { ms: number; source: Source }[]
  totalMs: number | null // se cierra con el Lugar 5
}

export function view(cfg: Config, s: RaceState, team: TeamId): TeamView {
  const r = s.reached[team]
  const start = s.startedAt
  const partials = start === null ? [] : r.map((x, i) => ({ ms: x.at - (i ? r[i - 1].at : start), source: x.source }))
  const finished = r.length === PLACES
  return {
    waiting: start === null,
    clue: start === null || finished ? null : { kind: r.length === PLACES - 1 ? 'chest' : 'beacon', place: cfg.routes[team][r.length] },
    partials,
    totalMs: finished && start !== null ? r[PLACES - 1].at - start : null,
  }
}

// Lo único que un Equipo puede saber de los otros: número de Pista (null si no inició o ya cerró) y tiempos parciales.
export function rivals(s: RaceState, team: TeamId): { team: TeamId; pista: number | null; partials: number[] }[] {
  return TEAMS.filter((t) => t !== team).map((t) => {
    const r = s.reached[t]
    const start = s.startedAt
    return { team: t, pista: start === null || r.length === PLACES ? null : r.length + 1, partials: start === null ? [] : r.map((x, i) => x.at - (i ? r[i - 1].at : start)) }
  })
}

// Primero quienes cerraron (menor tiempo), luego por Pistas alcanzadas.
export function ranking(s: RaceState): { team: TeamId; reached: number; totalMs: number | null }[] {
  const rows = TEAMS.map((team) => {
    const r = s.reached[team]
    return { team, reached: r.length, totalMs: r.length === PLACES && s.startedAt !== null ? r[PLACES - 1].at - s.startedAt : null, last: r.length ? r[r.length - 1].at : Infinity }
  })
  rows.sort((a, b) => (a.totalMs ?? Infinity) - (b.totalMs ?? Infinity) || b.reached - a.reached || a.last - b.last)
  return rows.map(({ team, reached, totalMs }) => ({ team, reached, totalMs }))
}

// QR de inicio de respaldo (sin red): lleva la hora común de arranque que fija el Administrador.
const START = 'BOSQUE-START:'
export const encodeStart = (at: number) => START + at
const RESET = 'BOSQUE-RESET:'
export const encodeReset = (at: number) => RESET + at
export function decodeReset(raw: string): number | null {
  const t = raw.trim().toUpperCase()
  const at = Number(t.slice(RESET.length))
  return t.startsWith(RESET) && t.length > RESET.length && Number.isFinite(at) && at > 0 ? at : null
}
export function decodeStart(raw: string): number | null {
  const t = raw.trim().toUpperCase()
  if (!t.startsWith(START)) return null
  const at = Number(t.slice(START.length))
  return t.length > START.length && Number.isFinite(at) && at > 0 ? at : null
}

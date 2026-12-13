// Planificador de Recorridos y Códigos QR: puro (el azar se inyecta).
import { PLACES, TEAMS, type Config, type TeamId } from './engine.ts'

export const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // sin 0/O/1/I

type Pt = [number, number] // metros locales
const perms = (a: number[]): number[][] => (a.length <= 1 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p])))
const ALL = perms([0, 1, 2, 3, 4])

// Lugares numerados 1..5 según el orden de `places`. Equipos 1 y 3 recorren el anillo (orden angular)
// hacia adelante desfasados 2 o 3 Lugares; el 2 va hacia atrás en al menos 2 de sus 4 pasos ("casi" contramano).
export function planRoutes(places: Pt[]): { routes: Config['routes']; minSeparation: number } {
  if (places.length !== PLACES) throw new Error(`se necesitan ${PLACES} Lugares`)
  const cx = places.reduce((s, p) => s + p[0], 0) / PLACES, cz = places.reduce((s, p) => s + p[1], 0) / PLACES
  const ccw = [0, 1, 2, 3, 4].sort((a, b) => Math.atan2(places[a][1] - cz, places[a][0] - cx) - Math.atan2(places[b][1] - cz, places[b][0] - cx))
  const d = (a: number, b: number) => Math.hypot(places[a][0] - places[b][0], places[a][1] - places[b][1])
  let best: { r: number[][]; sep: number } | null = null
  for (const ring of [ccw, [...ccw].reverse()]) {
    const pos = (p: number) => ring.indexOf(p)
    const fwd = (s: number) => [0, 1, 2, 3, 4].map((k) => ring[(s + k) % PLACES])
    for (let s = 0; s < PLACES; s++) for (const off of [2, 3]) {
      const a = fwd(s), c = fwd(s + off)
      for (const b of ALL) {
        if (b.filter((p, k) => k && (pos(b[k - 1]) - pos(p) + PLACES) % PLACES === 1).length < 2) continue
        let sep = Infinity
        for (let k = 0; k < PLACES; k++) {
          if (a[k] === b[k] || b[k] === c[k]) { sep = -1; break }
          sep = Math.min(sep, d(a[k], b[k]), d(b[k], c[k]), d(a[k], c[k]))
        }
        if (sep > (best?.sep ?? 0)) best = { r: [a, b, c], sep }
      }
    }
  }
  if (!best) throw new Error('no hay Recorridos válidos para estos Lugares')
  const [a, b, c] = best.r.map((r) => r.map((p) => p + 1))
  return { routes: { 1: a, 2: b, 3: c }, minSeparation: best.sep }
}

export function generateCodes(rand: () => number = Math.random): Config['codes'] {
  const used = new Set<string>()
  const make = () => {
    for (;;) {
      const c = Array.from({ length: 4 }, () => ALPHABET[Math.floor(rand() * ALPHABET.length)]).join('')
      if (!used.has(c)) return used.add(c) && c
    }
  }
  const codes = {} as Config['codes']
  for (const t of TEAMS as TeamId[]) codes[t] = Object.fromEntries([1, 2, 3, 4, 5].map((p) => [p, make()]))
  return codes
}

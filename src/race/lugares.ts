// Posiciones de los Lugares 1..5 (metros locales [x,z]) desde los cofres del constructor (data/user-edits.json).
// Reutilizable por el juego: lugaresFromEdits(await (await fetch(...)).json()).
type Op = { op: string; id: string; category?: string; species?: string; x?: number; z?: number }

export function lugaresFromEdits(edits: { ops: Op[] }): [number, number][] {
  const byId = new Map<string, Op>()
  for (const o of edits.ops) {
    if (o.op === 'delete') byId.delete(o.id)
    else if (o.op === 'move') { const c = byId.get(o.id); if (c) byId.set(o.id, { ...c, x: o.x, z: o.z }) }
    else if (o.op === 'add' && o.category === 'cofre') byId.set(o.id, o)
  }
  const out: [number, number][] = []
  for (let n = 1; n <= 5; n++) {
    const m = [...byId.values()].filter((o) => o.species === `lugar-${n}`)
    if (m.length > 1) throw new Error(`Lugar ${n} repetido (${m.length} cofres)`)
    if (!m.length) throw new Error(`Falta el cofre del Lugar ${n} (lugar-${n}) en el constructor`)
    out.push([m[0].x!, m[0].z!])
  }
  return out
}

/** Nombre de cada Lugar (índice 1..5), puesto por el autor. Se muestra solo al alcanzarlo, nunca antes. */
export const LUGAR_NOMBRES: Record<number, string> = {
  1: 'Cancha de fútbol',
  2: 'Tanque de agua',
  3: 'Casa del árbol abandonada',
  4: 'Arena de gladiadores',
  5: 'Pasillo de abetos secreto',
}

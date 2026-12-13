import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { lugaresFromEdits } from './lugares.ts'

const add = (n: number, x = n, z = -n, id = `add-${n}`) => ({ op: 'add', id, category: 'cofre', species: `lugar-${n}`, x, z })
const five = [1, 2, 3, 4, 5].map((n) => add(n))

describe('lugaresFromEdits', () => {
  it('devuelve las posiciones x/z de los Lugares 1..5 en orden', () => {
    expect(lugaresFromEdits({ ops: [...five].reverse() })).toEqual([[1, -1], [2, -2], [3, -3], [4, -4], [5, -5]])
  })
  it('respeta move y delete sobre un cofre', () => {
    const ops = [...five, { op: 'move', id: 'add-2', x: 9, z: 8 }]
    expect(lugaresFromEdits({ ops })[1]).toEqual([9, 8])
    expect(() => lugaresFromEdits({ ops: [...five, { op: 'delete', id: 'add-3' }] })).toThrow(/Lugar 3/)
  })
  it('falla con mensaje claro si falta un cofre', () => {
    expect(() => lugaresFromEdits({ ops: five.slice(0, 4) })).toThrow(/Lugar 5/)
  })
  it('falla si un número está repetido', () => {
    expect(() => lugaresFromEdits({ ops: [...five, add(2, 0, 0, 'add-x')] })).toThrow(/repetido.*2/)
  })
  it('lee los 5 cofres de data/user-edits.json', () => {
    expect(lugaresFromEdits(JSON.parse(readFileSync('data/user-edits.json', 'utf8')))).toHaveLength(5)
  })
})

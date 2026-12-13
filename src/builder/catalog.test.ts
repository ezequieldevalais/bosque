import { it, expect } from 'vitest';
import { buildCatalog, findItem, scaleForHeight, searchCatalog, STONE_SIZES_CM } from './catalog';
import { specsOf } from '../elements/specs';

const cat = buildCatalog(specsOf);

it('every tree / shrub species of the specs is in the catalog, with the spec heights', () => {
  for (const [type, c] of [['arboles', 'arboles'], ['arbustos-plantas', 'arbustos']] as const)
    for (const s of Object.values(specsOf(type))) {
      const i = findItem(cat, c, s.id)!;
      expect(i, s.id).toBeTruthy();
      expect(i.h!.min).toBeLessThanOrEqual(i.h!.typ); expect(i.h!.typ).toBeLessThanOrEqual(i.h!.max);
    }
  expect(findItem(cat, 'arboles', 'abeto-azul-ejemplar')!.h).toEqual({ min: 7, typ: 9, max: 12 });
});

it('stones (20/35/55/70), patches, furniture and buildable constructions', () => {
  for (const n of STONE_SIZES_CM) expect(findItem(cat, 'piedras', `canto-rodado-${n}`)).toBeTruthy();
  expect(findItem(cat, 'piedras', 'piedra-suelta')).toBeTruthy();
  expect(findItem(cat, 'pasto', 'parche-cesped-diente-de-leon')).toBeTruthy();
  for (const id of ['poste-baliza-luz', 'mesa-madera', 'banco-madera', 'brasero', 'trampolin', 'senal-curva']) expect(findItem(cat, 'mobiliario', id), id).toBeTruthy();
  expect(findItem(cat, 'construcciones', 'trailer')).toBeTruthy();
  expect(findItem(cat, 'construcciones', 'pozo-concreto')).toBeUndefined();
});

it('species are unique per category; search and height scale', () => {
  expect(new Set(cat.map((i) => i.category + i.species)).size).toBe(cat.length);
  expect(searchCatalog(cat, 'azul').every((i) => /azul/i.test(i.label + i.species))).toBe(true);
  const i = findItem(cat, 'arboles', 'abeto-azul-ejemplar')!;
  expect(scaleForHeight(i, 'max')).toBeCloseTo(12 / 9);
});

it('cofres: the 5 Lugares, numbered 1..5', () => {
  expect(cat.filter((i) => i.category === 'cofre').map((i) => i.label)).toEqual([1, 2, 3, 4, 5].map((n) => `Lugar ${n}`));
});

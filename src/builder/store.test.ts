import { it, expect } from 'vitest';
import calibration from '../../public/imagery/calibration.json';
import { chooseSource, parse, serialize, VERSION } from './store';
import type { Op } from './ops';
import type { Calibration } from '../geo';

const cal = calibration as unknown as Calibration;
const ops: Op[] = [{ op: 'move', id: 'a:0', x: 3.12345, z: -4 }, { op: 'add', id: 'add-1', category: 'piedras', species: 'canto-rodado-35', x: 1, z: 2, rot_deg: 0, scale: 1, seed: 5 }];

it('round trip keeps the ops, adds px and the version', () => {
  const f = serialize(ops, cal, new Date('2026-01-01T00:00:00Z'));
  expect(f.version).toBe(VERSION);
  const back = parse(JSON.stringify(f), cal).file;
  expect(back.ops).toEqual(f.ops);
  expect((back.ops[0] as any).px).toHaveLength(2);
  expect((back.ops[0] as any).x).toBe(3.123);
});

it('older / px-only files load; unknown ops are dropped; newer versions and garbage are refused', () => {
  const r = parse({ ops: [{ op: 'move', id: 'a', px: [1500, 800] }, { op: 'wat', id: 'b' }] }, cal);
  expect(r.file.ops).toHaveLength(1); expect(r.dropped).toBe(1);
  expect((r.file.ops[0] as any).x).toBeTypeOf('number');
  expect(() => parse({ version: VERSION + 1, ops: [] }, cal)).toThrow(/newer/);
  expect(() => parse('{"a":1}', cal)).toThrow();
});

it('newer saved_at wins between the project file and localStorage', () => {
  const f = (t: string) => ({ version: 1, saved_at: t, ops: [] });
  expect(chooseSource(f('2026-02'), f('2026-01')).source).toBe('archivo del proyecto');
  expect(chooseSource(f('2026-01'), f('2026-02')).source).toBe('localStorage');
  expect(chooseSource(undefined, f('2026-02')).source).toBe('localStorage');
  expect(chooseSource().source).toBe('ninguna');
});

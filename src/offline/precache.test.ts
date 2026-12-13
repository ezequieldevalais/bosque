import { describe, expect, it } from 'vitest';
import { canStart, precacheUrls } from './precache';

describe('precacheUrls', () => {
  it('includes the game, excludes sw.js, constructor, saves and maps', () => {
    const r = precacheUrls(['index.html', 'sw.js', 'assets/a.js', 'assets/a.js.map', 'constructor/index.html', 'data/saves/x.json', 'data/user-edits.json', 'race.json']);
    expect(r).toEqual(['./', './assets/a.js', './data/user-edits.json', './index.html', './race.json']);
  });
});
describe('canStart', () => {
  it('needs download and camera; GPS never blocks', () => {
    expect(canStart({ downloaded: true, gps: false, camera: true })).toBe(true);
    for (const k of ['downloaded', 'camera'] as const) expect(canStart({ downloaded: true, gps: true, camera: true, [k]: false })).toBe(false);
  });
});

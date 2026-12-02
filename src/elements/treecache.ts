import type { PlacedTree } from './tree';

/** Bump when scatterTrees / the clearance of the scattered trees changes its algorithm. */
export const ALGO_VERSION = 1;
export type TreeCache = { version: 1; key: string; trees: { x: number; z: number; h: number; sp: string }[] };

// FNV-1a, enough to notice changed inputs
export const hash = (s: string): string => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16).padStart(8, '0'); };

/** Fingerprint of everything the scattered forest depends on (besides the image): algorithm version, calibration geometry, features and the specs that shape roads / buildings / plants. Furniture and stones do not matter. */
export function cacheKey(cal: { imageSize: unknown; cornersPx: unknown; perimeterM: number }, features: unknown, specs: Record<string, unknown>): string {
  return `${ALGO_VERSION}-${hash(JSON.stringify([cal.imageSize, cal.cornersPx, cal.perimeterM, features, specs]))}`;
}
const r = (v: number) => Math.round(v * 1e4) / 1e4;
export const toCache = (key: string, trees: PlacedTree[]): TreeCache => ({ version: 1, key, trees: trees.map((t) => ({ x: r(t.x), z: r(t.z), h: r(t.h), sp: t.sp })) });
/** Cache -> list for plantAll (null when malformed). */
export const fromCache = (c: unknown): PlacedTree[] | undefined => { const j = c as TreeCache; return j?.version === 1 && Array.isArray(j.trees) ? j.trees : undefined; };

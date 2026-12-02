// Specs are bundled at build time (library/specs is versioned; photos are not).
const mods = import.meta.glob('../../library/specs/*/*.json', { eager: true, import: 'default' }) as Record<string, any>;

/** All specs of one type folder (casas, arboles, ...), keyed by id. */
export function specsOf(type: string): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(mods)) if (k.includes(`/specs/${type}/`)) out[v.id] = v;
  return out;
}

/** spec numbers come as plain value or {value, range}. */
export const num = (v: any, fallback: number): number => (typeof v === 'number' ? v : v && typeof v.value === 'number' ? v.value : fallback);

export const mulberry32 = (a: number) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** Specs that shape the scattered forest (everything but furniture / stones), keyed by path: input of the tree-cache key. */
export const scatterSpecs = (): Record<string, any> => Object.fromEntries(Object.entries(mods).filter(([k]) => !/\/specs\/(mobiliario|piedras-borde)\//.test(k)).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k.replace(/^.*\/specs\//, ''), v]));

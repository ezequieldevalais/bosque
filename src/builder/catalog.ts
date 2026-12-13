import { num } from '../elements/specs';

export type Category = 'arboles' | 'arbustos' | 'piedras' | 'pasto' | 'mobiliario' | 'construcciones' | 'cofre';
export type Kind = 'tree' | 'stone' | 'patch' | 'prop' | 'pole' | 'construccion' | 'cofre';
export type CatItem = { category: Category; species: string; spec: string; kind: Kind; label: string; h?: { min: number; typ: number; max: number }; sizeCm?: number; removable?: boolean };
export const CATEGORY_LABEL: Record<Category, string> = { arboles: 'Árboles', arbustos: 'Arbustos y plantas', piedras: 'Piedras', pasto: 'Pasto y flores (parche)', mobiliario: 'Mobiliario y removibles', construcciones: 'Construcciones', cofre: 'Cofres (Lugares de la Carrera)' };
export const STONE_SIZES_CM = [20, 35, 55, 70];
export const BUILDABLE = ['trailer', 'choza', 'cabana', 'invernadero', 'gimnasio', 'tanque']; // pozo / cancha / pasillo are tied to the terrain mesh

const heights = (s: any) => { const typ = num(s.dimensions?.height_m, 0), r = s.dimensions?.height_m?.range ?? [typ * 0.8, typ * 1.2]; return { min: r[0] as number, typ, max: r[1] as number }; };

/** Whole catalog from the specs: any new species spec shows up by itself. `get(type)` = specs of a folder keyed by id (specsOf). */
export function buildCatalog(get: (type: string) => Record<string, any>): CatItem[] {
  const out: CatItem[] = [];
  for (const [cat, type] of [['arboles', 'arboles'], ['arbustos', 'arbustos-plantas']] as const)
    for (const s of Object.values(get(type))) if (s.dimensions?.height_m) out.push({ category: cat, species: s.id, spec: s.id, kind: 'tree', label: s.name ?? s.id, h: heights(s) });
  const st = Object.values(get('piedras-borde'))[0];
  if (st) {
    for (const n of STONE_SIZES_CM) out.push({ category: 'piedras', species: `canto-rodado-${n}`, spec: st.id, kind: 'stone', label: `Canto rodado ${n} cm`, sizeCm: n });
    out.push({ category: 'piedras', species: 'piedra-suelta', spec: st.id, kind: 'stone', label: 'Piedra suelta (tamaño variable)' });
  }
  for (const s of Object.values(get('pasto-suelo'))) if (s.id !== 'isla-empalme-s4') out.push({ category: 'pasto', species: `parche-${s.id}`, spec: s.id, kind: 'patch', label: `Parche: ${s.name ?? s.id}` });
  for (const s of Object.values(get('mobiliario'))) {
    if (s.id === 'poste-baliza-luz') out.push({ category: 'mobiliario', species: s.id, spec: s.id, kind: 'pole', label: s.name ?? s.id, removable: false });
    else if (s.model_parts && s.placement?.items) out.push({ category: 'mobiliario', species: s.id, spec: s.id, kind: 'prop', label: s.name ?? s.id, removable: s.removable !== false });
  }
  for (const s of Object.values(get('construcciones'))) if (BUILDABLE.includes(s.kind) && s.placement?.w_m) out.push({ category: 'construcciones', species: s.id, spec: s.id, kind: 'construccion', label: s.name ?? s.id, removable: s.render_hints?.removable === true });
  for (let n = 1; n <= 5; n++) out.push({ category: 'cofre', species: `lugar-${n}`, spec: `lugar-${n}`, kind: 'cofre', label: `Lugar ${n}` }); // Lugares numbered 1..5
  return out;
}

export const findItem = (cat: CatItem[], category: string, species: string): CatItem | undefined => cat.find((i) => i.category === category && i.species === species);
export const searchCatalog = (cat: CatItem[], q: string): CatItem[] => { const t = q.trim().toLowerCase(); return t ? cat.filter((i) => `${i.label} ${i.species}`.toLowerCase().includes(t)) : cat; };
/** op `scale` for a chosen height: scale 1 = the spec's typical height. */
export const scaleForHeight = (i: CatItem, which: 'min' | 'typ' | 'max'): number => (i.h && i.h.typ ? i.h[which] / i.h.typ : 1);

import type { SaveMeta } from './saves';
import { CATEGORY_LABEL, searchCatalog, type CatItem, type Category } from './catalog';

export type Row = { id: string; kind: string; category: string; species: string; label: string; x: number; z: number; px: [number, number]; rot: number; k: number; h?: number; extra: [string, string][]; movable: boolean; rotatable: boolean; scalable: boolean; added: boolean };
export type Opts = { snap: number; policy: 'avisar' | 'iman' | 'rechazar'; force: boolean; height: 'typ' | 'min' | 'max' | 'rnd' };
export type Handlers = {
  pick(item: CatItem | undefined): void; undo(): void; redo(): void; exportJson(): void; importText(t: string): void; reset(): void; saveProject(): void;
  saveVersion(name: string, note: string): void; loadVersion(slug: string): void; overwriteVersion(slug: string): void; deleteVersion(slug: string): void;
  field(f: 'x' | 'z' | 'rot' | 'k' | 'h', v: number): void; duplicate(): void; del(): void; opts(o: Opts): void;
};
export const KEYS: [string, string][] = [['B', 'entrar / salir del modo'], ['clic', 'seleccionar (Shift: varios)'], ['arrastrar', 'mover pegado al suelo (Shift: eje fijo, Alt: sin snap)'], ['Q / E', 'rotar -15° / +15° (Shift: 1°); Alt+rueda también'], ['+ / -', 'escala x1,1 / ÷1,1'], ['D', 'duplicar'], ['Supr', 'borrar'], ['Ctrl+Z / Ctrl+Shift+Z', 'deshacer / rehacer'], ['Esc', 'cancelar colocación / deseleccionar'], ['Shift+arrastre', 'pincel (con un elemento del catálogo elegido)'], ['G T L R H', 'siguen igual (F y P no se usan en este modo)']];

const CSS = `#builder{position:fixed;right:0;top:0;bottom:0;width:310px;background:rgba(18,22,18,.93);color:#e8efe4;font:12px/1.35 system-ui,sans-serif;overflow:auto;display:none;padding:8px;box-sizing:border-box;z-index:5}
#builder h3{margin:10px 0 4px;font-size:12px;color:#9fd18b;text-transform:uppercase;letter-spacing:.05em}#builder button,#builder select,#builder input{font:inherit}
#builder button{background:#2f4a2a;color:#fff;border:1px solid #4d7a43;border-radius:3px;padding:3px 7px;cursor:pointer;margin:1px}#builder button:hover{background:#3d6335}#builder button.on{background:#b8860b}
#builder input[type=number],#builder input[type=search],#builder select{background:#101410;color:#fff;border:1px solid #3a4a36;border-radius:3px;padding:2px 4px}#builder input[type=number]{width:70px}
#builder .cat{max-height:230px;overflow:auto;border:1px solid #2c382a;padding:2px}#builder .cat b{display:block;margin-top:4px;color:#c9d9c0}#builder .cat button{display:block;width:100%;text-align:left;margin:1px 0}
#builder table{border-collapse:collapse;width:100%}#builder td{padding:1px 3px}#builder .warn{color:#ff7b6b}#builder .dim{color:#93a38d}#builder kbd{background:#2a3327;border-radius:3px;padding:0 4px}`;

/** Side panel of the builder mode: legend, catalog (categories + search), options, selection properties, history / persistence buttons. */
export function createPanel(catalog: CatItem[], h: Handlers) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const el = document.createElement('div'); el.id = 'builder';
  el.innerHTML = `<div><b>MODO CONSTRUCTOR</b> <span class="dim">(B para salir)</span></div><div class="dim" id="bsrc"></div><div id="bstatus"></div>
<h3>Catálogo</h3><input type="search" id="bq" placeholder="buscar especie…" style="width:100%;box-sizing:border-box"><div class="cat" id="bcat"></div>
<div id="bsel0" class="dim"></div>
<h3>Opciones</h3><table>
<tr><td>Snap grilla</td><td><select id="bsnap"><option value="0">sin snap</option><option value="0.5">0,5 m</option><option value="1">1 m</option><option value="2">2 m</option></select></td></tr>
<tr><td>Calle / edificio</td><td><select id="bpol"><option value="avisar">avisar (tinte rojo)</option><option value="iman">imán (punto libre)</option><option value="rechazar">rechazar</option></select></td></tr>
<tr><td>Forzar</td><td><input type="checkbox" id="bforce"> ignorar imán / rechazo</td></tr>
<tr><td>Altura nueva</td><td><select id="bh"><option value="typ">típica</option><option value="min">mínima</option><option value="max">máxima</option><option value="rnd">aleatoria</option></select></td></tr></table>
<h3>Selección</h3><div id="bsel"></div>
<h3>Versiones</h3><div class="dim" id="bvmode"></div><div id="bvcur"></div><div><input type="text" id="bvname" placeholder="nombre de la versión" maxlength="60" style="width:100%;box-sizing:border-box"><input type="text" id="bvnote" placeholder="nota (opcional)" maxlength="200" style="width:100%;box-sizing:border-box;margin-top:2px"><button id="bvsave">Guardar versión</button></div><div id="bvlist"></div>
<h3>Ediciones</h3><div><button id="bund">Deshacer</button><button id="bred">Rehacer</button><button id="bdup">Duplicar</button><button id="bdel">Borrar</button></div>
<div><button id="bexp">Exportar JSON</button><button id="bimp">Importar JSON</button><button id="bsave">Guardar en el proyecto</button><button id="breset">Volver al original</button><input type="file" id="bfile" accept=".json" style="display:none"></div><div class="dim" id="bcount"></div>
<h3>Teclas</h3><table>${KEYS.map(([k, d]) => `<tr><td><kbd>${k}</kbd></td><td>${d}</td></tr>`).join('')}</table>`;
  document.body.appendChild(el);
  const $ = <T extends HTMLElement>(id: string) => el.querySelector<T>('#' + id)!;
  const opts = (): Opts => ({ snap: +$<HTMLSelectElement>('bsnap').value, policy: $<HTMLSelectElement>('bpol').value as Opts['policy'], force: $<HTMLInputElement>('bforce').checked, height: $<HTMLSelectElement>('bh').value as Opts['height'] });
  for (const id of ['bsnap', 'bpol', 'bforce', 'bh']) $(id).addEventListener('change', () => h.opts(opts()));
  let chosen: CatItem | undefined;
  const drawCat = () => {
    const box = $('bcat'), items = searchCatalog(catalog, $<HTMLInputElement>('bq').value); box.textContent = '';
    for (const cat of Object.keys(CATEGORY_LABEL) as Category[]) {
      const mine = items.filter((i) => i.category === cat); if (!mine.length) continue;
      const b = document.createElement('b'); b.textContent = CATEGORY_LABEL[cat]; box.appendChild(b);
      for (const i of mine) { const btn = document.createElement('button'); btn.textContent = i.label; if (chosen === i) btn.className = 'on'; btn.onclick = () => { chosen = chosen === i ? undefined : i; h.pick(chosen); drawCat(); }; box.appendChild(btn); }
    }
  };
  $('bq').addEventListener('input', drawCat); drawCat();
  const click = (id: string, f: () => void) => ($(id).onclick = f);
  click('bund', h.undo); click('bred', h.redo); click('bdup', h.duplicate); click('bdel', h.del); click('bexp', h.exportJson); click('bsave', h.saveProject); click('breset', h.reset);
  click('bvsave', () => { h.saveVersion($<HTMLInputElement>('bvname').value, $<HTMLInputElement>('bvnote').value); });
  click('bimp', () => $<HTMLInputElement>('bfile').click());
  $<HTMLInputElement>('bfile').onchange = async (e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) h.importText(await f.text()); (e.target as HTMLInputElement).value = ''; };
  const field = (f: 'x' | 'z' | 'rot' | 'k' | 'h', label: string, v: number | undefined, on: boolean, step: string) => v === undefined ? '' : `<tr><td>${label}</td><td><input type="number" data-f="${f}" step="${step}" value="${Math.round(v * 1000) / 1000}" ${on ? '' : 'disabled'}></td></tr>`;
  $('bsel').addEventListener('change', (e) => { const t = e.target as HTMLInputElement; if (t.dataset.f && t.value !== '') h.field(t.dataset.f as any, +t.value); });
  return {
    el, show: (on: boolean) => { el.style.display = on ? 'block' : 'none'; },
    chosen: (i: CatItem | undefined) => { chosen = i; drawCat(); },
    status: (t: string, warn = false) => { $('bstatus').innerHTML = t ? `<span class="${warn ? 'warn' : 'dim'}">${t}</span>` : ''; },
    source: (t: string) => { $('bsrc').textContent = t; },
    counts: (n: number, canUndo: boolean, canRedo: boolean) => { $('bcount').textContent = `${n} operaciones de edición`; $<HTMLButtonElement>('bund').disabled = !canUndo; $<HTMLButtonElement>('bred').disabled = !canRedo; },
    versions(list: SaveMeta[], mode: string, loaded: string | undefined, modified: boolean) {
      $('bvmode').textContent = mode === 'proyecto' ? 'Se guardan en data/saves/ (dev server).' : mode === 'publicado' ? 'Sitio publicado: tus cambios se guardan solo en tu navegador (Exportar). Las versiones "publicadas" son del autor y solo se pueden cargar.' : 'Sin dev server: se guardan en el localStorage del navegador; usá Exportar / Importar para respaldo.';
      $('bvcur').innerHTML = loaded ? `Cargada: <b>${loaded}</b>${modified ? ' <span class="warn">· modificada</span>' : ' <span class="dim">· sin cambios</span>'}` : '<span class="dim">ninguna versión cargada</span>';
      const box = $('bvlist'); box.textContent = '';
      if (!list.length) { box.innerHTML = '<span class="dim">sin versiones guardadas</span>'; return; }
      for (const v of list) {
        const row = document.createElement('div'); row.style.cssText = 'border-top:1px solid #2c382a;padding:3px 0';
        const t = document.createElement('div'); t.textContent = `${v.name} · ${v.saved_at.slice(0, 16).replace('T', ' ')} · ${v.count} ops${v.note ? ' · ' + v.note : ''}${v.published ? ' · publicada' : ''}`; row.appendChild(t);
        for (const [label, fn] of (v.published ? [['Cargar', h.loadVersion]] : [['Cargar', h.loadVersion], ['Sobrescribir', h.overwriteVersion], ['Borrar', h.deleteVersion]]) as [string, (s: string) => void][]) { const b = document.createElement('button'); b.textContent = label; b.onclick = () => fn(v.slug); row.appendChild(b); }
        box.appendChild(row);
      }
    },
    placing: (t: string) => { $('bsel0').textContent = t; },
    selection(rows: Row[], issue?: string) {
      if (!rows.length) { $('bsel').innerHTML = '<span class="dim">nada seleccionado</span>'; return; }
      const r = rows[0];
      $('bsel').innerHTML = `${rows.length > 1 ? `<div><b>${rows.length} seleccionados</b> (se muestra el primero)</div>` : ''}<table><tr><td>id</td><td>${r.id}</td></tr><tr><td>tipo</td><td>${r.kind} · ${r.category}</td></tr><tr><td>especie</td><td>${r.label} <span class="dim">(${r.species})</span></td></tr>
${field('x', 'X este (m)', r.x, r.movable, '0.1')}${field('z', 'Z sur (m)', r.z, r.movable, '0.1')}<tr><td>px (bosque.png)</td><td>${r.px[0].toFixed(0)}, ${r.px[1].toFixed(0)}</td></tr>${field('rot', 'rotación °', r.rot, r.rotatable, '5')}${field('k', 'escala', r.scalable ? r.k : undefined, true, '0.05')}${field('h', 'altura (m)', r.scalable ? r.h : undefined, true, '0.1')}
${r.extra.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}<tr><td>origen</td><td>${r.added ? 'agregado' : 'generado'}</td></tr></table>${r.movable ? '' : '<div class="dim">fijo: no se puede mover</div>'}${issue ? `<div class="warn">⚠ ${issue}</div>` : ''}`;
    },
  };
}
export type Panel = ReturnType<typeof createPanel>;

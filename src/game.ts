// El juego: UI de la Carrera sobre el motor puro (src/race/engine.ts). Sin pruebas automáticas: se verifica a mano.
import { bootWorld } from './world';
import { askAdmin, renderAdmin } from './admin-ui';
import { decodeReset, decodeStart, initial, ranking, restoreState, rivals, step, view, type Config, type Event, type RaceState, type TeamId } from './race/engine';
import { url } from './url';
import { getJson, showError } from './errors';
import { sync } from './sync';
import { COLORS, fmt } from './race/format';
import { LUGAR_NOMBRES, lugaresFromEdits } from './race/lugares';
import { registerSW, showCheck } from './offline/check';

const KEY = 'carrera.v1';
type Saved = { team: TeamId | null; state: RaceState; arrived: boolean; admin?: boolean; syncedAt?: number }
const load = (): Saved => {
  try { const j = JSON.parse(localStorage.getItem(KEY) ?? 'null'); return { team: [1, 2, 3].includes(j?.team) ? j.team : null, state: restoreState(j?.state), arrived: !!j?.arrived, admin: !!j?.admin, syncedAt: Number.isFinite(j?.syncedAt) ? j.syncedAt : undefined }; } catch { return { team: null, state: initial(), arrived: false }; }
};
const save = () => localStorage.setItem(KEY, JSON.stringify(me));
let me = load();

// Código (rutas + códigos) para validar sin red. Compromiso: lo descarga el teléfono de cada Equipo, así que quien abra las
// herramientas del navegador puede leer los de otros Equipos; el spec no pide seguridad más allá de los códigos únicos.
const cfg: Config = await getJson(url('race.json'), 'la configuración de la Carrera (race.json)');
const scene = await bootWorld(true).catch((e) => { showError('No se pudo cargar el mapa 3D.', e); throw e; });
const ui = document.getElementById('ui')!;
const el = (html: string) => { ui.innerHTML = html; return ui; };
let timer = 0;
let topFor = ''; // equipo:Pistas con las que se volvió a la Vista cenital: solo se vuelve cuando cambian las propias
let checked = false; // chequeo previo hecho en esta sesión
registerSW();

function send(e: Event): string {
  const r = step(cfg, me.state, e);
  me.state = r.state;
  if (r.outcome === 'reset') me.arrived = false;
  save();
  void syncNow();
  return r.outcome;
}

// Oportunista: sin red no pasa nada. Si llegó algo nuevo, se guarda y se redibuja (salvo que el jugador esté escribiendo).
let syncing = false;
async function syncNow() {
  if (syncing || (!me.admin && !me.team)) return;
  syncing = true;
  try {
    const m = await sync(me.state, me.team, !!me.admin);
    if (m) { me.syncedAt = Date.now(); const e = document.getElementById('sync'); if (e) e.textContent = syncText(); }
    if (m && JSON.stringify(m) !== JSON.stringify(me.state)) {
      if (m.epoch > me.state.epoch) me.arrived = false; // reinicio del Administrador: sale de la pantalla final
      me.state = m; save();
      if (!(document.activeElement instanceof HTMLInputElement)) render();
    }
  } finally { syncing = false; }
}
setInterval(syncNow, 10000);
addEventListener('online', syncNow);

const hhmm = (t: number) => new Date(t).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
const syncText = () => (me.syncedAt ? `Sincronizado ${hhmm(me.syncedAt)}` : 'Sin sincronizar');
const partialsHtml = (ps: { ms: number; source: string }[]) => `<ol>${ps.map((p) => `<li>${fmt(p.ms)}${p.source === 'manual' ? ' (manual)' : ''}</li>`).join('')}</ol>`;
const rivalsHtml = (s: RaceState, t: TeamId) => `<div class="riv">${rivals(s, t).map((r) => `<div style="color:${COLORS[r.team][1]}">${COLORS[r.team][0]}: ${r.pista ? `Pista ${r.pista}` : r.partials.length ? 'Terminó' : '-'}${r.partials.length ? ' · ' + r.partials.map(fmt).join(' ') : ''}</div>`).join('')}<small id="sync">${syncText()}</small></div>`;

function render() { try { draw(); } catch (e) { showError('No se pudo mostrar la pantalla.', e); } }
function draw() {
  clearInterval(timer);
  if (me.admin) { scene.showClue(null); renderAdmin(ui, cfg, me.state, send, render, () => { me.admin = false; save(); render(); }); return; }
  const t = me.team;
  if (!t) return renderPicker();
  if (!checked && !me.arrived && me.state.startedAt == null) { scene.showClue(null); showCheck(ui, () => { checked = true; render(); }); return hideReset(); }
  const v = view(cfg, me.state, t);
  const [name, color] = COLORS[t];
  if (me.arrived) {
    scene.showClue(null);
    el(`<div class="full"><h1>¡Carrera terminada!</h1><div id="who">Equipo ${name}</div><div class="t">${fmt(v.totalMs ?? 0)}</div><ol>${ranking(me.state).map((r) => `<li style="color:${COLORS[r.team][1]}">${COLORS[r.team][0]} ${r.totalMs === null ? '(sin terminar)' : fmt(r.totalMs)}</li>`).join('')}</ol>${partialsHtml(v.partials)}</div>`);
    hideReset(); addMenu();
    return;
  }
  if (v.waiting) {
    scene.showClue(null);
    el(`<div class="full"><h2 id="who" style="color:${color}">Equipo ${name}</h2><div>Esperando al Administrador…</div><button id="scan">Escanear QR de inicio</button> <input id="code" placeholder="CÓDIGO DE INICIO" autocomplete="off"> <button id="ok">Enviar</button><video id="cam" playsinline muted hidden></video><div class="msg" id="msg"></div></div>`);
    hideReset(); addMenu();
    const msg = ui.querySelector('#msg') as HTMLElement;
    const submit = (raw: string) => applyAdminCode(raw);
    ui.querySelector('#ok')?.addEventListener('click', () => submit((ui.querySelector('#code') as HTMLInputElement).value));
    ui.querySelector('#scan')?.addEventListener('click', () => scanCamera(submit, msg));
    return;
  }
  const done = v.totalMs !== null;
  if (v.clue) { const p = cfg.routes[t][me.state.reached[t].length]; const [x, z] = lugares[p - 1]; scene.showClue({ x, z, kind: v.clue.kind }); } else scene.showClue(null);
  const key = `${t}:${me.state.reached[t].length}`;
  if (key !== topFor) { topFor = key; scene.toTop(); }
  el(`<div class="top"><span id="who" style="color:${color}">Equipo ${name}</span> · <span class="t" id="clock"></span>${partialsHtml(v.partials)}${rivalsHtml(me.state, t)}</div>
  <div class="bot">${done ? `<div>Último Lugar alcanzado. ¡Volvé a la Base!</div><button id="base">Llegamos a la Base</button><div class="msg" id="msg"></div>`
    : `<div>Pista ${me.state.reached[t].length + 1} de 5: ${v.clue!.kind === 'chest' ? 'ir al Cofre' : 'ir a la siguiente baliza'} en <b>${LUGAR_NOMBRES[v.clue!.place]}</b></div>
       <video id="cam" playsinline muted hidden></video>
       <div><button id="scan">Escanear QR</button> <input id="code" maxlength="4" placeholder="CÓDIGO" autocomplete="off"> <button id="ok">Enviar</button></div><div class="msg" id="msg"></div>`}</div>`);
  hideReset(); addMenu();
  const clock = ui.querySelector('#clock')!;
  const tick = () => (clock.textContent = fmt((v.totalMs !== null ? me.state.reached[t][4].at : Date.now()) - me.state.startedAt!));
  tick(); timer = window.setInterval(tick, 500);
  ui.querySelector('#base')?.addEventListener('click', () => { me.arrived = true; save(); render(); });
  const msg = ui.querySelector('#msg') as HTMLElement | null;
  const submit = (code: string) => {
    if (!code.trim()) return popup(false, 'Escribí el código de 4 caracteres de tu QR.');
    const o = send({ type: 'scan', team: t, code, at: Date.now() });
    const n = me.state.reached[t].length;
    // No revela la causa de un rechazo (otro Equipo, fuera de orden o antes de iniciar): solo dice que no era el correcto.
    const [ok, text] = o === 'advanced' ? [true, `¡Encontraron la baliza ${n}: ${LUGAR_NOMBRES[cfg.routes[t][n - 1]]}! Ahora vayan a ${n + 1 === 5 ? 'el Cofre' : 'la siguiente baliza'} en ${LUGAR_NOMBRES[cfg.routes[t][n]]}.`]
      : o === 'finished' ? [true, `¡Encontraron el Cofre en ${LUGAR_NOMBRES[cfg.routes[t][n - 1]]}! Volvé a la Base con los caramelos.`]
      : o === 'repeated' ? [false, 'Ese QR ya lo habían registrado. Buscá la Pista actual.']
      : [false, 'Ese no es el QR correcto para tu Pista actual. Seguí buscando.'];
    render(); popup(ok, text);
  };
  const input = ui.querySelector('#code') as HTMLInputElement | null;
  ui.querySelector('#ok')?.addEventListener('click', () => submit(input!.value));
  ui.querySelector('#scan')?.addEventListener('click', () => scanCamera(submit, msg!));
}

// Aviso que hay que cerrar: deja claro el resultado de cada escaneo.
function popup(ok: boolean, text: string) {
  document.getElementById('popup')?.remove();
  const o = document.createElement('div');
  o.id = 'popup';
  o.style.cssText = 'position:fixed;inset:0;z-index:99998;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:16px';
  o.innerHTML = `<div style="background:#fff;color:#111;border-radius:12px;padding:20px;max-width:22em;text-align:center;border-top:8px solid ${ok ? '#2e7d32' : '#c62828'}"><div style="font-size:42px">${ok ? '✅' : '❌'}</div><p style="font-size:18px;font-weight:bold;margin:8px 0 16px">${text}</p><button style="font-size:18px;padding:8px 28px">Aceptar</button></div>`;
  o.querySelector('button')!.addEventListener('click', () => o.remove());
  document.body.appendChild(o);
}

// QR/código del Administrador (respaldo sin red): inicio o reinicio. Un reinicio permite volver a escanear todos los códigos.
function applyAdminCode(raw: string) {
  const rs = decodeReset(raw), st = decodeStart(raw);
  if (rs !== null) { if (send({ type: 'reset', at: rs }) === 'reset') render(); else popup(false, 'Ese reinicio ya se aplicó.'); return; }
  if (st !== null) { if (send({ type: 'start', at: st }) === 'started') render(); else popup(false, 'La Carrera ya estaba iniciada.'); return; }
  popup(false, 'Ese no es un QR del Administrador.');
}

// Menú siempre visible en las pantallas del jugador: salir del juego y aplicar un QR de inicio o reinicio del Administrador.
function addMenu() {
  const m = document.createElement('div');
  m.className = 'menu';
  m.style.cssText = 'position:fixed;top:6px;right:6px;z-index:50;display:flex;flex-direction:column;align-items:flex-end;gap:4px;font-size:13px';
  m.innerHTML = `<div><button id="adm-scan">QR del Administrador</button> <button id="exit">Salir</button></div><div id="adm-msg" class="msg"></div>`;
  ui.appendChild(m);
  const msg = m.querySelector('#adm-msg') as HTMLElement;
  m.querySelector('#adm-scan')!.addEventListener('click', () => scanCamera((raw) => applyAdminCode(raw), msg));
  m.querySelector('#exit')!.addEventListener('click', () => { if (confirm('¿Salir del juego? Vas a volver a elegir Equipo y se borra el progreso de este teléfono.')) { me = { team: null, state: initial(), arrived: false }; save(); render(); } });
}

function renderPicker() {
  scene.showClue(null);
  el(`<div class="full"><h2>Elegí tu Equipo</h2><p>Después no se puede cambiar.</p>${([1, 2, 3] as TeamId[]).map((t) => `<button data-t="${t}" style="background:${COLORS[t][1]};color:#fff;min-width:12em">${COLORS[t][0]}</button>`).join('')}<button id="adm">Administrador</button></div>`);
  ui.querySelector('#adm')?.addEventListener('click', () => { if (askAdmin()) { me = { ...me, admin: true }; save(); render(); } });
  ui.querySelectorAll('button[data-t]').forEach((b) => b.addEventListener('click', () => { me = { team: Number((b as HTMLElement).dataset.t) as TeamId, state: initial(), arrived: false }; save(); render(); }));
}

// Reinicio escondido: mantener apretado el nombre del Equipo 3 s.
function hideReset() {
  const who = ui.querySelector('#who');
  let h = 0;
  const stop = () => clearTimeout(h);
  who?.addEventListener('pointerdown', () => { h = window.setTimeout(() => { if (confirm('¿Reiniciar la elección de Equipo y el progreso de este teléfono?')) { me = { team: null, state: initial(), arrived: false }; save(); render(); } }, 3000); });
  who?.addEventListener('pointerup', stop); who?.addEventListener('pointerleave', stop);
}

// shortcut: usa BarcodeDetector (Chrome/Android); sin él queda el campo escrito. Si hace falta en iPhone, sumar un decodificador JS y precachearlo.
async function scanCamera(submit: (c: string) => void, msg: HTMLElement) {
  const BD = (window as any).BarcodeDetector;
  let video = ui.querySelector('#cam') as HTMLVideoElement | null;
  if (!video) { video = document.createElement('video'); video.id = 'cam'; video.setAttribute('playsinline', ''); video.muted = true; video.hidden = true; ui.appendChild(video); }
  const vid = video;
  if (!BD || !navigator.mediaDevices?.getUserMedia) { msg.textContent = 'La cámara no está disponible: escribí el código.'; return; }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    vid.srcObject = stream; vid.hidden = false; await vid.play();
    const det = new BD({ formats: ['qr_code'] });
    const stop = () => { stream.getTracks().forEach((x) => x.stop()); vid.hidden = true; };
    const loop = async () => {
      if (vid.hidden) return;
      const r = await det.detect(vid).catch(() => []);
      if (r.length) { stop(); submit(r[0].rawValue); return; }
      setTimeout(loop, 250);
    };
    loop();
  } catch { msg.textContent = 'No se pudo abrir la cámara: escribí el código.'; }
}

// Posición de los Lugares 1..5 (cofres del constructor): data/user-edits.json, publicado por el build. lugares[p - 1] para el Lugar p.
const lugares = lugaresFromEdits(await getJson(url('data/user-edits.json'), 'la posición de los Lugares'));

// GPS solo informativo: sin permiso o sin señal el juego sigue igual.
navigator.geolocation?.watchPosition((p) => scene.showPosition(p.coords), (e) => { if (e.code === e.PERMISSION_DENIED) scene.showPosition(null); }, { enableHighAccuracy: true, maximumAge: 5000 });

render();
void syncNow();

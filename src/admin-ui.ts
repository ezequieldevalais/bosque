// Perfil Administrador: iniciar (con QR de respaldo sin red), reiniciar y avanzar a mano. Se verifica en el navegador.
import QRCode from 'qrcode';
import { COLORS, fmt } from './race/format';
import { encodeReset, encodeStart, TEAMS, view, type Config, type Event, type RaceState, type TeamId } from './race/engine';

// Contraseña única fija validada en el cliente (decisión del spec: no es seguridad real).
export const ADMIN_PASSWORD = 'panda123';
export const askAdmin = () => prompt('Contraseña de Administrador') === ADMIN_PASSWORD;


export async function renderAdmin(root: HTMLElement, cfg: Config, state: RaceState, send: (e: Event) => string, rerender: () => void, exit: () => void) {
  const started = state.startedAt !== null;
  const rows = TEAMS.map((t) => {
    const v = view(cfg, state, t); const n = state.reached[t].length;
    return `<div>${COLORS[t][0]}: ${n}/5${v.totalMs !== null ? ' ' + fmt(v.totalMs) : ''} ${started && n < 5 ? `<button data-m="${t}">Avanzar a mano</button>` : ''}</div>`;
  }).join('');
  root.innerHTML = `<div class="full"><h2>Administrador</h2>
    ${started ? `<div>Iniciada. QR de inicio (respaldo sin red), que los Equipos escanean:</div><img id="qr" alt="QR de inicio" style="background:#fff;padding:8px;width:240px">` : `${state.epoch > 0 ? '<div>Reiniciada. QR de reinicio (respaldo sin red): los Equipos lo escanean con «QR del Administrador» y pueden volver a escanear los códigos.</div><img id="rqr" alt="QR de reinicio" style="background:#fff;padding:8px;width:240px">' : ''}<button id="go">Iniciar Carrera</button>`}
    ${rows}<div><button id="reset">Reiniciar</button> <button id="exit">Salir</button></div></div>`;
  if (started) (root.querySelector('#qr') as HTMLImageElement).src = await QRCode.toDataURL(encodeStart(state.startedAt!), { margin: 1, width: 240 });
  if (!started && state.epoch > 0) (root.querySelector('#rqr') as HTMLImageElement).src = await QRCode.toDataURL(encodeReset(state.epoch), { margin: 1, width: 240 });
  root.querySelector('#go')?.addEventListener('click', () => { send({ type: 'start', at: Date.now() }); rerender(); });
  root.querySelector('#reset')?.addEventListener('click', () => { if (confirm('¿Reiniciar la Carrera?')) { send({ type: 'reset', at: Date.now() }); rerender(); } });
  root.querySelector('#exit')?.addEventListener('click', exit);
  root.querySelectorAll<HTMLElement>('[data-m]').forEach((b) => b.addEventListener('click', () => { send({ type: 'manual', team: Number(b.dataset.m) as TeamId, at: Date.now() }); rerender(); }));
}

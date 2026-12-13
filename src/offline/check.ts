// Pantalla de chequeo previo (UI, verificada a mano): tres ticks y "Comenzar". También registra el service worker.
import { canStart, type Checks } from './precache';
import { DEV, url } from '../url';
import { showError } from '../errors';

export const registerSW = () => { if (!DEV && 'serviceWorker' in navigator) navigator.serviceWorker.register(url('sw.js')).catch(() => {}); };

// sw.js se activa solo cuando addAll() terminó: activo = juego completo descargado. En dev no hay SW.
const downloaded = async () => DEV || (!!navigator.serviceWorker && (await navigator.serviceWorker.ready).active?.state === 'activated');
// Permitido = el usuario no lo negó: sin señal (timeout / position unavailable) el permiso igual está concedido.
const askGps = () => new Promise<boolean>((ok) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(() => ok(true), (e) => ok(e.code !== e.PERMISSION_DENIED), { timeout: 15000 }) : ok(false));
const granted = async (name: 'geolocation' | 'camera') => { try { return (await navigator.permissions.query({ name: name as PermissionName })).state === 'granted'; } catch { return false; } };
const askCamera = async () => { try { (await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })).getTracks().forEach((t) => t.stop()); return true; } catch { return false; } };
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) && !(navigator as any).standalone;

/** Shows the check inside `host` and calls `onStart` when the player taps "Comenzar" (only enabled with all ticks green). */
export function showCheck(host: HTMLElement, onStart: () => void) {
  const c: Checks = { downloaded: false, gps: false, camera: false };
  host.innerHTML = `<div class="full"><h2 id="who">Chequeo previo</h2>
    <div id="c-downloaded"></div><div id="c-gps"></div><div id="c-camera"></div>
    <button id="c-gps-b">Permitir GPS</button> <button id="c-camera-b">Permitir cámara</button>
    ${ios ? '<p>En iPhone: tocá Compartir y «Agregar a pantalla de inicio», y abrí el juego desde ahí, para que el sistema no borre tus datos.</p>' : ''}
    <button id="c-start" disabled>Comenzar</button><p id="c-hint" style="color:#ffb4b4"></p></div>`;
  const paint = () => {
    for (const [k, label] of [['downloaded', 'Juego descargado'], ['gps', 'GPS permitido (opcional)'], ['camera', 'Cámara permitida']] as const) host.querySelector(`#c-${k}`)!.textContent = `${c[k] ? '✅' : '⬜'} ${label}`;
    (host.querySelector('#c-start') as HTMLButtonElement).disabled = !canStart(c);
    const falta = [!c.downloaded && 'esperá a que termine la descarga del juego (necesita red una vez)', !c.camera && 'tocá «Permitir cámara» y aceptá el permiso'].filter(Boolean);
    host.querySelector('#c-hint')!.textContent = falta.length ? `Para comenzar: ${falta.join('; y ')}.` : '';
  };
  const ask = (k: 'gps' | 'camera', f: () => Promise<boolean>) => host.querySelector(`#c-${k}-b`)!.addEventListener('click', async () => { c[k] = await f(); paint(); if (!c[k]) showError(k === 'gps' ? 'GPS no disponible: permitilo en los ajustes del navegador (opcional para jugar).' : 'No se pudo usar la cámara: permitila en los ajustes del navegador, o recargá y volvé a tocar «Permitir cámara».'); });
  ask('gps', askGps); ask('camera', askCamera);
  host.querySelector('#c-start')!.addEventListener('click', onStart);
  paint();
  // Si el permiso ya estaba concedido, los ticks arrancan en verde sin tocar el botón.
  for (const [k, n] of [['gps', 'geolocation'], ['camera', 'camera']] as const) granted(n).then((g) => { if (g) { c[k] = true; paint(); } });
  const poll = async () => { c.downloaded = await downloaded(); paint(); if (!c.downloaded) setTimeout(poll, 1000); };
  poll();
}

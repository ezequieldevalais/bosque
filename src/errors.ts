// Avisos de error visibles en pantalla: en el campo no hay consola, así que todo fallo se muestra con un texto claro.
export function showError(what: string, e?: unknown) {
  const detail = e instanceof Error ? e.message : e ? String(e) : '';
  console.error(what, e);
  let box = document.getElementById('err');
  if (!box) {
    box = document.createElement('div'); box.id = 'err';
    box.style.cssText = 'position:fixed;left:8px;right:8px;bottom:8px;z-index:99999;background:#b00020;color:#fff;padding:10px 12px;border-radius:8px;font:14px/1.3 system-ui;white-space:pre-wrap';
    document.body.appendChild(box);
  }
  box.textContent = `⚠ ${what}${detail ? `\n(${detail})` : ''}\nProbá recargar la página. Si sigue, avisá al Administrador.`;
  const x = document.createElement('button'); x.textContent = 'Cerrar'; x.style.cssText = 'display:block;margin-top:6px'; x.onclick = () => box!.remove(); box.appendChild(x);
}
addEventListener('error', (ev) => showError('Algo falló en el juego.', ev.error ?? ev.message));
addEventListener('unhandledrejection', (ev) => showError('Algo falló en el juego.', ev.reason));

/** fetch JSON con un mensaje claro si falla (sin red y sin caché, archivo faltante, respuesta inválida). */
export async function getJson(path: string, what: string) {
  try { const r = await fetch(path); if (!r.ok) throw new Error(`HTTP ${r.status} en ${path}`); return await r.json(); }
  catch (e) { showError(`No se pudo cargar ${what}.`, e); throw e; }
}

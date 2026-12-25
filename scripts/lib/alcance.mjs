/**
 * Mide una ventana abierta: si entra entera en la pantalla, si todo lo que se
 * puede tocar se alcanza (a la vista, o con scroll adentro de la ventana o del
 * fondo), si algo se corta de costado y qué blancos de toque son chicos.
 *
 * La regla (docs/marca.md): una ventana siempre entra o se recorre. Lo que está
 * fuera de la pantalla y no hay scroll que lo traiga es lo que el panel de la
 * cuenta tenía: "Salir" y "Cancelar" al pie de una tarjeta de 679 px en una
 * pantalla de 632. Un control adentro de un `<details>` cerrado no se cuenta.
 *
 * Corre adentro de la página, con `enLaPagina` (`browser.mjs`): tiene que bastarse sola.
 */
export function medirAlcance(sel) {
  const dlg = document.querySelector(sel);
  if (!dlg) return null;
  const back = dlg.closest('.modal-back');
  const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
  const r0 = dlg.getBoundingClientRect();
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    let top = r.top, bottom = r.bottom, left = r.left, right = r.right;
    for (let p = el.parentElement; p; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.overflowY !== 'visible' || cs.overflowX !== 'visible') {
        const pr = p.getBoundingClientRect();
        top = Math.max(top, pr.top); bottom = Math.min(bottom, pr.bottom); left = Math.max(left, pr.left); right = Math.min(right, pr.right);
      }
    }
    top = Math.max(top, 0); left = Math.max(left, 0); bottom = Math.min(bottom, vh); right = Math.min(right, vw);
    return r.height > 0 && bottom - top >= r.height - 1 && right - left >= r.width - 1;
  };
  const todos = [...dlg.querySelectorAll('button, a[href], select, input:not([type=hidden]), summary')].filter((e) => {
    const c = getComputedStyle(e);
    if (c.display === 'none' || c.visibility === 'hidden' || e.getBoundingClientRect().height === 0) return false;
    if (e.classList.contains('sr-only')) return false;
    const d = e.closest('details:not([open])');
    return !d || e.tagName === 'SUMMARY';
  });
  const nombre = (e) => (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().replace(/\s+/g, ' ').slice(0, 28);
  const inalcanzables = [];
  for (const e of todos) {
    if (visible(e)) continue;
    e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    // También corre las cajas con overflow hidden, que una persona no puede correr: esas vuelven a su lugar.
    for (let p = e.parentElement; p; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.overflowY === 'hidden') p.scrollTop = 0;
      if (cs.overflowX === 'hidden') p.scrollLeft = 0;
    }
    if (!visible(e)) inalcanzables.push(nombre(e));
  }
  // Los blancos de toque: botones, selectores y enlaces que no van adentro de un renglón de texto.
  const chicos = todos
    .filter((e) => /^(BUTTON|SELECT)$/.test(e.tagName) || (e.tagName === 'A' && getComputedStyle(e).display !== 'inline'))
    .filter((e) => e.getBoundingClientRect().height < 43.5)
    .map((e) => nombre(e) + ' ' + Math.round(e.getBoundingClientRect().height) + 'px');
  for (const s of [back, dlg, ...dlg.querySelectorAll('*')]) { if (s && s.scrollTop) s.scrollTop = 0; }
  const seRecorre = (s) => /(auto|scroll)/.test(getComputedStyle(s).overflowY);
  const cuerpo = dlg.querySelector('.ent-cuerpo');
  const deMas = cuerpo && !seRecorre(cuerpo) && !seRecorre(dlg) ? cuerpo.scrollHeight - cuerpo.clientHeight : 0;
  const cortado = deMas > 1 ? deMas : 0;
  const de = document.documentElement;
  return {
    vista: [vw, vh],
    card: { top: Math.round(r0.top), bottom: Math.round(r0.bottom), left: Math.round(r0.left), right: Math.round(r0.right), h: Math.round(r0.height) },
    entra: r0.top >= -0.5 && r0.bottom <= vh + 0.5 && r0.left >= -0.5 && r0.right <= vw + 0.5,
    // No se corta: arranca adentro de la pantalla, arriba y de costado (lo que hacía el fondo centrado, con la tarjeta más alta).
    sinCortar: r0.top >= -0.5 && r0.left >= -0.5 && r0.right <= vw + 0.5,
    // Se recorre: la ventana o el fondo tienen scroll y algo que recorrer.
    recorre: [back, dlg, ...dlg.querySelectorAll('*')].some((s) => s && /(auto|scroll)/.test(getComputedStyle(s).overflowY) && s.scrollHeight > s.clientHeight + 1),
    // La ventana de entrar mide siempre lo que la pantalla: si su cuerpo es más alto que su lugar y nadie lo recorre, algo quedó cortado.
    cortado,
    inalcanzables, chicos,
    scrollH: de.scrollWidth > de.clientWidth + 1,
    cardScrollW: dlg.scrollWidth > dlg.clientWidth + 1,
    n: todos.length,
  };
}

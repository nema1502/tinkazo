/**
 * El selector de idioma de la cabecera (`src/ui/idiomas.ts`), manejado desde un auditor: abrir la lista, elegir un idioma como
 * lo hace una persona y medir que la lista entre en la pantalla y se pueda tocar.
 */

const LISTA = "document.querySelector('[role=\"menu\"][aria-labelledby=\"l-btn\"]')";

async function abrir(page) {
  await page.eval(`${LISTA} || document.getElementById('l-btn').click(); true`);
  if (!(await page.waitFor(`!!${LISTA}`, 15000)).ok) throw new Error("la lista de idiomas no se abrió");
}

/** Elige un idioma ("es", "en" o "pt") tocando el botón y su renglón, y espera a que el botón lo diga. */
export async function elegirIdioma(page, id) {
  await abrir(page);
  await page.eval(`document.querySelector('[data-idioma="${id}"]').click(); true`);
  if (!(await page.waitFor(`!${LISTA} && document.getElementById('l-btn').textContent === '${id}'`, 15000)).ok) throw new Error(`no se eligió ${id}`);
}

/** Lo que se mide con la lista abierta. */
export const SONDA_LISTA = `JSON.stringify((() => {
  const lista = ${LISTA};
  const caja = (el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, ancho: r.width, alto: r.height, der: r.right }; };
  const opciones = [...lista.querySelectorAll('[role="menuitemradio"]')].map((o) => {
    o.scrollIntoView({ block: 'nearest' });
    const c = caja(o);
    const encima = document.elementFromPoint(c.x + c.ancho / 2, c.y + c.alto / 2);
    return { id: o.dataset.idioma, ...c, sobra: o.scrollWidth - o.clientWidth, seToca: !!encima && o.contains(encima) };
  });
  return { portada: document.body.dataset.vista === 'portada', vista: document.documentElement.clientWidth, doc: document.documentElement.scrollWidth, boton: caja(document.getElementById('l-btn')), lista: caja(lista), opciones };
})())`;

/** Lo que está mal en esa medida, en palabras. Vacío si está bien. */
export function problemasDeLaLista(m, minimo = 44) {
  const p = [];
  // El portugués se ofrece solo en la portada, que es lo que está traducido.
  if (m.opciones.length !== (m.portada ? 3 : 2)) p.push(`${m.opciones.length} idiomas`);
  if (m.boton.ancho < minimo || m.boton.alto < minimo) p.push(`el botón mide ${Math.round(m.boton.ancho)}x${Math.round(m.boton.alto)}`);
  if (m.lista.x < 0 || m.lista.der > m.vista) p.push(`la lista va de ${Math.round(m.lista.x)} a ${Math.round(m.lista.der)} en ${m.vista}`);
  if (m.doc > m.vista + 1) p.push(`la página se corre de lado: ${m.doc} en ${m.vista}`);
  for (const o of m.opciones) {
    if (o.alto < minimo) p.push(`${o.id} mide ${Math.round(o.alto)} de alto`);
    if (o.sobra > 0) p.push(`el texto de ${o.id} se sale`);
    if (!o.seToca) p.push(`${o.id} está tapado`);
  }
  return p;
}

/** Abre la lista, la mide y la cierra. */
export async function mirarLaLista(page) {
  await abrir(page);
  // La entrada de la lista dura menos que esto.
  await new Promise((r) => setTimeout(r, 350));
  const problemas = problemasDeLaLista(JSON.parse(await page.eval(SONDA_LISTA)));
  await page.eval("document.getElementById('l-btn').click(); true");
  await page.waitFor(`!${LISTA}`, 5000);
  return { ok: problemas.length === 0, detalle: problemas.join(" | ") };
}

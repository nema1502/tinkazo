// Los dibujos del blog que dependen del tamaño de la pantalla, para scripts/check-paginas.mjs (issue 652): la luna no pasa por
// detrás de las letras y la imagen de cada tarjeta se ve de punta a punta, con su gente. Una sonda mide en la página y su par
// decide sin navegador. Su prueba es scripts/lib/dibujo-del-blog.test.mjs.

/** Las pantallas donde se mira la luna, en los dos idiomas, porque el texto cambia de largo: de los celulares más chicos al televisor. */
export const PANTALLAS_DE_LA_LUNA = [[320, 568], [360, 640], [390, 844], [560, 800], [600, 900], [820, 1180], [900, 700], [1100, 800], [1366, 768], [1920, 1080]];

/** Las pantallas donde se mira la tecla: la compu baja, que es la más común, y un celular chico. */
export const PANTALLAS_DE_LA_TECLA = [[1366, 768], [360, 640]];

/** Los anchos donde se mira la tarjeta: de a una, de a dos y de a tres, y donde va al lado del texto, que es donde este la puede estirar. */
export const ANCHOS_DE_LA_TARJETA = [390, 640, 768, 820, 861, 900, 1000, 1100, 1200, 1366, 1920];

/** Cuánto del ancho de la imagen se tiene que ver: la gente de las puntas empieza al 4 % de cada lado. */
export const SE_VE_AL_MENOS = 0.92;

/**
 * Se evalúa en la página. De cada pantalla con paisaje, la caja de la luna con su aro de 14 px y las de cada renglón escrito.
 * La luna es el ::after de la pantalla o, en el celular, el de su último renglón: su lugar sale del estilo ya resuelto, que cuenta
 * desde la esquina de la pantalla y no incluye el margen.
 */
export const SONDA_LUNA = `JSON.stringify([...document.querySelectorAll('.bl-mundo')].map((m) => {
  const caja = m.getBoundingClientRect();
  // Con la cara nueva detrás hay una foto, la de un mundo o la que trae la guía, y no una luna dibujada.
  if (document.body.classList.contains('sitio') || m.querySelector(':scope > .s-fondo, :scope > .bl-fondo')) return { sinLuna: true };
  const s = [m, ...m.children].map((e) => getComputedStyle(e, '::after')).find((x) => x.content !== 'none' && x.position === 'absolute');
  if (!s) return { luna: { x: null }, renglones: [] };
  const [x, arriba, w, h, margen] = [s.left, s.top, s.width, s.height, s.marginTop].map(parseFloat);
  const y = arriba + margen;
  const aro = 14;
  const renglones = [...m.querySelectorAll('h1, h2, p')].flatMap((e) => {
    const r = document.createRange();
    r.selectNodeContents(e);
    return [...r.getClientRects()].map((c) => ({ t: e.textContent.trim().slice(0, 30), x: c.left - caja.left, y: c.top - caja.top, w: c.width, h: c.height }));
  });
  return { luna: { x: x - aro, y: y - aro, w: w + aro * 2, h: h + aro * 2 }, renglones };
}))`;

const seTocan = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** @returns {{ ok: boolean, detalle: string }} */
export function evaluarLuna(mundos) {
  if (!mundos.length) return { ok: false, detalle: "no hay ninguna pantalla con paisaje" };
  if (mundos.every((m) => m.sinLuna)) return { ok: true, detalle: "detrás va una foto, sin luna" };
  if (mundos.some((m) => m.sinLuna || !Object.values(m.luna).every(Number.isFinite) || !m.renglones.length)) return { ok: false, detalle: "no se pudo medir la luna o las letras" };
  const tapados = [...new Set(mundos.flatMap((m) => m.renglones.filter((r) => seTocan(m.luna, r)).map((r) => r.t)))];
  return { ok: tapados.length === 0, detalle: tapados.length ? `la luna queda detrás de: ${tapados.join(" | ")}` : `${mundos.length} medidas` };
}

/**
 * Se evalúa en la página, arriba de todo: dónde termina la tecla de la primera pantalla y qué alto se ve, y qué se lleva el toque en su cara,
 * en tres filas de once puntos. La gente está parada en su borde, y su dibujo llega hasta adentro.
 */
export const SONDA_TECLA = `(() => {
  const tecla = document.querySelector('.bl-mundo .bl-tecla');
  if (!tecla) return 'null';
  scrollTo(0, 0);
  const c = tecla.getBoundingClientRect(), tapan = new Set();
  for (const y of [3, c.height / 4, c.height / 2]) for (let i = 1; i < 12; i++) {
    const quien = document.elementFromPoint(c.left + (c.width * i) / 12, c.top + y);
    if (quien && !tecla.contains(quien)) tapan.add(quien.closest('[class]')?.getAttribute('class') ?? quien.tagName);
  }
  return JSON.stringify({ abajo: Math.round(c.bottom), alto: innerHeight, tapan: [...tapan] });
})()`;

/** @returns {{ ok: boolean, detalle: string }} */
export function evaluarTecla(medida) {
  if (!medida || !Number.isFinite(medida.abajo) || !(medida.alto > 0)) return { ok: false, detalle: "no se pudo medir la tecla" };
  if (medida.abajo > medida.alto) return { ok: false, detalle: `le faltan ${medida.abajo - medida.alto} px para verse entera` };
  return { ok: medida.tapan.length === 0, detalle: medida.tapan.length ? `el toque se lo lleva: ${medida.tapan.join(" | ")}` : `termina en ${medida.abajo} de ${medida.alto}` };
}

/** Se evalúa en la página: qué parte del ancho de cada imagen se ve, con object-fit: cover. */
export const SONDA_TARJETAS = `JSON.stringify([...document.querySelectorAll('.bl-tarjeta img, .bl-carta img')].map((i) => {
  const c = i.getBoundingClientRect();
  return c.width / (i.naturalWidth * Math.max(c.width / i.naturalWidth, c.height / i.naturalHeight));
}))`;

/** @returns {{ ok: boolean, detalle: string }} */
export function evaluarTarjetas(partes) {
  if (!partes.length) return { ok: false, detalle: "no hay ninguna tarjeta" };
  const menor = Math.min(...partes.map((p) => (Number.isFinite(p) ? p : 0)));
  return { ok: menor >= SE_VE_AL_MENOS, detalle: `se ve el ${Math.round(menor * 100)} % del ancho` };
}

// El pie corto de las páginas (issue 266), para scripts/check-paginas.mjs. A la vista van Juegos, Cómo funciona, Precios,
// Para empresas (solo con las campañas abiertas), Términos, Escribinos y Contanos qué mejorar, y el resto va plegado en un <details>
// titulado Más páginas. Esta pieza mide el pie en la página dos veces, con el plegado cerrado, que es lo que ve casi todo
// el mundo, y abierto, como lo abre quien busca una página, y decide sin navegador si está bien. Su prueba es
// scripts/lib/pie-corto.test.mjs.

/** Lo que se ve con el plegado cerrado sin contar Para empresas: Juegos, Cómo funciona, Precios, Términos, Escribinos y la opinión. */
export const A_LA_VISTA = 6;

/**
 * Se evalúa en la página. Mide primero la página actual tal como abre (si su enlace va adentro de un plegado cerrado, no se
 * ve ni se anuncia), después cierra los plegados y mide, los abre y mide, y al final los deja como estaban. En cada medida
 * cuenta el desborde horizontal, las piezas que se salen por los costados y las que miden menos de 44 px de alto. Cerrado
 * cuentan los enlaces a la vista y el resumen, y abierto, todos. Para empresas escondido (las campañas cerradas) no cuenta:
 * sigue en el pie sin verse. Tampoco el blog en el idioma en que no se lee la página (lleva hreflang). Cualquier otro enlace escondido por error mide 0 y aparece entre los bajos.
 *
 * También arma las filas: las piezas a la vista agrupadas por la altura a la que empieza cada una, con su ancho, más el
 * ancho y el hueco del contenedor. Cerrado son los enlaces a la vista con el resumen, y abierto, los de adentro del plegado.
 */
export const SONDA_PIE_CORTO = `JSON.stringify((() => {
  const nav = document.querySelector('.pies');
  if (!nav) return { hay: false };
  const ve = (e) => e.getClientRects().length > 0;
  const alto = (e) => e.getBoundingClientRect().height;
  const nombre = (e) => (e.textContent || '').trim().replace(/\\s+/g, ' ');
  const valor = document.documentElement.getAttribute('data-campanas');
  const plegados = [...nav.querySelectorAll('details')];
  const antes = plegados.map((d) => d.open);
  const actualOculta = [...nav.querySelectorAll('a[aria-current="page"]')].filter((a) => !ve(a)).map(nombre);
  const cuentan = (a) => !(a.hasAttribute('data-campana-enlace') || a.hasAttribute('hreflang')) || ve(a);
  const resumenes = [...nav.querySelectorAll('details > summary')];
  const medir = (enlaces) => {
    const piezas = [...enlaces.filter(cuentan), ...resumenes];
    const ancho = window.innerWidth;
    return {
      desborde: document.documentElement.scrollWidth - ancho,
      cortados: piezas.filter((e) => { const c = e.getBoundingClientRect(); return ve(e) && (c.left < -1 || c.right > ancho + 1); }).map(nombre),
      bajos: piezas.filter((e) => alto(e) < 44).map(nombre),
    };
  };
  const filasDe = (contenedor, piezas) => {
    if (!contenedor || !ve(contenedor)) return null;
    const filas = [];
    for (const p of piezas.filter(ve)) {
      const c = p.getBoundingClientRect();
      const pieza = { t: nombre(p), w: Math.round(c.width * 10) / 10 };
      const fila = filas.find((f) => Math.abs(f.arriba - c.top) < 6);
      if (fila) fila.piezas.push(pieza); else filas.push({ arriba: c.top, piezas: [pieza] });
    }
    return {
      filas: filas.sort((a, b) => a.arriba - b.arriba).map((f) => f.piezas),
      ancho: Math.round(contenedor.clientWidth * 10) / 10,
      hueco: parseFloat(getComputedStyle(contenedor).columnGap) || 0,
    };
  };
  const directos = [...nav.children].filter((e) => e.tagName === 'A');
  plegados.forEach((d) => { d.open = false; });
  const opinion = nav.querySelector('a[data-feedback="pie"]');
  const cerrado = {
    ...medir(directos),
    aLaVista: directos.filter(ve).map(nombre),
    opinion: opinion ? { alto: alto(opinion), plegada: !!opinion.closest('details') } : null,
    filas: filasDe(nav, [...directos.filter(cuentan), ...resumenes]),
  };
  plegados.forEach((d) => { d.open = true; });
  const adentro = nav.querySelector('details .pies-lista');
  const abierto = {
    ...medir([...nav.querySelectorAll('a')]),
    filas: filasDe(adentro, adentro ? [...adentro.querySelectorAll('a')] : []),
  };
  plegados.forEach((d, i) => { d.open = antes[i]; });
  return {
    hay: true,
    plegados: plegados.length,
    enlacesPlegados: plegados.reduce((n, d) => n + d.querySelectorAll('a').length, 0),
    campanas: valor === '1' || valor === 'true',
    conEmpresas: directos.some((a) => a.hasAttribute('data-campana-enlace')),
    conBlog: directos.some((a) => a.hasAttribute('hreflang')),
    actualOculta,
    cerrado,
    abierto,
  };
})())`;

const lista = (nombres) => (nombres.length ? nombres.join(", ") : "ninguno");

/**
 * La última fila de unas filas medidas por la sonda. Devuelve null si no quedó con una sola pieza. Si quedó con una, dice
 * cuál y si se podía evitar: pasa si la fila de arriba tiene tres o más y su última pieza entra junto a la que quedó sola,
 * así arriba quedan dos o más y abajo dos. Con dos arriba no se puede: la que baja deja sola a la otra.
 * @param {{ filas: { t: string, w: number }[][], ancho: number, hueco: number } | null} medida
 * @returns {{ sola: string, evitable: boolean, pasaria: string } | null}
 */
export function soloAlFinal(medida) {
  const filas = medida?.filas ?? [];
  if (filas.length < 2 || filas[filas.length - 1].length !== 1) return null;
  const arriba = filas[filas.length - 2];
  const sola = filas[filas.length - 1][0];
  const pasaria = arriba[arriba.length - 1];
  const evitable = arriba.length >= 3 && pasaria.w + medida.hueco + sola.w <= medida.ancho + 0.5;
  return { sola: sola.t, evitable, pasaria: pasaria.t };
}

/**
 * Evalúa lo medido y devuelve las comprobaciones, cada una con su nombre y su detalle. Un pie sin plegado, como el de un
 * solo enlace de participar, solo se mira en el blanco de toque del celular: el resto de las comprobaciones son del pie
 * corto. Con el plegado se exige uno solo, con algo adentro, y a la vista siete enlaces con las campañas abiertas y seis
 * con ellas cerradas (el pie que no lleva Para empresas, seis siempre). Con la cara nueva el blog también va a la vista y suma uno. La opinión va a la vista con el pie cerrado, la
 * página actual no queda escondida, y cerrado y abierto el pie no se sale de la pantalla.
 *
 * Las dos últimas son avisos y nunca fallan: si la última fila de lo que se ve cerrado, o de lo de adentro del plegado
 * abierto, queda con un enlace solo que se podía evitar, la comprobación sale con `aviso` en true para que quien la corre
 * lo muestre aparte.
 * @param {object} m lo que devolvió la sonda
 * @param {{ celular: boolean }} vista
 * @returns {{ ok: boolean, que: string, detalle: string, aviso?: boolean }[]}
 */
export function evaluarPieCorto(m, { celular }) {
  if (!m || !m.hay) return [{ ok: false, que: "el pie está", detalle: "la página no tiene .pies" }];
  const toque = (medida, que) => ({ ok: medida.bajos.length === 0, que, detalle: medida.bajos.length ? `menos de 44 px: ${lista(medida.bajos)}` : "" });
  if (m.plegados === 0) return celular ? [toque(m.cerrado, "blancos de toque de 44 px")] : [];
  const esperados = A_LA_VISTA + (m.campanas && m.conEmpresas ? 1 : 0) + (m.conBlog ? 1 : 0);
  const vistos = m.cerrado.aLaVista.length;
  const op = m.cerrado.opinion;
  const sinSalirse = (medida) => medida.desborde <= 1 && medida.cortados.length === 0;
  const filas = (medida, cual) => {
    const forma = medida?.filas?.map((f) => f.length).join("-");
    const r = soloAlFinal(medida);
    return {
      ok: true,
      aviso: !!r?.evitable,
      que: `la última fila ${cual} no deja un enlace solo que se podía evitar`,
      detalle: !medida ? "no se ve" : r?.evitable ? `${r.sola} queda solo y podía ir con ${r.pasaria} (filas ${forma})` : `filas ${forma}`,
    };
  };
  const checks = [
    {
      ok: m.plegados === 1 && m.enlacesPlegados > 0 && vistos === esperados,
      que: `${["seis", "siete", "ocho"][esperados - A_LA_VISTA]} enlaces a la vista y el resto plegado`,
      detalle: `${vistos} a la vista (${lista(m.cerrado.aLaVista)}), ${m.plegados} plegado con ${m.enlacesPlegados} adentro`,
    },
    {
      ok: !!op && !op.plegada && op.alto > 0,
      que: "Contanos qué mejorar se ve con el pie cerrado",
      detalle: !op ? "el pie no lleva la opinión" : op.plegada ? "va adentro del plegado" : `${Math.round(op.alto)} px de alto`,
    },
    {
      ok: m.actualOculta.length === 0,
      que: "la página actual no queda escondida en el plegado",
      detalle: m.actualOculta.length ? `no se ve: ${lista(m.actualOculta)}` : "",
    },
    {
      ok: sinSalirse(m.cerrado),
      que: "el pie cerrado, sin scroll horizontal ni enlaces cortados",
      detalle: `${m.cerrado.desborde}px, cortados: ${lista(m.cerrado.cortados)}`,
    },
    {
      ok: sinSalirse(m.abierto),
      que: "el pie abierto, sin scroll horizontal ni enlaces cortados",
      detalle: `${m.abierto.desborde}px, cortados: ${lista(m.abierto.cortados)}`,
    },
  ];
  if (celular) checks.push(toque(m.cerrado, "blancos de toque de 44 px con el pie cerrado"), toque(m.abierto, "blancos de toque de 44 px con el pie abierto"));
  checks.push(filas(m.cerrado.filas, "a la vista"), filas(m.abierto.filas, "del plegado abierto"));
  return checks;
}

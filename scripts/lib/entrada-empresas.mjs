// La entrada de las empresas en una página de lectura, para scripts/check-paginas.mjs (issue 309).
// Las páginas de lectura llevan la misma entrada que la portada: en la cabecera, el enlace corto de la fila del celular y el de
// adentro de Más con sus dos nombres, que en escritorio va en la fila, y en el pie, Para empresas. Se ve solo con las campañas
// abiertas (el atributo data-campanas de html, puesto al construir) y su nombre depende del ancho. Esta pieza mide qué se ve y
// decide, sin navegador, si es lo que corresponde a la bandera y al ancho. Su prueba es scripts/lib/entrada-empresas.test.mjs.
// La medida fina (que la fila entre en una línea y que Más no quede pegado al borde) la hace scripts/audit-ui.mjs.

/** Adónde lleva la entrada: la página donde se arma la campaña. */
export const HREF_EMPRESAS = "/crear-campana.html";

/** Los enlaces del pie sin el de las empresas: el pie de lectura lleva a sus páginas, al código, a Instagram y a la opinión. */
export const sinEmpresas = (enlaces) => enlaces.filter((h) => h !== HREF_EMPRESAS);

/**
 * Se evalúa en la página. La bandera se lee como la lee la hoja de estilos: abierta solo con 1 o true. Devuelve si cada pieza
 * está y se ve (null si falta), las clases de los nombres que se ven del enlace de Más (vacío si no se ve) y en qué tramo de la
 * cabecera está la pantalla, con las mismas consultas de la hoja. El nombre corto es la regla base de la hoja y el largo entra
 * con (min-width: 1440px), así que `corto` es lo contrario de esa consulta.
 */
export const SONDA_ENTRADA_EMPRESAS = `JSON.stringify((() => {
  const ve = (e) => !!e && e.getClientRects().length > 0;
  const valor = document.documentElement.getAttribute('data-campanas');
  const todos = [...document.querySelectorAll('header a[href="${HREF_EMPRESAS}"], footer a[href="${HREF_EMPRESAS}"]')];
  const fila = document.querySelector('header .topnav > a.nav-empresas-cel');
  const mas = document.querySelector('header .topnav .mas-lista a[href="${HREF_EMPRESAS}"]');
  const pie = [...document.querySelectorAll('footer .pies a[href="${HREF_EMPRESAS}"]')];
  return {
    campanas: valor === '1' || valor === 'true',
    marcados: todos.length > 0 && todos.every((a) => a.hasAttribute('data-campana-enlace') && !a.hidden),
    fila: fila ? ve(fila) : null,
    mas: mas ? [...mas.children].filter(ve).map((s) => s.className) : null,
    pie: pie.length === 1 ? ve(pie[0]) : null,
    ...(document.querySelector('header.s-cab') ? { nueva: { aLaVista: ve(document.querySelector('header .s-soy')), repetida: ve(mas) } } : {}),
    escritorio: matchMedia('(min-width: 761px)').matches,
    filaCelular: matchMedia('(min-width: 412px) and (max-width: 760px)').matches,
    corto: !matchMedia('(min-width: 1440px)').matches,
  };
})())`;

const NOMBRE = { "nav-emp-l": "Para empresas", "nav-emp-c": "Empresas" };
const nombres = (clases) => (clases.length ? clases.map((c) => NOMBRE[c] ?? c).join(" y ") : "ninguno");

/**
 * En la cara nueva (docs/sitio.md) Soy una empresa va a la vista en la cabecera en cualquier ancho, una sola vez: el renglón de Más no se
 * ve hasta abrirlo, y con el menú entero en la fila, tampoco. El pie la muestra siempre.
 */
function evaluarLaCabeceraNueva(m) {
  if (m.mas === null || m.pie === null) return { ok: false, detalle: `falta la entrada de las empresas en: ${m.mas === null ? "el menú" : "el pie"}` };
  if (!m.marcados) return { ok: false, detalle: "un enlace a la campaña de la cabecera o del pie no lleva data-campana-enlace o nace escondido" };
  if (m.pie !== m.campanas) return { ok: false, detalle: m.pie ? "con las campañas cerradas el pie muestra Para empresas" : "con las campañas abiertas el pie no muestra Para empresas" };
  if (m.nueva.aLaVista !== m.campanas) return { ok: false, detalle: m.campanas ? "con las campañas abiertas la cabecera no muestra Soy una empresa" : "con las campañas cerradas la cabecera muestra Soy una empresa" };
  if (m.nueva.repetida) return { ok: false, detalle: m.campanas ? "la cabecera muestra dos veces la entrada de las empresas" : "con las campañas cerradas se ve la entrada de las empresas en el menú" };
  return { ok: true, detalle: m.campanas ? "Soy una empresa en la cabecera y Para empresas en el pie" : "con las campañas cerradas no se ve" };
}

/**
 * Evalúa lo medido. Con las campañas cerradas no se ve ninguna pieza. Abiertas, el pie la muestra siempre. En escritorio la fila
 * lleva el enlace de Más con un solo nombre, Empresas por debajo de 1440 px y Para empresas desde ahí, y el corto del
 * celular no se ve. En el celular el corto entra a la fila desde 412 px y por debajo no, y con Más cerrado no se ve el de la lista.
 * @returns {{ ok: boolean, detalle: string }}
 */
export function evaluarEntradaEmpresas(m) {
  if (!m) return { ok: false, detalle: "no hay medida de la entrada de las empresas" };
  if (m.nueva) return evaluarLaCabeceraNueva(m);
  const faltan = [["fila del celular", m.fila], ["lista de Más", m.mas], ["pie", m.pie]].filter(([, v]) => v === null).map(([d]) => d);
  if (faltan.length) return { ok: false, detalle: `falta la entrada de las empresas en: ${faltan.join(", ")}` };
  if (!m.marcados) return { ok: false, detalle: "un enlace a la campaña de la cabecera o del pie no lleva data-campana-enlace o nace escondido" };
  if (!m.campanas) {
    const vistos = [m.fila && "la fila del celular", m.mas.length && (m.escritorio ? "la fila de escritorio" : "la lista de Más"), m.pie && "el pie"].filter(Boolean);
    return vistos.length
      ? { ok: false, detalle: `con las campañas cerradas se ve la entrada de las empresas en ${vistos.join(", ")}` }
      : { ok: true, detalle: "con las campañas cerradas no se ve en la cabecera ni en el pie" };
  }
  if (!m.pie) return { ok: false, detalle: "con las campañas abiertas el pie no muestra Para empresas" };
  if (m.escritorio) {
    if (m.fila) return { ok: false, detalle: "en escritorio se ve el enlace corto de la fila del celular" };
    const esperado = m.corto ? "nav-emp-c" : "nav-emp-l";
    if (m.mas.length !== 1 || m.mas[0] !== esperado) {
      return { ok: false, detalle: `la fila de escritorio muestra ${nombres(m.mas)} y debería mostrar ${NOMBRE[esperado]}` };
    }
    return { ok: true, detalle: `la fila de escritorio dice ${NOMBRE[esperado]} y el pie, Para empresas` };
  }
  if (m.fila !== m.filaCelular) {
    return {
      ok: false,
      detalle: m.fila ? "Empresas está en la fila del celular por debajo de 412 px" : "Empresas no está en la fila del celular, que la lleva desde 412 px",
    };
  }
  if (m.mas.length) return { ok: false, detalle: `con Más cerrado se ve ${nombres(m.mas)} en la cabecera del celular` };
  return { ok: true, detalle: `${m.fila ? "Empresas en la fila del celular" : "Empresas dentro de Más"} y Para empresas en el pie` };
}

/**
 * Lectura del modelo de lugares a partir de lo que muestra el resultado.
 * El auditor no consulta el estado del sitio: le basta el contador o el botón visible.
 */

const normalizar = (texto) => String(texto ?? "").replace(/\s+/g, " ").trim();
const BOTON_DE_LUGAR = /^(?:Siguiente premio|Next prize)$/;
const BOTON_CON_QUEDAN = /^(?:Siguiente premio \(quedan \d+\)|Next prize \(\d+ left\))$/;
const LINEA_DE_LUGAR = /^(?:Sigue el lugar \d+ de \d+\.|Place \d+ of \d+ is next\.)$/;

/**
 * Devuelve el lugar visible, el total y si falta mostrar alguno del mismo sello.
 * Sin progresión devuelve null. Un botón sin conteo también indica que falta un lugar,
 * para no depender de que el contador se haya podido leer.
 */
export function leerLugaresDelResultado({ contador = "", boton = "" } = {}) {
  const m = /^(?:Lugar (\d+) de (\d+)|Place (\d+) of (\d+))(?:\s*:|$)/i.exec(normalizar(contador));
  const actual = m ? Number(m[1] ?? m[3]) : null;
  const total = m ? Number(m[2] ?? m[4]) : null;
  const valido = actual !== null && total !== null && actual >= 1 && total >= 2 && actual <= total;
  const botonSinConteo = BOTON_DE_LUGAR.test(normalizar(boton));
  if (!valido && !botonSinConteo) return null;
  return {
    actual: valido ? actual : null,
    total: valido ? total : null,
    pendientes: botonSinConteo || (valido && actual < total),
  };
}

/**
 * Con lugares pendientes, el botón no lleva cuántas personas quedan y la línea anuncia
 * el siguiente lugar. Al terminar, o sin progresión, vuelve el botón con ese conteo.
 */
export function accionDeLugaresCorrecta({ lugares, boton = "", linea = "" }) {
  const b = normalizar(boton);
  const l = normalizar(linea);
  if (!lugares?.pendientes) return BOTON_CON_QUEDAN.test(b);
  if (!BOTON_DE_LUGAR.test(b)) return false;
  if (lugares.actual !== null && lugares.total !== null && lugares.actual < lugares.total) {
    const siguiente = lugares.actual + 1;
    return l === `Sigue el lugar ${siguiente} de ${lugares.total}.` || l === `Place ${siguiente} of ${lugares.total} is next.`;
  }
  return LINEA_DE_LUGAR.test(l);
}

/** El borde inferior del último elemento visible antes de la tarjeta de lo que sigue. */
export function bordeParaLoQueSigue({ ganadores, lugarActual, lugaresFijos }) {
  const bordes = [ganadores, lugarActual, lugaresFijos]
    .filter((caja) => caja && Number.isFinite(caja.bottom))
    .map((caja) => caja.bottom);
  return bordes.length ? Math.max(...bordes) : null;
}

/**
 * Lectura del modelo de lugares a partir de lo que muestra el resultado.
 * El auditor no consulta el estado del sitio: le basta el contador o el botón visible.
 * Cada lectura recibe el idioma de la vista y acepta solo los textos de ese idioma: un texto
 * del otro idioma es una falla, no un acierto.
 */

const normalizar = (texto) => String(texto ?? "").replace(/\s+/g, " ").trim();

/** Las expresiones salen de los textos de src/i18n.ts (la prueba los compara con T.es y T.en). */
const TEXTOS = {
  es: {
    boton: /^Siguiente premio$/,
    botonOtroSorteo: /^Otro sorteo$/,
    linea: /^Sigue el lugar (\d+) de (\d+)\.$/,
    contador: /^Lugar (\d+) de (\d+)(?:\s*:|$)/,
  },
  en: {
    boton: /^Next prize$/,
    botonOtroSorteo: /^Another draw$/,
    linea: /^Place (\d+) of (\d+) is next\.$/,
    contador: /^Place (\d+) of (\d+)(?:\s*:|$)/,
  },
};

function textosDe(lang) {
  const t = TEXTOS[lang];
  if (!t) throw new Error(`idioma desconocido para leer los lugares: ${lang}`);
  return t;
}

/**
 * Devuelve el lugar visible, el total y si falta mostrar alguno del mismo sello.
 * Sin contador y sin botón de lugares devuelve null. Un contador con texto que no se entiende
 * nunca da null: devuelve `ilegible: true`. El botón Siguiente premio también indica que falta un lugar,
 * para no depender de que el contador se haya podido leer.
 */
export function leerLugaresDelResultado({ contador = "", boton = "", lang } = {}) {
  const t = textosDe(lang);
  const texto = normalizar(contador);
  const botonDeLugar = t.boton.test(normalizar(boton));
  if (texto) {
    const m = t.contador.exec(texto);
    const actual = m ? Number(m[1]) : null;
    const total = m ? Number(m[2]) : null;
    const valido = actual !== null && total !== null && actual >= 1 && total >= 2 && actual <= total;
    if (!valido) return { actual: null, total: null, pendientes: botonDeLugar, ilegible: true };
    return { actual, total, pendientes: botonDeLugar || actual < total, ilegible: false };
  }
  if (!botonDeLugar) return null;
  return { actual: null, total: null, pendientes: true, ilegible: false };
}

/**
 * Con lugares pendientes, el botón dice Siguiente premio y la línea anuncia el lugar que
 * sigue. Al terminar, o sin progresión, dice Otro sorteo: es otro sorteo.
 */
export function accionDeLugaresCorrecta({ lugares, boton = "", linea = "", lang }) {
  const t = textosDe(lang);
  const b = normalizar(boton);
  const l = normalizar(linea);
  if (lugares?.ilegible) return false;
  if (!lugares?.pendientes) return t.botonOtroSorteo.test(b);
  if (!t.boton.test(b)) return false;
  const m = t.linea.exec(l);
  if (!m) return false;
  if (lugares.actual !== null && lugares.total !== null && lugares.actual < lugares.total) {
    return Number(m[1]) === lugares.actual + 1 && Number(m[2]) === lugares.total;
  }
  return true;
}

/**
 * De los tres botones del resultado, el del color de la casa es uno solo, y el que toca: Siguiente premio u Otro sorteo (`sin`), o el que
 * vuelve a la lista (`otra`) si ya salieron todos y no queda con quién sortear. Compartir (`prueba`) va al lado.
 */
export function soloUnaPrincipal({ clases, pendientes, sinResto }) {
  const toca = !pendientes && sinResto ? "otra" : "sin";
  return ["sin", "prueba", "otra"].every((cual) => /\bprimary\b/.test(clases[cual] ?? "") === (cual === toca));
}

/**
 * Por qué el contador no es el que el recorrido espera, o null si lo es. El recorrido sella un
 * número fijo de lugares: sin contador legible, con otro total o con otro lugar, es una falla.
 */
export function motivoDeLugarIncorrecto({ lugares, actual, total }) {
  if (!lugares) return "el resultado no muestra el contador de lugares";
  if (lugares.ilegible) return "el contador de lugares está en pantalla pero no se entiende";
  if (lugares.actual === null || lugares.total === null) return "el contador de lugares no se pudo leer";
  if (lugares.total !== total) return `el contador dice ${lugares.total} lugares y el sello tiene ${total}`;
  if (lugares.actual !== actual) return `el contador debía mostrar el lugar ${actual} y muestra el ${lugares.actual}`;
  return null;
}

/**
 * Por qué las tarjetas no son las del lugar mostrado, o null si lo son: tantas como el lugar,
 * las de antes en el mismo orden y la nueva sin repetir a nadie de las anteriores.
 */
export function motivoDeTarjetasIncorrectas({ tarjetas, nombres = [], actual, anteriores = [] }) {
  if (tarjetas !== actual) return `hay ${tarjetas} tarjetas de ganadores y el lugar mostrado es el ${actual}`;
  if (nombres.length !== tarjetas) return `${tarjetas} tarjetas y ${nombres.length} nombres`;
  if (nombres.some((n) => !normalizar(n))) return "una tarjeta de ganador no lleva nombre";
  for (let i = 0; i < anteriores.length; i++) {
    if (normalizar(nombres[i]) !== normalizar(anteriores[i])) return `la tarjeta ${i + 1} cambió de ${anteriores[i]} a ${nombres[i]}`;
  }
  const nuevo = normalizar(nombres[actual - 1]);
  const repetido = anteriores.some((n) => normalizar(n) === nuevo);
  return repetido ? `la tarjeta nueva repite a ${nuevo}` : null;
}

/** El borde inferior del último elemento visible antes de la tarjeta de lo que sigue. */
export function bordeParaLoQueSigue({ ganadores, lugarActual, lugaresFijos }) {
  const bordes = [ganadores, lugarActual, lugaresFijos]
    .filter((caja) => caja && Number.isFinite(caja.bottom))
    .map((caja) => caja.bottom);
  return bordes.length ? Math.max(...bordes) : null;
}

/**
 * Las dos distancias con su propio tope: de los ganadores al contador (por si algo se cuela
 * en medio) y del último elemento del resultado a lo que sigue. Sin contador, solo la segunda.
 */
export function distanciasDeLoQueSigue({ ganadores, lugarActual, lugaresFijos, otro }) {
  const borde = bordeParaLoQueSigue({ ganadores, lugarActual, lugaresFijos });
  return {
    hastaElContador: ganadores && lugarActual ? lugarActual.top - ganadores.bottom : null,
    hastaLoQueSigue: otro && borde !== null ? otro.top - borde : null,
  };
}

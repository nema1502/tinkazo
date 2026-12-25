import { leerListaCorta, losSinNombre, lugaresDeMeta, susEnteros } from "./lugares-de-meta";

/**
 * En qué orden ve la sala los lugares de un sello con varios premios (issue #630), sin tocar el resultado.
 *
 * El lugar 1 es siempre el primero que eligió el número (docs/protocolo.md, sección 5): el comprobante, lo sellado y lo
 * grabado llevan los lugares en ese orden. Lo único que cambia acá es el orden en que se muestran, de a un show por
 * lugar: con dos o más premios distintos, del último al primero, así el premio mayor (el lugar 1) queda para el final.
 * Con premios todos iguales, o con un solo premio, del primero al último, como siempre.
 *
 * Todo lo que pregunta qué lugares ya vio la sala pasa por `lugaresVistos`: la cuenta `revelados` de `state.ts` dice
 * cuántos shows se vieron, no hasta qué lugar. Módulo puro, sin la página ni el estado, para probarlo solo.
 */

/** El texto sellado trae un premio por lugar y por lo menos dos distintos entre sí (sin mirar mayúsculas ni espacios). */
export function premiosDistintos(prize: string): boolean {
  const lugares = lugaresDeMeta(prize);
  if (!lugares) return false;
  return new Set(lugares.map((l) => l.premio.trim().toLocaleLowerCase())).size >= 2;
}

/**
 * Las posiciones de `winners` (desde cero) en el orden en que la sala las ve. Con dos o más premios distintos, del
 * último al primero. Si no, del primero al último.
 */
export function ordenDeMuestra(total: number, prize: string): number[] {
  const orden = Array.from({ length: Math.max(0, total) }, (_, k) => k);
  return total > 1 && premiosDistintos(prize) ? orden.reverse() : orden;
}

let contado: { sello: object; comoSalen: boolean } | null = null;
/**
 * Con la pantalla del mundo los premios se cuentan en el orden en que salen: el primero que se sortea es el 1. Sin ella, por su lugar
 * en lo sellado. Lo miran la espera, la tarjeta del juego, la escena de quien ganó y la barra de lo que sigue, y se decide una vez por
 * sorteo: si esa pantalla llega o se va a la mitad, el número no cambia entre un premio y el que sigue.
 */
export function seCuentaComoSalen(sello: object | null): boolean {
  const ahora = typeof document !== "undefined" && document.body?.dataset?.mundo === "1";
  if (!sello) return ahora;
  if (contado?.sello !== sello) contado = { sello, comoSalen: ahora };
  return contado.comoSalen;
}
/** El número de un premio, contando desde uno: `va` es el orden en que sale, y `lugar`, el suyo en lo sellado. */
export const numeroDelPremio = (sello: object | null, va: number, lugar: number): number => (seCuentaComoSalen(sello) ? va : lugar);

/**
 * Los lugares (desde cero) como se los ve a todos juntos: el primero va al medio del podio y en lo más alto. Con todos los premios en un
 * juego (`Frozen.enUnJuego`) nadie los vio salir de a uno, así que manda el número de la ventana de los premios: ahí el 1 es el mayor, y en
 * lo sellado ocupa el último lugar. De a uno, el mayor es el que salió al final, el lugar 1. Quién ganó qué no cambia.
 */
export const porSuNumero = (enUnJuego: boolean | undefined, lugares: readonly number[], prize: string): number[] => {
  const alReves = enUnJuego && premiosDistintos(prize);
  return [...lugares].sort((a, b) => (alReves ? b - a : a - b));
};

const cuantosSon = (grupos: readonly Iguales[]): number => grupos.reduce((s, g) => s + g.son, 0);
const enLinea = (premios: readonly string[], mas: number, idioma: string): string =>
  new Intl.ListFormat(idioma, { type: "conjunction" }).format(mas ? [...premios, `${mas} ${idioma === "es" ? "más" : "more"}`] : premios);

/**
 * Los premios en una línea, del primero que sale al último: «Termo, Polera y Bici». El texto sellado los numera al revés de como
 * salen, y leerlo en la espera contradice lo que dice la tecla. Los iguales que salen seguidos van una vez, con cuántos son. Un
 * texto sin lugares queda como está.
 */
export function premiosEnElOrdenQueSalen(prize: string, idioma: string): string {
  const grupos = enElOrdenQueSalen(prize);
  return grupos ? enLinea(grupos.map(conCuantos), losSinNombre(prize), idioma) : prize;
}

/** Hasta cuántas letras la espera nombra todos los premios: con los nombres enteros de diez, el renglón tapaba la pantalla. */
const EN_LA_ESPERA = 100;
/**
 * Lo mismo para la espera. Si no entran todos, los dos primeros que salen, cuántos más hay y el mayor, que sale al final y es el que
 * nadie se quiere perder: «Termo, Gorra, 7 más y Bici». Con las palabras de la tarjeta del juego (`losPremios`). Los que quedaron sin nombre
 * en lo sellado también se cuentan: la sala los muestra.
 */
export function premiosEnLaEspera(prize: string, decir: (premios: readonly string[], mas: number) => string): string {
  const grupos = enElOrdenQueSalen(prize);
  if (!grupos) return prize;
  const nombres = grupos.map(conCuantos), faltan = losSinNombre(prize), todos = decir(nombres, faltan);
  if (nombres.length < 4 || todos.length <= EN_LA_ESPERA) return todos;
  return decir([...nombres.slice(0, 2), decir([], cuantosSon(grupos.slice(2, -1)) + faltan), ...nombres.slice(-1)], 0);
}

/** Lo mismo donde no entra una lista larga (la foto para mandar): los tres primeros que salen y cuántos más. */
export function premiosEnLaFoto(prize: string, idioma: string): string {
  const grupos = enElOrdenQueSalen(prize), todos = premiosEnElOrdenQueSalen(prize, idioma);
  if (!grupos || grupos.length < 4 || todos.length <= EN_LA_ESPERA) return todos;
  return enLinea(grupos.slice(0, 3).map(conCuantos), cuantosSon(grupos.slice(3)) + losSinNombre(prize), idioma);
}

interface Iguales {
  premio: string;
  son: number;
}
const conCuantos = (g: Iguales): string => (g.son > 1 ? `${g.premio} x${g.son}` : g.premio);

function enElOrdenQueSalen(prize: string): Iguales[] | null {
  const lugares = lugaresDeMeta(prize);
  if (!lugares) return null;
  const grupos: Iguales[] = [];
  for (const k of ordenDeMuestra(lugares.length, prize)) {
    const premio = lugares[k]?.premio ?? "", ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.premio.toLocaleLowerCase() === premio.toLocaleLowerCase()) ultimo.son++;
    else grupos.push({ premio, son: 1 });
  }
  return grupos;
}

/**
 * Los premios de las bases, cada uno en su renglón y con su número, del primero que sale al último: «Premio 1: Termo». En una sola
 * línea, un premio que ya trae una coma o una «y» no dejaba saber dónde termina y cuántos son. El número es el que dice la pantalla
 * (`numeroDelPremio`). `null` si el texto no trae lugares: un solo premio va como está. También con la lista corta de un sorteo cuyos
 * nombres este aparato no tiene: ahí hay premios sin nombre y otros que ya son un número, y las bases llevan lo sellado, letra por letra.
 */
export function renglonesDePremios(sello: object | null, prize: string, molde: string): string[] | null {
  const lugares = lugaresDeMeta(prize);
  if (!lugares || (leerListaCorta(prize) && !susEnteros(prize))) return null;
  return ordenDeMuestra(lugares.length, prize).map((k, i) =>
    molde.replace("{n}", String(numeroDelPremio(sello, i + 1, lugares[k]?.lugar ?? k + 1))).replace("{premio}", () => lugares[k]?.premio ?? ""));
}

/**
 * Las posiciones de `winners` (desde cero) que la sala ya vio, de menor a mayor, para pintarlas cada una en su lugar.
 * `revelados` es cuántos shows se vieron. Sin él (la progresión de a uno no está en marcha), todas.
 */
export function lugaresVistos(total: number, revelados: number | undefined, prize: string): number[] {
  if (revelados === undefined) return Array.from({ length: Math.max(0, total) }, (_, k) => k);
  const cuantos = Math.max(0, Math.min(revelados, total));
  return ordenDeMuestra(total, prize)
    .slice(0, cuantos)
    .sort((a, b) => a - b);
}

/**
 * Las posiciones de `winners` (desde cero) que la sala ya vio, en el orden en que las vio: lo que repite Ver de nuevo, de
 * a un show por lugar. Sin `revelados` (la progresión de a uno no está en marcha), todas en el orden de muestra.
 */
export function lugaresEnElOrdenVisto(total: number, revelados: number | undefined, prize: string): number[] {
  const orden = ordenDeMuestra(total, prize);
  return revelados === undefined ? orden : orden.slice(0, Math.max(0, Math.min(revelados, total)));
}

/** La posición de `winners` (desde cero) del último show que vio la sala, o `null` si todavía no vio ninguno. */
export function lugarRecienVisto(total: number, revelados: number | undefined, prize: string): number | null {
  if (revelados === undefined || revelados < 1 || total < 1) return null;
  return ordenDeMuestra(total, prize)[Math.min(revelados, total) - 1] ?? null;
}

/**
 * Los lugares (desde cero, de menor a mayor) del show que viene: el que sigue o, con `todos`, todos los que faltan. Vacío si ya se
 * vieron o si la progresión de a uno no está en marcha.
 */
export function lugaresDelProximoShow(total: number, revelados: number | undefined, prize: string, todos = false): number[] {
  if (lugarDelProximoShow(total, revelados, prize) === null) return [];
  const faltan = ordenDeMuestra(total, prize).slice(Math.max(0, revelados ?? 0));
  return (todos ? faltan : faltan.slice(0, 1)).sort((a, b) => a - b);
}

/**
 * Los shows que vio la sala, cada uno con sus lugares (desde cero, de menor a mayor): lo que repite Ver de nuevo. `juntosDesde` es
 * cuántos lugares se habían visto cuando salieron juntos los que faltaban. Sin la progresión de a uno, un solo show con todos.
 */
export function showsVistos(total: number, revelados: number | undefined, prize: string, juntosDesde?: number): number[][] {
  if (revelados === undefined) return total > 0 ? [Array.from({ length: total }, (_, k) => k)] : [];
  const vistos = lugaresEnElOrdenVisto(total, revelados, prize), solos = Math.min(juntosDesde ?? vistos.length, vistos.length), juntos = vistos.slice(solos);
  return [...vistos.slice(0, solos).map((k) => [k]), ...(juntos.length ? [juntos.sort((a, b) => a - b)] : [])];
}

/**
 * La posición de `winners` (desde cero) del show que viene, o `null` si ya se vieron todos o si la progresión de a uno no
 * está en marcha.
 */
export function lugarDelProximoShow(total: number, revelados: number | undefined, prize: string): number | null {
  if (revelados === undefined || total < 2 || revelados >= total) return null;
  return ordenDeMuestra(total, prize)[Math.max(0, revelados)] ?? null;
}

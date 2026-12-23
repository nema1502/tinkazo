import { getLang } from "../../i18n";
import { GANADORES_DE_UN_SORTEO } from "../../stellar/cupo-oficial";
import { eventoDeHoy, lineaDeHoy } from "../evento-de-hoy";
import { ganadoresPedidos } from "../ganadores";
import { paginaDeLaMesa } from "./en-la-mesa";

/**
 * Los sorteos oficiales que quedan, como los muestra la mesa por momentos (#626). La mesa no los calcula: lee lo que ya se supo
 * con la página quieta, de donde sale hoy. Con el ingreso propio, lo que anotó el ingreso (`src/ingreso/tecla.ts`). Con la cuenta
 * de siempre, lo último que dijo el servicio (`ultimoEstado`). No pregunta nada a la red. De los dos lee `../evento-de-hoy.ts`, que
 * sabe además si el servicio cuenta el evento entero como uno.
 */

/** Cuántos quedan, o `null` si no se sabe, si la página no está en Oficial o si la cuenta paga la suya. */
export function sorteosQueQuedan(): number | null {
  return eventoDeHoy(paginaDeLaMesa().cuenta(), 1)?.quedan ?? null;
}

/** Los ganadores del sello de ahora. */
const ganadoresDe = (lineas: number): number => Math.min(ganadoresPedidos(), Math.max(1, lineas));

/**
 * Cuántos sorteos oficiales usa el sello de ahora: uno, o dos con más de cincuenta que ganan (también un orden de más de cincuenta).
 * `lineas` son los renglones de la lista, como los cuenta el sello (`../freeze.ts`), y no las personas. Si el servicio cuenta el evento
 * entero como uno, el que entra en el de hoy no usa ninguno. Con el tope de la persona lleno, o sin lugar hoy en el servicio, tampoco: sumar
 * no lo arregla, y la línea dice qué pasa.
 */
export function sorteosQueUsa(lineas: number): number {
  const l = eventoDeHoy(paginaDeLaMesa().cuenta(), ganadoresDe(lineas));
  if (l && (l.porEvento || l.que === "entra")) return l.que === "tope" || l.que === "sin-lugar" ? 0 : l.usa;
  return ganadoresDe(lineas) > GANADORES_DE_UN_SORTEO ? 2 : 1;
}

/** Lo que hace el sello de ahora con el evento de hoy, corto, para la ficha del modo. null si el servicio no cuenta por evento. */
export function datoDelEvento(lineas: number): string | null {
  const premios = ganadoresDe(lineas);
  return lineaDeHoy(eventoDeHoy(paginaDeLaMesa().cuenta(), premios), premios, getLang())?.corta ?? null;
}

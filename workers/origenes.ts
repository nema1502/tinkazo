/**
 * Los orígenes desde los que se puede hablar con los servicios de Tinkazo.
 *
 * Hoy la regla es la de siempre: el sitio, `www`, cualquier vista previa de
 * Vercel del propio proyecto y `localhost` con puerto. No se agregó ni se sacó
 * ningún origen. La lista nueva, con solo las vistas previas reales, la
 * confirma el dueño del proyecto: cuando quede confirmada, el cambio es de un
 * renglón por constante, acá y nada más.
 *
 * El portero (`workers/patrocinio/src/http.ts`) tiene su propia copia de esta
 * regla y no la importa: cambiar la lista pide cambiarla también ahí.
 *
 * Esta comprobación no protege datos. La defensa son los tokens, las listas
 * blancas y los topes. Lo que decide es qué páginas pueden hacer que el
 * navegador de alguien use los cupos de los servicios.
 */

/** El sitio de verdad. */
export const SITIO = "https://tinkazo.app";

/** El sitio con `www`. */
export const SITIO_WWW = "https://www.tinkazo.app";

/**
 * Las vistas previas de Vercel que se aceptan. Hoy es un patrón amplio que
 * cubre `tinkazo-<algo>.vercel.app` y también `tinkazo.vercel.app`. Cuando la
 * lista real quede confirmada, acá va una constante por vista previa y este
 * patrón se puede cerrar.
 */
export const VISTAS_PREVIAS = /^https:\/\/tinkazo(-[a-z0-9-]+)?\.vercel\.app$/;

/**
 * Si `localhost` puede hablar con el servicio. Hoy sí, con cualquier puerto de
 * 2 a 5 cifras, para probar en local. Un servicio que hable con la red
 * principal no debería aceptarlo sin un interruptor de configuración: cuando
 * se decida, esta constante pasa a ser ese interruptor y el cambio es de un
 * renglón.
 */
export const PERMITIR_LOCALHOST = true;

/** `localhost` con puerto de 2 a 5 cifras, sin https. */
const ES_LOCALHOST = /^http:\/\/localhost:\d{2,5}$/;

/**
 * Desde dónde se puede hablar con los servicios: el sitio, `www`, las vistas
 * previas y, hoy, `localhost`. La misma regla para cuenta, enlaces y sala.
 */
export function origenPermitido(origen: string | null): boolean {
  if (!origen) return false;
  if (origen === SITIO || origen === SITIO_WWW) return true;
  if (VISTAS_PREVIAS.test(origen)) return true;
  return PERMITIR_LOCALHOST && ES_LOCALHOST.test(origen);
}

/**
 * La política de salidas (`red-de-prueba.mjs`) en los programas que levanta el corredor: `correr.mjs` los arranca con
 * `node --import <esta precarga>`, así que corre antes que el programa y pone la política en su `fetch` global, también para
 * el SDK de Stellar. Es la forma de cubrir `probar.mjs` de hoy (con `--hoy`) y lo que usa de `testnet.mjs`, que no cambian.
 *
 * Además de la red de prueba, permite el portero local de la corrida, cuyo origen llega en `PRUEBA_PORTERO_LOCAL` (solo
 * 127.0.0.1 o localhost con su puerto: otro valor hace fallar el arranque del programa), y el azar público de drand, que
 * `probar.mjs` lee para la ronda del sorteo. Nada más. El tope por pedido es el holgado (120 s): `probar.mjs` y su grifo de
 * `testnet.mjs` esperaban sin tope y no reintentan uno que vence, así que uno corto los haría fallar con una red lenta.
 */
import { TOPE_HOLGADO_MS, instalarFetchDePrueba } from "./red-de-prueba.mjs";

/** Lo que lee `probar.mjs` de hoy para la ronda del sorteo: el azar público de drand, de solo lectura. */
export const DE_DRAND = Object.freeze(["https://api.drand.sh", "https://drand.cloudflare.com"]);

const local = process.env.PRUEBA_PORTERO_LOCAL;
instalarFetchDePrueba({ locales: local ? [local] : [], extra: DE_DRAND, topeMs: TOPE_HOLGADO_MS });

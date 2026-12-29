/**
 * Lo primero que corre cada archivo de pruebas (`setupFiles`, en `vite.config.ts`). No viaja en el sitio.
 *
 * `vi.waitFor` se rinde al segundo. En las máquinas de GitHub, con varios archivos a la vez, algo que tarda un tercio de
 * segundo a veces pasa de uno, y la rama principal quedaba en rojo sin que el sitio tuviera nada (21 de diciembre de 2026,
 * issue 742). Una espera sin tiempo propio aguanta ahora cinco segundos, los mismos que ya pedían a mano muchas pruebas. Es
 * un tope, como `testTimeout`: lo que se cumple antes no tarda más.
 *
 * Dos esperas quedan como estaban:
 * - La que trae su tiempo: a veces es corto a propósito, porque la prueba mira que algo no espere de más.
 * - La que corre con el reloj de mentira: adelanta ese reloj en cada vuelta, y con más margen daría por bueno algo que
 *   recién llega con un reintento de varios segundos.
 *
 * Y con una página de mentira, ningún reloj corre después de la última prueba del archivo. Un aviso que se iba solo a los
 * segundos tocaba `document` cuando esa página ya no estaba, y la corrida entera quedaba en rojo con todas las pruebas en
 * verde, cada vez por un archivo distinto.
 */
import { afterAll, vi } from "vitest";
import { hastaQueTermine } from "./relojes-de-las-pruebas";

const MARGEN_MS = 5_000;
const esperar = vi.waitFor;

vi.waitFor = (cumple, opciones) => {
  const suTiempo = typeof opciones === "number" || opciones?.timeout !== undefined;
  return suTiempo || vi.isFakeTimers() ? esperar(cumple, opciones) : esperar(cumple, { ...opciones, timeout: MARGEN_MS });
};

if (typeof document !== "undefined") {
  const terminado = { ya: false };
  globalThis.setTimeout = hastaQueTermine(globalThis.setTimeout, terminado);
  globalThis.setInterval = hastaQueTermine(globalThis.setInterval, terminado);
  // Este archivo corre primero, así que lo suyo se cierra último: después de lo que cada prueba suelta por su cuenta.
  afterAll(() => void (terminado.ya = true));
}

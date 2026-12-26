import { recargarPagina } from "../se-va";
import { comoEstaInternet, sinSalida } from "../stellar/como-esta-internet";

/** Lo que se espera la respuesta sin decir nada: lo normal son décimas. */
const SIN_DECIR_NADA_MS = 600;
let mirando = false;

/**
 * Recargar, por un toque de la persona y solo si hay internet: sin él el navegador muestra su página de error, y se pierde de vista a quien
 * ganó. Ese botón se armó con internet andando y se toca después, a veces mucho después.
 *
 * `esperar`: la respuesta tarda, y el toque no puede quedar mudo. `noSePuede`: qué decir, con el mismo botón a mano. `antes`: lo último
 * antes de irse.
 */
export async function recargarConInternet(o: { esperar?: () => void; noSePuede: () => void; antes?: () => void }): Promise<void> {
  if (mirando) return;
  mirando = true;
  const reloj = setTimeout(() => o.esperar?.(), SIN_DECIR_NADA_MS);
  const sin = sinSalida(await comoEstaInternet().catch(() => "bien" as const));
  clearTimeout(reloj);
  mirando = false;
  if (sin) return o.noSePuede();
  o.antes?.();
  recargarPagina();
}

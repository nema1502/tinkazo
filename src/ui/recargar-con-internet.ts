import { recargarPagina } from "../se-va";
import { type Internet, comoEstaInternet, sinSalida } from "../stellar/como-esta-internet";

/** Lo que se espera la respuesta sin decir nada: lo normal son décimas. */
const SIN_DECIR_NADA_MS = 600;
let mirando = false;
/** Ya se dijo que nadie contesta. Con una conexión muy lenta pasa siempre, y recargar es la única salida: al próximo toque se le da más tiempo. */
let mudoDicho = false;
/** Lo que se espera en ese toque. Si tampoco contesta nadie, es un wifi sin salida: recargar dejaría la página de error del navegador. */
export const CON_MAS_TIEMPO_MS = 12_000;

/**
 * Recargar, por un toque de la persona y solo si hay internet: sin él el navegador muestra su página de error, y se pierde de vista a quien
 * ganó. Ese botón se armó con internet andando y se toca después, a veces mucho después. Si nadie contesta puede ser una conexión muy
 * lenta: se dice, y otro toque espera más y recarga si algo contesta.
 *
 * `esperar`: la respuesta tarda, y el toque no puede quedar mudo. `noSePuede`: qué decir, con el mismo botón a mano (`{b}` es su nombre). `sigue`: si todavía
 * corresponde. Mirar tarda varios segundos, y en ese rato pudo empezar un sorteo: ahí no se recarga ni se dice nada. `antes`: lo
 * último antes de irse.
 */
export async function recargarConInternet(o: { esperar?: () => void; noSePuede: (clave: string) => void; sigue: () => boolean; antes?: () => void }): Promise<void> {
  if (mirando) return;
  mirando = true;
  const reloj = setTimeout(() => o.sigue() && o.esperar?.(), SIN_DECIR_NADA_MS);
  const como: Internet = await comoEstaInternet(mudoDicho ? CON_MAS_TIEMPO_MS : undefined).catch(() => "bien" as const);
  clearTimeout(reloj);
  mirando = false;
  if (!o.sigue()) return;
  mudoDicho = como === "mudo";
  if (sinSalida(como)) return o.noSePuede(mudoDicho ? "recargarInternetMudo" : "recargarSinInternet");
  o.antes?.();
  recargarPagina();
}

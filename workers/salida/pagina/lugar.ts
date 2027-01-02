/**
 * Dónde está parada esta página: qué red, qué código corre una cuenta nuestra, de dónde salen las direcciones y en qué direcciones abre la
 * huella. Lo arma cada entrada (`entrada-de-prueba.ts` o `entrada-de-verdad.ts`) con constantes del código. Nada de esto sale del enlace.
 */
import type { RedDeDolares } from "../../../src/dolares/redes";
import type { RedDeLlave } from "../../../src/llave/red-base";

export interface Lugar {
  dolares: RedDeDolares;
  /** Dónde contesta Circle, que es de quien es el puente. Sin la barra del final. */
  circle: string;
  /** El código de una cuenta nuestra y el que comprueba la huella. */
  cuenta: Pick<RedDeLlave, "codigoCuenta" | "verificador">;
  /** La cuenta que crea todas las demás: de ella y de la llave sale la dirección de cada uno. */
  desplegador: string;
  /** El nombre al que quedó atada la huella. La abre cualquier página de ese nombre y de los que cuelgan de él. */
  rpId: string;
  /** La dirección de esta página, para decirla cuando se la abre en otro lado. */
  direccion: string;
  /** El servicio gratis que paga el envío, sin la barra del final. */
  gratis: string;
  /** Dónde mira cualquiera una transacción de Stellar y una de Base. Es solo texto para copiar: la página no abre ninguna de las dos. */
  mirar: { stellar: string; base: string };
}

/**
 * Si la huella abre en esta dirección. Con la red de prueba, solo en la compu de quien prueba. Con la de verdad, en `tinkazo.app` y en cualquier
 * nombre que cuelgue de él, siempre por https: si un día hace falta, la misma página puede contestar desde otro de esos nombres.
 */
export function abreAca(l: Lugar, donde: Pick<Location, "hostname" | "protocol">): boolean {
  if (l.rpId === "localhost") return donde.hostname === "localhost";
  return donde.protocol === "https:" && (donde.hostname === l.rpId || donde.hostname.endsWith(`.${l.rpId}`));
}

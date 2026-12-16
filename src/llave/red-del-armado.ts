/**
 * Lo que la llave lee del armado con los literales de `import.meta.env`, sin ninguna fila de red: la fila la pone el punto de
 * entrada del módulo de cada red (`modulo-principal.ts` o `modulo-de-prueba.ts`), que `carga.ts` elige con el literal de
 * `VITE_LLAVE`. Así el grafo de un armado lleva una sola fila: ni su código ni su fuente (en el mapa) viajan en el de la otra
 * red. Lo importa solo el módulo.
 */
import { desplegadorDeFila } from "./desplegador";
import type { RedDeLlave } from "./red-base";

/** El desplegador propio de la red del armado (`VITE_LLAVE_DESPLEGADOR` en la de prueba), o lanza `HuecoDeRed`. */
export function desplegadorDelArmado(fila: Readonly<RedDeLlave>): string {
  return desplegadorDeFila(fila, import.meta.env.VITE_LLAVE_DESPLEGADOR);
}

/** El RP ID que pide el armado (`VITE_LLAVE_RP_ID`), si lo pide. */
export const rpIdDelArmado = (): string | undefined => import.meta.env.VITE_LLAVE_RP_ID;

/**
 * El cliente de Google del sitio (`VITE_GOOGLE_CLIENT_ID`), el mismo de las campañas de personas y del portero
 * (`GOOGLE_CLIENT_ID`), o null si el armado no lo trae. Es público. Sin él no se arma P0a: no se ofrece preparar un aparato,
 * y quien ya tiene su cuenta en este aparato sigue sellando, que no pide Google.
 */
export function clienteDeGoogleDelArmado(): string | null {
  const cliente: unknown = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  if (typeof cliente !== "string") return null;
  const limpio = cliente.trim();
  return limpio === "" ? null : limpio;
}

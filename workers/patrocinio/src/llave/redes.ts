/**
 * Las constantes de la llave por red, en el portero. Son las mismas filas del sitio (`src/llave/redes.ts`), importadas y no
 * copiadas: el código de la cuenta, el verificador y el contrato que mira el portero no pueden ser otros que los que firma
 * el sitio. Como en el resto del portero (`config.ts` con `deployments.json`), se importa del sitio por su ruta.
 */
import type { NombreRed } from "../config";
import { CODIGO_CUENTA, HuecoDeRed, REDES_DE_LLAVE, type RedDeLlave, desplegadorDe, redDeLlave } from "../../../../src/llave/redes";

export { CODIGO_CUENTA, HuecoDeRed, REDES_DE_LLAVE, desplegadorDe, redDeLlave };
export type { RedDeLlave };

/** La fila de la red del portero (`cfg.red`). */
export const redDelPortero = (red: NombreRed): Readonly<RedDeLlave> => redDeLlave(red);

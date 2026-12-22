import { loQueLeQueda } from "../../ingreso/tecla";
import { cobroPorUso } from "../../stellar/cobro-oficial";
import { network } from "../../stellar/config";
import { GANADORES_DE_UN_SORTEO } from "../../stellar/cupo-oficial";
import { ultimoEstado } from "../../stellar/patrocinador";
import { ganadoresPedidos } from "../ganadores";
import { paginaDeLaMesa } from "./en-la-mesa";

/**
 * Los sorteos oficiales que quedan, como los muestra la mesa por momentos (#626). La mesa no los calcula: lee lo que ya se supo
 * con la página quieta, de donde sale hoy. Con el ingreso propio, lo que anotó el ingreso (`src/ingreso/tecla.ts`). Con la cuenta
 * de siempre, lo último que dijo el servicio (`ultimoEstado`). No pregunta nada a la red.
 */

/** Cuántos quedan, o `null` si no se sabe, si la página no está en Oficial o si la cuenta paga la suya. */
export function sorteosQueQuedan(): number | null {
  if (network.name !== "mainnet") return null;
  const cuenta = paginaDeLaMesa().cuenta();
  if (!cuenta) return null;
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && cuenta.label === "Tinkazo") return loQueLeQueda(cuenta.address);
  if (!cobroPorUso()) return null;
  const e = ultimoEstado(cuenta.address);
  if (!e || e.rige === "cerrado" || !e.oficial?.acceso) return null;
  return e.oficial.sorteos?.quedan ?? null;
}

/**
 * Cuántos sorteos oficiales usa el sello de ahora: uno, o dos con más de cincuenta que ganan (también un orden de más de cincuenta).
 * `lineas` son los renglones de la lista, como los cuenta el sello (`../freeze.ts`), y no las personas.
 */
export const sorteosQueUsa = (lineas: number): number => (Math.min(ganadoresPedidos(), Math.max(1, lineas)) > GANADORES_DE_UN_SORTEO ? 2 : 1);

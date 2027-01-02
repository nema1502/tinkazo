/**
 * Las reglas del armado para los packs de eventos (#486). Lo lee `vite.config.ts`.
 *
 * - `VITE_PACKS_QR` vacía, `0` o `false` los apaga. `piloto` y `1` los prenden. Otro valor frena el armado.
 * - Prendidos piden el acceso por el servicio en la red principal (`VITE_ALTA` y `VITE_PATROCINIO_URL_MAINNET`): sin él no hay a quién
 *   preguntarle si se vende ni a nombre de quién.
 * - Piden también la huella y la cuenta de Tinkazo para todos (`VITE_LLAVE` y `VITE_INGRESO_PROPIO`): con eso se confirma cada pago.
 * - No van junto con `VITE_COMPRA_QR`, la compra con QR de antes: los Términos dirían dos cosas distintas del QR del banco.
 * - Apagados, ningún trozo trae un módulo de `src/packs/`.
 *
 * Ningún mensaje escribe el valor de una variable.
 */
import { banderasDeVenta } from "../stellar/venta-piloto";

type EntornoDelArmado = Readonly<Record<string, string | undefined>>;

export const packsEnElArmado = (env: EntornoDelArmado): boolean => env.VITE_PACKS_QR === "1" || env.VITE_PACKS_QR === "piloto";

/** Lo que frena el armado, en texto. Vacío si todo está bien. */
export function problemasDeLosPacks(env: EntornoDelArmado): string[] {
  if (!packsEnElArmado(env)) return ["", "0", "false"].includes(env.VITE_PACKS_QR ?? "") ? [] : ["VITE_PACKS_QR vale vacía, 0 o false (apagada), piloto (solo el navegador con la marca del piloto) o 1 (todos). Otro valor frena el armado."];
  const problemas: string[] = [];
  if (env.VITE_ALTA !== "1" || !(env.VITE_PATROCINIO_URL_MAINNET ?? "").trim()) problemas.push("VITE_PACKS_QR prendida pide VITE_ALTA=1 y VITE_PATROCINIO_URL_MAINNET: el servicio de la red principal es el que dice si se vende y a nombre de quién.");
  if (env.VITE_LLAVE !== "1" || env.VITE_INGRESO_PROPIO !== "1") problemas.push("VITE_PACKS_QR prendida pide VITE_LLAVE=1 y VITE_INGRESO_PROPIO=1: el pago se confirma con la huella de la cuenta de Tinkazo, y sin eso nadie llega al QR.");
  if (banderasDeVenta(env).qr) problemas.push("VITE_PACKS_QR no va junto con VITE_COMPRA_QR=1: son dos maneras distintas de pagar con el QR del banco, y los Términos dirían dos cosas. Se elige cuál va.");
  return problemas;
}

/** Los trozos que traen código de `src/packs/` en un armado sin los packs. El módulo que quedó sin una letra no viajó. */
export const packsQueViajaron = (trozos: readonly { readonly fileName: string; readonly modulos: readonly { readonly id: string; readonly largo: number }[] }[], prendidos: boolean): string[] =>
  prendidos ? [] : trozos.filter((t) => t.modulos.some((m) => m.largo > 0 && /\/src\/packs\/[^/]+$/.test(m.id.replace(/\\/g, "/").replace(/\?.*$/, "")))).map((t) => t.fileName);

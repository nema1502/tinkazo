/**
 * Las reglas del armado para el ingreso propio (#557). Sin imports: lo lee `vite.config.ts`.
 *
 * - `VITE_INGRESO_PROPIO` vacía, `0` o `false` la apaga. `piloto` y `1` la prenden. Cualquier otro valor frena el armado.
 * - Prendida pide la llave de quien organiza (`VITE_LLAVE` en `1` o `prueba`) y el identificador de Google
 *   (`VITE_GOOGLE_CLIENT_ID`): sin ellos no hay con qué entrar ni con qué sellar.
 * - Apagada, ningún trozo trae un módulo de `src/ingreso/`: el sitio es el de siempre.
 * - Ninguna entrada que no sea `index.html` alcanza un módulo de `src/ingreso/`.
 *
 * Ningún mensaje escribe el valor de una variable.
 */

export type EntornoDelArmado = Record<string, string | undefined>;

/** Los valores de `VITE_INGRESO_PROPIO` con que queda apagada. */
export const INGRESO_APAGADO: readonly string[] = ["", "0", "false"];

/** Si el ingreso propio está en este armado. */
export const ingresoEnElArmado = (env: EntornoDelArmado): boolean => env["VITE_INGRESO_PROPIO"] === "1" || env["VITE_INGRESO_PROPIO"] === "piloto";

/** Lo que frena el armado, en texto. Vacío si todo está bien. */
export function problemasDelIngreso(env: EntornoDelArmado): string[] {
  const valor = env["VITE_INGRESO_PROPIO"] ?? "";
  const problemas: string[] = [];
  if (!INGRESO_APAGADO.includes(valor) && !ingresoEnElArmado(env)) {
    problemas.push("VITE_INGRESO_PROPIO vale vacía, 0 o false (apagada), piloto (solo el navegador con la marca del piloto) o 1 (todos). Otro valor frena el armado.");
  }
  if (!ingresoEnElArmado(env)) return problemas;
  const llave = env["VITE_LLAVE"] ?? "";
  if (llave !== "1" && llave !== "prueba") problemas.push("VITE_INGRESO_PROPIO prendida pide VITE_LLAVE en 1 o prueba: sin la llave del aparato no hay con qué sellar.");
  if ((env["VITE_GOOGLE_CLIENT_ID"] ?? "").trim() === "") problemas.push("VITE_INGRESO_PROPIO prendida pide VITE_GOOGLE_CLIENT_ID: es el botón con el que se entra.");
  return problemas;
}

/** Los valores de `VITE_HUELLA_ENTRA` con que entrar con la huella queda apagado. */
const HUELLA_APAGADA: readonly string[] = ["", "0", "false"];

/** Si entrar con la huella está en este armado (#557). */
export const huellaEnElArmado = (env: EntornoDelArmado): boolean => env["VITE_HUELLA_ENTRA"] === "1" || env["VITE_HUELLA_ENTRA"] === "piloto";

/** Lo que frena el armado por `VITE_HUELLA_ENTRA`, en texto. Apagada, nada. Prendida, pide la llave y el ingreso propio. */
export function problemasDeLaHuella(env: EntornoDelArmado): string[] {
  if (!huellaEnElArmado(env)) return HUELLA_APAGADA.includes(env["VITE_HUELLA_ENTRA"] ?? "") ? [] : ["VITE_HUELLA_ENTRA vale vacía, 0 o false (apagada), piloto (solo el navegador con la marca del piloto) o 1 (todos). Otro valor frena el armado."];
  const llave = env["VITE_LLAVE"] ?? "";
  return [
    ...(llave !== "1" && llave !== "prueba" ? ["VITE_HUELLA_ENTRA prendida pide VITE_LLAVE en 1 o prueba: se entra con la llave del aparato."] : []),
    ...(ingresoEnElArmado(env) ? [] : ["VITE_HUELLA_ENTRA prendida pide VITE_INGRESO_PROPIO: abre la sesión de Tinkazo, no la del proveedor."]),
  ];
}

/** La ruta con barras normales. */
const rutaNormal = (id: string): string => id.replace(/\\/g, "/").replace(/\?.*$/, "");

/** Un módulo de la carpeta del ingreso propio. */
/** Un módulo de los que piden la huella para entrar. */
export const esModuloDeLaHuella = (id: string): boolean => /\/src\/entrar-con-la-huella\/[^/]+$/.test(rutaNormal(id));

export const esModuloDelIngreso = (id: string): boolean => /\/src\/ingreso\/[^/]+$/.test(rutaNormal(id));

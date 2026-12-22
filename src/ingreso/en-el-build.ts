/**
 * Las reglas del armado para el ingreso propio (#557). Sin imports: lo lee `vite.config.ts`.
 *
 * - `VITE_INGRESO_PROPIO` vacía, `0` o `false` la apaga. `piloto` y `1` la prenden. Cualquier otro valor frena el armado.
 * - Prendida pide la llave de quien organiza (`VITE_LLAVE` en `1` o `prueba`) y el identificador de Google
 *   (`VITE_GOOGLE_CLIENT_ID`): sin ellos no hay con qué entrar ni con qué sellar.
 * - Apagada, ningún trozo trae un módulo de `src/ingreso/` ni del piloto de la cuenta en la llave: el sitio es el de siempre.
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

/** La ruta con barras normales. */
const rutaNormal = (id: string): string => id.replace(/\\/g, "/").replace(/\?.*$/, "");

/** Un módulo de la carpeta del ingreso propio. */
export const esModuloDelIngreso = (id: string): boolean => /\/src\/ingreso\/[^/]+$/.test(rutaNormal(id));

/**
 * Un módulo del piloto de la cuenta (#662) que vive en la carpeta de la llave: lo que baja con `src/llave/piezas-del-piloto.ts`. El piloto
 * pide el ingreso propio, así que apagado ningún trozo lo trae: ni siquiera uno que nadie pide.
 */
export const esModuloDelPilotoDeLaLlave = (id: string): boolean => /\/src\/llave\/(?:piezas-del-piloto|textos-cuenta|vista-cuenta|pantalla-cuenta)\.(?:ts|css)$/.test(rutaNormal(id));

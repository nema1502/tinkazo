/**
 * Las reglas del armado para el ingreso propio (#557). Sin imports: lo lee `vite.config.ts`.
 *
 * - `VITE_INGRESO_PROPIO` vacía, `0` o `false` la apaga. `piloto` y `1` la prenden. Cualquier otro valor frena el armado.
 * - Prendida pide la llave de quien organiza (`VITE_LLAVE` en `1` o `prueba`) y el identificador de Google
 *   (`VITE_GOOGLE_CLIENT_ID`): sin ellos no hay con qué entrar ni con qué sellar.
 * - Apagada, ningún trozo trae un módulo de `src/ingreso/`: el sitio es el de siempre.
 * - Ninguna entrada que no sea `index.html` alcanza un módulo de `src/ingreso/`.
 * - Las banderas de lo que sigue en la entrada (`BANDERAS_DE_LA_ENTRADA`) valen `1` o nada, y piden la llave y el ingreso propio.
 *
 * Ningún mensaje escribe el valor de una variable.
 */

export type EntornoDelArmado = Record<string, string | undefined>;

/** Los valores de `VITE_INGRESO_PROPIO` con que queda apagada. */
export const INGRESO_APAGADO: readonly string[] = ["", "0", "false"];

/** Si el ingreso propio está en este armado. */
export const ingresoEnElArmado = (env: EntornoDelArmado): boolean => env["VITE_INGRESO_PROPIO"] === "1" || env["VITE_INGRESO_PROPIO"] === "piloto";

/**
 * Lo que sigue en la entrada, cada cosa con su bandera y todas apagadas: que selle Tinkazo por quien no prepara su aparato, el código por
 * correo nuestro, una sola cuenta por persona en todos sus aparatos, entrar a esa misma cuenta con una billetera, y la entrada sin el
 * proveedor. Todavía no hay código detrás de ninguna.
 */
export const BANDERAS_DE_LA_ENTRADA = ["VITE_SELLA_TINKAZO", "VITE_CORREO_PROPIO", "VITE_UNA_CUENTA", "VITE_PUERTAS", "VITE_SIN_PROVEEDOR"] as const;

/** Lo que frena el armado por esas banderas. */
function problemasDeLoQueSigue(env: EntornoDelArmado): string[] {
  const conQue = ingresoEnElArmado(env) && (env["VITE_LLAVE"] === "1" || env["VITE_LLAVE"] === "prueba");
  return BANDERAS_DE_LA_ENTRADA.flatMap((b) => {
    const v = env[b] ?? "";
    if (INGRESO_APAGADO.includes(v)) return [];
    if (v !== "1") return [`${b} vale vacía, 0 o false (apagada) o 1. Otro valor frena el armado.`];
    return conQue ? [] : [`${b}=1 pide VITE_LLAVE y VITE_INGRESO_PROPIO prendidas: es parte de esa entrada.`];
  });
}

/** Lo que frena el armado, en texto. Vacío si todo está bien. */
export function problemasDelIngreso(env: EntornoDelArmado): string[] {
  const valor = env["VITE_INGRESO_PROPIO"] ?? "";
  const problemas: string[] = problemasDeLoQueSigue(env);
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

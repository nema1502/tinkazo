/**
 * Las reglas del armado para Quiero más eventos (#775). Sin imports: lo lee `vite.config.ts`. Se va junto con `pedir-eventos.ts`.
 *
 * - `VITE_WHATSAPP_EVENTOS` vacía no se usa. Con algo que no es un número con su país, frena el armado: publicado así, el botón no
 *   saldría en ninguna pantalla y nadie se enteraría.
 * - Sin `VITE_PEDIR_EVENTOS=1` y sin número, ningún trozo trae código de `pedir-eventos.ts`: el sitio es el de siempre.
 *
 * Ningún mensaje escribe el valor de una variable.
 */

type EntornoDelArmado = Record<string, string | undefined>;

/** Las cifras de un número de teléfono con su país, o null si no tiene esa forma. Es la misma regla en el armado y en el sitio. */
export function cifrasDelNumero(valor: unknown): string | null {
  if (typeof valor !== "string" || !/^\+?[\d\s().-]+$/.test(valor.trim())) return null;
  const cifras = valor.replace(/\D/g, "");
  // Con su país son diez cifras o más, y ningún país empieza con cero.
  return /^[1-9]\d{9,14}$/.test(cifras) ? cifras : null;
}

/** Si el botón está en este armado: el mismo literal que va delante de cada uso en el sitio. */
export const pedirEnElArmado = (env: EntornoDelArmado): boolean => env["VITE_PEDIR_EVENTOS"] === "1" || !!env["VITE_WHATSAPP_EVENTOS"];

/** Lo que frena el armado antes de empezar, en texto. Vacío si todo está bien. */
export function problemasDePedir(env: EntornoDelArmado): string[] {
  const numero = env["VITE_WHATSAPP_EVENTOS"] ?? "";
  return numero === "" || cifrasDelNumero(numero) !== null
    ? []
    : ["VITE_WHATSAPP_EVENTOS no tiene forma de número con su país: van solo las cifras, con el país adelante y sin ceros antes. Vacía no se usa."];
}

/** Un módulo de un trozo, con cuánto de su código quedó. */
export interface ModuloDelTrozo {
  readonly id: string;
  readonly largo: number;
}

/** Los trozos que traen código de `pedir-eventos.ts` en un armado sin el botón. El que quedó sin una sola letra no viajó. */
export const pedirQueViajo = (trozos: readonly { readonly fileName: string; readonly modulos: readonly ModuloDelTrozo[] }[], prendido: boolean): string[] =>
  prendido ? [] : trozos.filter((t) => t.modulos.some((m) => m.largo > 0 && /\/src\/pedir-eventos(?:-en-el-build)?\.ts$/.test(m.id.replace(/\\/g, "/").replace(/\?.*$/, "")))).map((t) => t.fileName);

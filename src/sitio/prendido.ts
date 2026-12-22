/**
 * Si este armado lleva la cara nueva. Vive aparte porque lo importa `vite.config.ts` siempre: lo que escribe las páginas
 * (`en-el-build.ts`) se carga recién con la variable puesta, y sin ella el armado no lo lee.
 */
export type Entorno = Readonly<Record<string, string | undefined>>;

export const sitioNuevoEnElArmado = (env: Entorno): boolean => env.VITE_SITIO_NUEVO === "1";

/** Lo que frena el armado: un valor que no es 1 ni 0. */
export const problemasDelSitioNuevo = (env: Entorno): string[] =>
  ["", "0", "1"].includes(env.VITE_SITIO_NUEVO ?? "") ? [] : ["VITE_SITIO_NUEVO va en 1 o en 0."];

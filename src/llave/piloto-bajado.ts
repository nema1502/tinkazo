/**
 * La puerta del módulo de la llave a lo del piloto de la cuenta (#662) (`piezas-del-piloto.ts`), que se baja con `import()` solo con la
 * marca: sin ella, el módulo no suma ni un byte del piloto.
 *
 * Nada de esto espera: la pantalla de la llave se pinta en el acto, también en el toque de Sellar. Con la marca, el módulo lo pide apenas
 * baja (`pagina.ts`), con la página quieta. Si una pantalla se pinta antes de que llegue, sale como siempre y se vuelve a pintar al
 * llegar (`pantalla.ts`).
 */
import { textoDeLaLlave, type ClaveDeLaLlave } from "./textos";

export type PiezasDeLaLlave = typeof import("./piezas-del-piloto");

let piezas: PiezasDeLaLlave | null = null;
let bajando: Promise<PiezasDeLaLlave> | null = null;

/**
 * Tras un fallo, lo que se espera antes de pedirlo otra vez: con la red mala o el trozo bloqueado, cada texto de una pantalla no lo
 * vuelve a pedir. Mientras tanto, lo de siempre. La misma espera que la puerta del ingreso.
 */
export const ESPERA_TRAS_UN_FALLO_MS = 10_000;
let ultimoFallo: { en: number; error: unknown } | null = null;

/** Baja lo del piloto (una sola vez). Si falla, se puede volver a pedir pasado `ESPERA_TRAS_UN_FALLO_MS`. */
export function bajarLoDelPiloto(): Promise<PiezasDeLaLlave> {
  if (!bajando && ultimoFallo && Date.now() - ultimoFallo.en < ESPERA_TRAS_UN_FALLO_MS) return Promise.reject(ultimoFallo.error);
  bajando ??= import("./piezas-del-piloto").then(
    (m) => {
      ultimoFallo = null;
      return (piezas = m);
    },
    (e: unknown) => {
      bajando = null;
      ultimoFallo = { en: Date.now(), error: e };
      throw e;
    },
  );
  return bajando;
}

/** Lo del piloto si ya bajó, sin esperar nada. */
export const loDelPiloto = (): PiezasDeLaLlave | null => piezas;

/**
 * El texto de una clave de siempre de la llave: con el piloto y lo suyo ya bajado, el del piloto si lo hay. Con el piloto y sin lo suyo
 * todavía, lo pide y dice el de siempre.
 */
export function textoDeLaLlaveConPiloto(clave: ClaveDeLaLlave, idioma: "es" | "en", piloto: boolean): string {
  if (piloto) {
    if (piezas) return piezas.textoDeLaLlaveConPiloto(clave, idioma, true);
    // Con el literal de la bandera: sin el ingreso propio no hay piloto, y el armado no emite su trozo.
    if (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") void bajarLoDelPiloto().catch(() => undefined);
  }
  return textoDeLaLlave(clave, idioma);
}

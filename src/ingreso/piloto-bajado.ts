/**
 * La puerta a lo del piloto de la cuenta (#662) desde lo que baja todo el que abre la herramienta: la tecla, la ventana de entrar, Tu
 * cuenta, el premio y el pago. Archivo chico, sin textos del piloto: lo del piloto (`piezas-del-piloto.ts`) se baja con `import()` solo
 * con la marca, así quien no la tiene no suma ni un byte.
 *
 * Lo que tiene que decirse en el acto (la tecla, la línea junto a ella) no espera: hasta que baja, dice lo de siempre, y la tecla se
 * vuelve a escribir cuando llega. Con la marca, el ingreso lo pide apenas abre la herramienta (`entrada.ts`), mucho antes de cualquier
 * toque.
 */
import { pilotoDeLaCuenta } from "./piloto-cuenta";
import { textoDelIngreso, type ClaveDelIngreso } from "./textos";
import type { PalabrasDelPiloto } from "./tecla";

export type PiezasDelPiloto = typeof import("./piezas-del-piloto");

let piezas: PiezasDelPiloto | null = null;
let bajando: Promise<PiezasDelPiloto> | null = null;
/** Lo que espera a que llegue (una lista, sin nada que corra al cargar este archivo: sin la bandera el armado lo borra entero). */
let alLlegar: Array<() => void> = [];

/**
 * Tras un fallo, lo que se espera antes de pedirlo otra vez: con la red mala o el trozo bloqueado, cada repintado de la tecla, del premio
 * o del pago no lo vuelve a pedir. Mientras tanto, lo de siempre.
 */
export const ESPERA_TRAS_UN_FALLO_MS = 10_000;
let ultimoFallo: { en: number; error: unknown } | null = null;

/** Baja lo del piloto (una sola vez). Si falla, se puede volver a pedir pasado `ESPERA_TRAS_UN_FALLO_MS`. */
export function bajarElPiloto(): Promise<PiezasDelPiloto> {
  if (!bajando && ultimoFallo && Date.now() - ultimoFallo.en < ESPERA_TRAS_UN_FALLO_MS) return Promise.reject(ultimoFallo.error);
  bajando ??= import("./piezas-del-piloto").then(
    (m) => {
      ultimoFallo = null;
      piezas = m;
      const avisos = alLlegar;
      alLlegar = [];
      for (const f of avisos) f();
      return m;
    },
    (e: unknown) => {
      bajando = null;
      ultimoFallo = { en: Date.now(), error: e };
      throw e;
    },
  );
  return bajando;
}

/** Lo del piloto si ya bajó, sin esperar nada: lo que usa lo que se dice en el acto. */
export const piezasDelPiloto = (): PiezasDelPiloto | null => piezas;

/** Con la marca y sin lo del piloto todavía: lo pide, y `f` corre cuando llega (una vez). */
export function cuandoBajeElPiloto(f: () => void): void {
  if (!alLlegar.includes(f)) alLlegar.push(f);
  void bajarElPiloto().catch(() => undefined);
}

/**
 * Lo que ya se escribió con `textoConPiloto` sin lo del piloto todavía: con la marca, `f` lo vuelve a escribir cuando llega (una vez).
 * Sin la marca, o con lo del piloto ya bajado, no hace nada: ya dice lo que tiene que decir.
 */
export function reescribirAlBajar(f: () => void, piloto: boolean = pilotoDeLaCuenta()): void {
  if (piloto && !piezas) cuandoBajeElPiloto(f);
}

/**
 * El texto de una clave del ingreso de siempre: con la marca y lo del piloto ya bajado, el del piloto si lo hay. Con la marca y sin lo
 * del piloto todavía, lo pide y dice el de siempre.
 */
export function textoConPiloto(clave: ClaveDelIngreso, idioma: "es" | "en", piloto: boolean = pilotoDeLaCuenta()): string {
  if (piloto) {
    if (piezas) return piezas.textoDelIngresoConPiloto(clave, idioma, true);
    void bajarElPiloto().catch(() => undefined);
  }
  return textoDelIngreso(clave, idioma);
}

/** Las palabras del piloto para la tecla (`ponerPalabrasDelPiloto` de `tecla.ts`): las pone el ingreso al bajar. */
export const palabrasParaLaTecla: PalabrasDelPiloto = {
  texto: (clave, idioma) => textoConPiloto(clave, idioma),
  deLaCuenta: (clave, idioma) => piezas?.textoDeLaCuenta(clave, idioma) ?? null,
  listas: () => piezas !== null,
  cuandoLleguen: (f) => cuandoBajeElPiloto(f),
};

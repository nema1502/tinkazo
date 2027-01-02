import { CENTAVO, DOLAR, LLEGA_MINIMO_DEL_RETIRO } from "../campana/comision-cuenta";
import { type CobroDelEvento, esAforo } from "../campana/cobro-evento";

/**
 * Lo que paga una empresa por su sorteo: un solo precio fijo y hasta cuántas personas (`src/campana/cobro-evento.ts`). Son dos
 * variables que van juntas, con los mismos nombres en el sitio (con `VITE_` delante) y en la sala, y nacen vacías:
 *
 * - `EVENTO_EMPRESA_PRECIO`: lo que cuesta, en dólares digitales con punto y hasta dos decimales.
 * - `EVENTO_EMPRESA_PERSONAS`: hasta cuántas personas se anotan, de 2 a 300.
 *
 * El pago viaja por el camino del retiro, así que el precio tiene que ser al menos el costo del retiro más 1 dólar. Con cualquier cosa
 * que no cuadre la lectura es `null` y no se cobra: nunca se cobra un monto dudoso.
 *
 * Es un archivo sin nada del navegador a propósito: lo leen el sitio, la sala y `vite.config.ts`.
 */

/** Un número leído del entorno: sin poner, mal escrito, o un valor bueno. */
export type LecturaDeNumero<N = bigint> = { tipo: "vacio" } | { tipo: "mal-escrito" } | { tipo: "valido"; valor: N };

const FORMA_DEL_MONTO = /^\d{1,3}(\.\d{1,2})?$/;
const FORMA_DE_LAS_PERSONAS = /^\d{1,3}$/;

const texto = (crudo: unknown): string | null | undefined => {
  if (crudo === undefined || crudo === null) return undefined;
  return typeof crudo === "string" ? crudo.trim() : null;
};

/** Lee un monto a stroops, en centavos justos y sin redondear. Cero es mal escrito. */
export function leerMonto(crudo: unknown): LecturaDeNumero {
  const s = texto(crudo);
  if (s === undefined || s === "") return { tipo: "vacio" };
  if (s === null || !FORMA_DEL_MONTO.test(s)) return { tipo: "mal-escrito" };
  const [enteros = "0", decimales = ""] = s.split(".");
  const stroops = BigInt(enteros) * DOLAR + BigInt(decimales.padEnd(2, "0")) * CENTAVO;
  return stroops > 0n ? { tipo: "valido", valor: stroops } : { tipo: "mal-escrito" };
}

/** Lee hasta cuántas personas entran. Fuera de lo que una sala admite es mal escrito. */
export function leerPersonas(crudo: unknown): LecturaDeNumero<number> {
  const s = texto(crudo);
  if (s === undefined || s === "") return { tipo: "vacio" };
  if (s === null || !FORMA_DE_LAS_PERSONAS.test(s)) return { tipo: "mal-escrito" };
  const n = Number(s);
  return esAforo(n) ? { tipo: "valido", valor: n } : { tipo: "mal-escrito" };
}

/**
 * El mismo precio en bolivianos (`VITE_EVENTO_EMPRESA_BS`), un entero de 1 a 9.999, o `null` si no está o está mal escrito. Lo dicen solo los
 * textos: con dólares digitales se cobra siempre el otro.
 */
export function leerBolivianos(crudo: unknown): number | null {
  const s = texto(crudo);
  return typeof s === "string" && /^[1-9]\d{0,3}$/.test(s) ? Number(s) : null;
}

/** Lo menos que puede valer el precio: el costo del retiro más lo que tiene que llegar. */
export const minimoPosible = (costo: bigint): bigint => costo + LLEGA_MINIMO_DEL_RETIRO;

/** El cobro, o `null` si algo falta o está mal escrito. `costo` es el costo del retiro por el que viaja el pago, en stroops. */
export function leerElCobroDelEvento(crudo: { precio: unknown; personas: unknown }, costo: bigint): CobroDelEvento | null {
  const precio = leerMonto(crudo.precio);
  const personas = leerPersonas(crudo.personas);
  if (precio.tipo !== "valido" || personas.tipo !== "valido" || precio.valor < minimoPosible(costo)) return null;
  return { precio: precio.valor, personas: personas.valor };
}

import { MAX_BATCHES, MAX_PLACES, U64_MAX } from "../protocol/v3/constantes";
import { decodeAddress } from "../protocol/v3/direccion";

/**
 * El recibo de un evento con tandas: lo que hace falta para comprobarlo años después sin Tinkazo (docs/protocolo-v3.md §13.1).
 *
 * Acá están solo su forma, cómo se escribe y cómo se lee. No dice quién ganó: eso se rehace siempre (`revisar.ts`). Los nombres
 * de los campos escritos son los de la especificación y van en inglés, porque lo puede leer cualquiera (docs/recibo-v3.md).
 *
 * Lo que se lee viene de un enlace y lo escribió quien lo armó: se revisa campo por campo, y si uno no tiene su forma no hay
 * recibo. Un campo de más no molesta.
 */

export const VERSION_DEL_RECIBO = 3;

/** Una transacción de la red. Con el hash alcanza para buscarla: lo demás hace falta cuando la red ya no la tiene a mano. */
export interface TransaccionDelRecibo {
  /** 32 bytes en hexadecimal, en minúsculas. */
  readonly hash: string;
  /** El sobre firmado, en XDR y base64. */
  readonly sobre?: string;
  readonly bloque?: number;
  /** La hora de cierre de su bloque, en segundos enteros (§3). */
  readonly hora?: bigint;
  /** La misma hora en milisegundos, si se tiene. */
  readonly horaMs?: bigint;
  /** Los bytes de su resultado: lo devuelto y los avisos (`InvokeHostFunctionSuccessPreImage`), en XDR y base64. */
  readonly resultado?: string;
}

export interface TandaDelRecibo {
  /** La transacción de su sello. `null` solo en la tanda 1, si se selló en la misma llamada que abrió el evento. */
  readonly sello: TransaccionDelRecibo | null;
  /** La firma de drand de su ronda, comprimida: 48 bytes en hexadecimal. `null` si todavía no salió su número. */
  readonly firma: string | null;
  /** Las etiquetas de su programa, una por premio y con su número. `null` si no vinieron. */
  readonly etiquetas: readonly string[] | null;
  /** La sal de quienes llegaron en esta tanda, desde la 2 (§6). `null` si no sumó a nadie. */
  readonly sal: string | null;
}

export interface Recibo {
  readonly red: string;
  readonly contrato: string;
  /** El sha256 de su `.wasm`. */
  readonly wasm?: string;
  readonly organiza: string;
  readonly clave: string;
  /** El número de sala: el N de «Sorteo #N». */
  readonly sala?: bigint;
  /** La lista final, en su orden. */
  readonly lista: readonly string[];
  readonly apertura: TransaccionDelRecibo;
  readonly tandas: readonly TandaDelRecibo[];
  readonly cierre: TransaccionDelRecibo | null;
}

/* ---------------------------------------------------------------- escribir */

/** Un entero de 64 bits en JSON: un número, o texto decimal si pasa de 2^53 - 1 (§14). */
const u64EnJson = (x: bigint): number | string => (x <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(x) : String(x));

export interface ComoSeEscribe {
  /**
   * Sin los sobres ni los resultados, para un enlace largo que no los aguanta. Van siempre los hashes, las horas, las firmas, las
   * etiquetas y las sales, y los sobres se leen del historial por su hash. Por omisión, el recibo entero.
   */
  readonly sinSobres?: boolean;
}

const escribirTransaccion = (t: TransaccionDelRecibo, como: ComoSeEscribe): object => ({
  hash: t.hash,
  ...(t.bloque === undefined ? {} : { ledger: t.bloque }),
  ...(t.hora === undefined ? {} : { time: u64EnJson(t.hora) }),
  ...(t.horaMs === undefined ? {} : { time_ms: u64EnJson(t.horaMs) }),
  ...(como.sinSobres || t.sobre === undefined ? {} : { envelope: t.sobre }),
  ...(como.sinSobres || t.resultado === undefined ? {} : { result: t.resultado }),
});

/** El recibo como se guarda en un archivo o en un enlace: un objeto que se puede pasar a JSON tal cual. */
export function escribirRecibo(r: Recibo, como: ComoSeEscribe = {}): object {
  return {
    v: VERSION_DEL_RECIBO,
    net: r.red,
    contract: r.contrato,
    ...(r.wasm === undefined ? {} : { wasm: r.wasm }),
    organizer: r.organiza,
    key: r.clave,
    ...(r.sala === undefined ? {} : { room: u64EnJson(r.sala) }),
    list: [...r.lista],
    open: escribirTransaccion(r.apertura, como),
    batches: r.tandas.map((t) => ({
      ...(t.sello === null ? {} : { seal: escribirTransaccion(t.sello, como) }),
      ...(t.firma === null ? {} : { signature: t.firma }),
      ...(t.etiquetas === null ? {} : { labels: [...t.etiquetas] }),
      ...(t.sal === null ? {} : { salt: t.sal }),
    })),
    ...(r.cierre === null ? {} : { close: escribirTransaccion(r.cierre, como) }),
  };
}

/* -------------------------------------------------------------------- leer */

/**
 * Por qué no se pudo leer:
 * - `no-es`: no es el recibo de un evento con tandas.
 * - `mas-nuevo`: lo escribió una versión que esta página todavía no conoce.
 * - `muy-grande`: pasa de lo que se lee (`TOPES`).
 * - `navegador-viejo`: vino comprimido en un enlace, y este navegador no lo sabe abrir (`leerEnlace`).
 * - `campo`: es uno, y a ese campo le falta algo o no tiene su forma.
 */
export type ReciboLeido =
  | { readonly ok: true; readonly recibo: Recibo }
  | { readonly ok: false; readonly porque: "no-es" | "mas-nuevo" | "muy-grande" | "navegador-viejo" }
  | { readonly ok: false; readonly porque: "campo"; readonly campo: string };

class CampoMalo extends Error {
  constructor(readonly campo: string) {
    super(campo);
  }
}

type Objeto = { readonly [campo: string]: unknown };
const esObjeto = (x: unknown): x is Objeto => typeof x === "object" && x !== null && !Array.isArray(x);
const HEX_32 = /^[0-9a-f]{64}$/;
const HEX_48 = /^[0-9a-f]{96}$/;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

/**
 * Hasta dónde se lee, para que un enlace armado con mala intención no trabe el celular de quien lo abre. Están lejos de lo que puede
 * traer uno bueno: una transacción de contrato pesa hasta 132.096 bytes, y lo que devuelve con sus avisos, 16.384.
 *
 * Estos son por campo, y muchos campos al tope suman demasiado: por eso `total`. Los dos se miran con el recibo ya en la memoria. El
 * que cuida la memoria es `enlace`, y lo mira `leerEnlace` mientras descomprime.
 */
export const TOPES = {
  /** Las líneas de la lista. */
  lineas: 100_000,
  /** Las letras de cada línea y de cada etiqueta. */
  letras: 1_000,
  /** Las letras de cada sobre y de cada resultado, en base64. */
  sobre: 400_000,
  resultado: 100_000,
  /** Las letras de la lista, las etiquetas, los sobres y los resultados, todas juntas. Una lista de 100.000 personas ocupa la mitad. */
  total: 4_000_000,
  /** Los bytes de lo que viene en un enlace, ya descomprimido. */
  enlace: 8_000_000,
} as const;

const conForma = (forma: RegExp, tope = 96) => (x: unknown, campo: string): string => {
  if (typeof x !== "string" || x.length > tope || !forma.test(x)) throw new CampoMalo(campo);
  return x;
};
const hex32 = conForma(HEX_32);
const hex48 = conForma(HEX_48);
const unSobre = conForma(BASE64, TOPES.sobre);
const unResultado = conForma(BASE64, TOPES.resultado);

function u64(x: unknown, campo: string): bigint {
  if (typeof x === "number" && Number.isSafeInteger(x) && x >= 0) return BigInt(x);
  // Un entero grande va como texto decimal, escrito de una sola forma.
  if (typeof x === "string" && x.length <= 20 && /^[1-9][0-9]*$/.test(x) && BigInt(x) <= U64_MAX) return BigInt(x);
  throw new CampoMalo(campo);
}

function direccion(x: unknown, campo: string, clase?: "contract"): string {
  try {
    if (typeof x === "string" && (clase === undefined || decodeAddress(x).kind === clase) && decodeAddress(x)) return x;
  } catch {
    /* no es una dirección */
  }
  throw new CampoMalo(campo);
}

function lista(x: unknown, campo: string, tope: number): unknown[] {
  if (!Array.isArray(x) || x.length > tope) throw new CampoMalo(campo);
  return x as unknown[];
}
const textos = (x: unknown, campo: string, tope: number): string[] =>
  lista(x, campo, tope).map((t, i) => {
    if (typeof t !== "string" || t.length > TOPES.letras) throw new CampoMalo(`${campo}.${i}`);
    return t;
  });

/** Un campo que puede faltar. `null` vale como si no viniera. */
const siVino = <T>(x: unknown, leer: () => T): T | null => (x === undefined || x === null ? null : leer());

function transaccion(x: unknown, campo: string): TransaccionDelRecibo {
  if (!esObjeto(x)) throw new CampoMalo(campo);
  const sobre = siVino(x.envelope, () => unSobre(x.envelope, `${campo}.envelope`));
  const resultado = siVino(x.result, () => unResultado(x.result, `${campo}.result`));
  const hora = siVino(x.time, () => u64(x.time, `${campo}.time`));
  const horaMs = siVino(x.time_ms, () => u64(x.time_ms, `${campo}.time_ms`));
  const bloque = siVino(x.ledger, () => {
    if (typeof x.ledger !== "number" || !Number.isSafeInteger(x.ledger) || x.ledger < 1) throw new CampoMalo(`${campo}.ledger`);
    return x.ledger;
  });
  return {
    hash: hex32(x.hash, `${campo}.hash`),
    ...(sobre === null ? {} : { sobre }),
    ...(bloque === null ? {} : { bloque }),
    ...(hora === null ? {} : { hora }),
    ...(horaMs === null ? {} : { horaMs }),
    ...(resultado === null ? {} : { resultado }),
  };
}

function tanda(x: unknown, i: number): TandaDelRecibo {
  const campo = `batches.${i}`;
  if (!esObjeto(x)) throw new CampoMalo(campo);
  const sello = siVino(x.seal, () => transaccion(x.seal, `${campo}.seal`));
  if (sello === null && i > 0) throw new CampoMalo(`${campo}.seal`);
  return {
    sello,
    firma: siVino(x.signature, () => hex48(x.signature, `${campo}.signature`)),
    etiquetas: siVino(x.labels, () => textos(x.labels, `${campo}.labels`, MAX_PLACES)),
    sal: siVino(x.salt, () => hex32(x.salt, `${campo}.salt`)),
  };
}

/** Las letras de todo lo que puede ser largo. */
function letrasDe({ lista: nombres, apertura, tandas, cierre }: Recibo): number {
  const deTextos = (textos: readonly string[]): number => textos.reduce((n, t) => n + t.length, 0);
  const deUna = (t: TransaccionDelRecibo | null): number => (t?.sobre?.length ?? 0) + (t?.resultado?.length ?? 0);
  return deTextos(nombres) + deUna(apertura) + deUna(cierre) + tandas.reduce((n, t) => n + deUna(t.sello) + deTextos(t.etiquetas ?? []), 0);
}

/** Lee un recibo que vino de afuera, ya pasado por JSON. Nunca lanza. El de un enlace se lee con `leerEnlace`. */
export function leerRecibo(x: unknown): ReciboLeido {
  if (!esObjeto(x) || typeof x.v !== "number" || x.v < VERSION_DEL_RECIBO) return { ok: false, porque: "no-es" };
  if (x.v !== VERSION_DEL_RECIBO) return { ok: false, porque: "mas-nuevo" };
  try {
    if (typeof x.net !== "string") throw new CampoMalo("net");
    const wasm = siVino(x.wasm, () => hex32(x.wasm, "wasm"));
    const sala = siVino(x.room, () => u64(x.room, "room"));
    const recibo: Recibo = {
      red: x.net,
      contrato: direccion(x.contract, "contract", "contract"),
      ...(wasm === null ? {} : { wasm }),
      organiza: direccion(x.organizer, "organizer"),
      clave: hex32(x.key, "key"),
      ...(sala === null ? {} : { sala }),
      lista: textos(x.list, "list", TOPES.lineas),
      apertura: transaccion(x.open, "open"),
      tandas: lista(x.batches, "batches", MAX_BATCHES).map(tanda),
      cierre: siVino(x.close, () => transaccion(x.close, "close")),
    };
    return letrasDe(recibo) > TOPES.total ? { ok: false, porque: "muy-grande" } : { ok: true, recibo };
  } catch (e) {
    if (e instanceof CampoMalo) return { ok: false, porque: "campo", campo: e.campo };
    throw e;
  }
}

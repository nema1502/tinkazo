import type { Published } from "../../protocol/v3/avisos";
import type { BatchState, CloseArgs, EventV3, FirstSeal, OpenArgs, OpenOk, Pool, SealArgs, SealOk, When } from "../../protocol/v3/evento";

/**
 * La forma del contrato v3 en la red: qué campos tiene cada cosa y de qué tipo es cada uno (docs/protocolo-v3.md §9).
 *
 * Es el único archivo que hay que tocar si el contrato suma un campo. Los nombres no se copian: son los de
 * `src/protocol/v3`, y cada tabla tiene que nombrar exactamente los campos de su tipo de allá. Si el protocolo suma, saca o
 * renombra uno, los tipos fallan acá. Todo lo demás de esta carpeta recorre las tablas. `forma.test.ts` las compara con las de
 * la especificación (§9.5), que son las del `.wasm`.
 */

/** Los tipos de los campos, con el valor que tiene cada uno en la aplicación. */
interface ValoresSimples {
  readonly u32: number;
  readonly u64: bigint;
  readonly siNo: boolean;
  readonly texto: string;
  /** Una dirección G o C. */
  readonly cuenta: string;
  readonly cuentas: readonly string[];
  /** 32 bytes en hexadecimal, en minúsculas. */
  readonly huella: string;
  /** Una firma de drand sin comprimir: 96 bytes. */
  readonly firma: Uint8Array;
  /** La misma firma comprimida: 48 bytes en hexadecimal, en minúsculas. */
  readonly firmaComprimida: string;
  readonly lineas: readonly number[];
  /** Líneas guardadas en un solo bloque de bytes, 4 por línea. */
  readonly lineasJuntas: readonly number[];
  readonly listaAnunciada: OpenArgs["listLock"];
  readonly vuelta: Pool;
  readonly cuando: When;
}
export type TipoSimple = keyof ValoresSimples;

/**
 * Un campo que el contrato declara `Option` lleva un `?` al final de su tipo. Solo ese puede ser `null`, que quiere decir vacío a
 * propósito.
 */
export type Valores = ValoresSimples & { readonly [T in TipoSimple as `${T}?`]: ValoresSimples[T] | null };
export type Tipo = keyof Valores;

/**
 * Los tipos de campo que le sirven a un valor: un `bigint` solo puede ir como `u64`, por ejemplo. Y si el valor puede ser nulo, el
 * tipo también, y al revés: así la marca del `Option` no se puede olvidar ni poner de más.
 */
type TipoPara<V> = {
  [T in Tipo]: [NonNullable<V>] extends [NonNullable<Valores[T]>] ? ([null extends V ? true : false] extends [null extends Valores[T] ? true : false] ? T : never) : never;
}[Tipo];

/** Una tabla con todos los campos de `C` y ninguno más. */
export type Tabla<C> = { readonly [K in keyof C]-?: TipoPara<C[K]> };

/** El nombre de un campo en la red: `addCount` es `add_count`. */
export const nombreEnLaRed = (campo: string): string => campo.replace(/[A-Z]/g, (letra) => `_${letra.toLowerCase()}`);

/* ---------------------------------------------------------- los argumentos */

/**
 * Lo que se fija al abrir (`Setup`), sin lo que va aparte. `time` y `room` no son argumentos: los pone la red. `metaRaw` tampoco es
 * un campo: son los bytes de `meta`.
 */
export type CamposDeApertura = Omit<OpenArgs, "organizer" | "key" | "first" | "validUntil" | "time" | "room" | "metaRaw">;
export const APERTURA = {
  devices: "cuentas",
  flags: "u32",
  maxBatches: "u32",
  notBefore: "u64",
  endsAt: "u64",
  tailDays: "u32",
  listLock: "listaAnunciada",
  terms: "huella",
  meta: "texto",
} as const satisfies Tabla<CamposDeApertura>;

/** La tanda 1 de una apertura (`FirstBatch`). */
export const PRIMERA_TANDA = {
  addCount: "u32",
  addHash: "huella",
  retire: "lineas",
  absent: "lineas",
  prizes: "u32",
  alternates: "u32",
  pool: "vuelta",
  when: "cuando",
  program: "huella",
  meta: "texto",
} as const satisfies Tabla<Omit<FirstSeal, "metaRaw">>;

/** Los argumentos de un sello (`SealArgs`), sin quién y qué tanda, que van aparte. */
export type CamposDeSello = Omit<SealArgs, "by" | "batch" | "time" | "metaRaw">;
export const SELLO = {
  ...PRIMERA_TANDA,
  validUntil: "u64",
  prevSignature: "firma?",
} as const satisfies Tabla<CamposDeSello>;

/* ------------------------------------------------------- lo que queda guardado */

/** Un evento en el estado del contrato (`Event`). `openedAt` es la hora del bloque de su apertura, y la pide el cierre (§5.5). */
export type CamposDelEvento = Pick<OpenArgs, "organizer" | "key"> &
  CamposDeApertura &
  Pick<OpenOk, "openedAt" | "room"> &
  Pick<CloseArgs, "batches"> &
  Pick<SealOk, "count" | "commitment"> &
  Readonly<ReturnType<EventV3["summary"]>> & { readonly closed: EventV3["isClosed"] };
export const EVENTO = {
  ...APERTURA,
  organizer: "cuenta",
  key: "huella",
  openedAt: "u64",
  room: "u64",
  closed: "siNo",
  batches: "u32",
  count: "u32",
  commitment: "huella",
  won: "lineasJuntas",
  retired: "lineasJuntas",
} as const satisfies Tabla<CamposDelEvento>;

/**
 * Una tanda en el estado (`Batch`). `selected` y `randomness` son `null` mientras no está grabada. Las ausencias no se guardan:
 * van en el aviso del sello siguiente o del cierre (§9.4).
 */
export type CamposDeTanda = Pick<BatchState, "round" | "count" | "prizes" | "alternates" | "pool" | "selected"> &
  Pick<SealOk, "commitment"> & { readonly randomness: CamposDelAviso<"drawn">["randomness"] | null };
export const TANDA = {
  round: "u64",
  count: "u32",
  commitment: "huella",
  prizes: "u32",
  alternates: "u32",
  pool: "vuelta",
  randomness: "huella?",
  selected: "lineas?",
} as const satisfies Tabla<CamposDeTanda>;

/** Las claves con que el contrato guarda cada cosa (`DataKey`). */
export const CLAVES = { evento: "Event", tanda: "Batch" } as const;

/* --------------------------------------------------------- lo que contesta open */

/** Lo que devuelve `open` (`OpenReceipt`). `round` es la ronda de la tanda 1, o `null` si la apertura no la traía. */
export type CamposDeAperturaHecha = { readonly id: string } & Pick<OpenOk, "openedAt" | "room"> & { readonly round: SealOk["round"] | null };
export const APERTURA_HECHA = {
  id: "huella",
  openedAt: "u64",
  room: "u64",
  round: "u64?",
} as const satisfies Tabla<CamposDeAperturaHecha>;

/* ------------------------------------------------------------- los avisos */

export type NombreDeAviso = Published["name"];
type AvisoPublicado<N extends NombreDeAviso> = Extract<Published, { name: N }>;
/** Los temas que un aviso tiene de verdad: el protocolo escribe `undefined` en los que no. */
type Temas<N extends NombreDeAviso> = {
  [K in keyof AvisoPublicado<N>["topics"] as [AvisoPublicado<N>["topics"][K]] extends [undefined] ? never : K]: AvisoPublicado<N>["topics"][K];
};
/** Todos los campos de un aviso, los de los temas y los del dato juntos: así da igual si uno pasa del dato a los temas. */
export type CamposDelAviso<N extends NombreDeAviso> = Temas<N> & AvisoPublicado<N>["data"];

export const AVISOS = {
  opened: {
    id: "huella",
    organizer: "cuenta",
    room: "u64",
    opened_at: "u64",
    devices: "cuentas",
    flags: "u32",
    max_batches: "u32",
    not_before: "u64",
    ends_at: "u64",
    tail_days: "u32",
    list_lock: "listaAnunciada",
    terms: "huella",
    meta: "texto",
    valid_until: "u64",
  },
  sealed: {
    id: "huella",
    batch: "u32",
    commitment: "huella",
    opened_at: "u64",
    by: "cuenta",
    when: "cuando",
    round: "u64",
    count: "u32",
    add_count: "u32",
    add_hash: "huella",
    retire: "lineas",
    absent: "lineas",
    prizes: "u32",
    alternates: "u32",
    everyone: "siNo",
    program: "huella",
    meta: "texto",
    valid_until: "u64",
  },
  drawn: { id: "huella", batch: "u32", round: "u64", signature: "firmaComprimida", randomness: "huella", selected: "lineas" },
  closed: { id: "huella", opened_at: "u64", by: "cuenta", batches: "u32", absent: "lineas" },
} as const satisfies { readonly [N in NombreDeAviso]: Tabla<CamposDelAviso<N>> };

/**
 * El lugar de cada tema en su aviso, después del nombre. Se usa para pedirle a la red solo los que interesan. Con el nombre son
 * cuatro como mucho, que es lo que admite un filtro.
 */
export const TEMAS = {
  opened: { id: 0, organizer: 1, room: 2 },
  sealed: { id: 0, batch: 1, commitment: 2 },
  drawn: { id: 0, batch: 1 },
  closed: { id: 0 },
} as const satisfies { readonly [N in NombreDeAviso]: { readonly [K in keyof Temas<N>]: number } };

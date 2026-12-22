import { Address, scValToNative, xdr } from "@stellar/stellar-sdk";
import { assertU32, assertU64 } from "../../protocol/v3/constantes";
import { nombreEnLaRed, type Tipo, type TipoSimple, type Valores } from "./forma";

/**
 * Cómo se escribe y se lee cada tipo de campo en la red (docs/protocolo-v3.md §9). Los campos y sus nombres están en
 * `forma.ts`: acá no se nombra ninguno.
 *
 * Al escribir, un valor que no entra en su tipo lanza: la red cortaría la llamada igual. Al leer pasa lo contrario: lo que
 * falta, o vino con otra forma, es `undefined`, que quiere decir desconocido y nunca vacío ni cero. `null` es vacío a propósito, y
 * sale solo de un campo que el contrato declara `Option` y de una lista sin anunciar.
 */

const V = xdr.ScVal;
const HUELLA = /^[0-9a-f]{64}$/;
const FIRMA_COMPRIMIDA = /^[0-9a-f]{96}$/;

const simbolo = (nombre: string): xdr.ScVal => V.scvSymbol(nombre);
/** La variante de un enum del contrato: `remaining` es `Remaining`. */
const variante = (nombre: string, ...datos: xdr.ScVal[]): xdr.ScVal => V.scvVec([simbolo(`${nombre.charAt(0).toUpperCase()}${nombre.slice(1)}`), ...datos]);

const deHex = (hex: string): Uint8Array => Uint8Array.from({ length: hex.length / 2 }, (_, i) => parseInt(hex.slice(i * 2, i * 2 + 2), 16));
const aHex = (bytes: Uint8Array): string => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");

const u32 = (x: number): xdr.ScVal => {
  assertU32(x, "un campo");
  return V.scvU32(x);
};
const u64 = (x: bigint): xdr.ScVal => {
  assertU64(x, "un campo");
  return V.scvU64(x);
};
const huella = (hex: string): xdr.ScVal => {
  if (!HUELLA.test(hex)) throw new RangeError("una huella son 32 bytes en hexadecimal, en minúsculas");
  return V.scvBytes(deHex(hex));
};
const cuenta = (direccion: string): xdr.ScVal => new Address(direccion).toScVal();

/** El tipo sin su marca, y si el contrato lo declara `Option`. */
function sinMarca(tipo: Tipo): { readonly simple: TipoSimple; readonly opcion: boolean } {
  const opcion = tipo.endsWith("?");
  return { simple: (opcion ? tipo.slice(0, -1) : tipo) as TipoSimple, opcion };
}

const ESCRIBIR: { readonly [T in TipoSimple]: (valor: NonNullable<Valores[T]>) => xdr.ScVal } = {
  u32,
  u64,
  siNo: (x) => V.scvBool(x),
  texto: (x) => V.scvString(x),
  cuenta,
  cuentas: (x) => V.scvVec(x.map(cuenta)),
  huella,
  firma: (x) => {
    if (x.length !== 96) throw new RangeError("una firma sin comprimir tiene 96 bytes");
    return V.scvBytes(x);
  },
  firmaComprimida: (hex) => {
    if (!FIRMA_COMPRIMIDA.test(hex)) throw new RangeError("una firma comprimida son 48 bytes en hexadecimal, en minúsculas");
    return V.scvBytes(deHex(hex));
  },
  lineas: (x) => V.scvVec(x.map(u32)),
  lineasJuntas: (x) => {
    const bytes = new Uint8Array(x.length * 4);
    const vista = new DataView(bytes.buffer);
    x.forEach((linea, i) => {
      assertU32(linea, "una línea");
      vista.setUint32(i * 4, linea);
    });
    return V.scvBytes(bytes);
  },
  listaAnunciada: (x) => variante("announced", huella(x.hash), u32(x.count)),
  vuelta: (x) => variante(x),
  cuando: (x) => ("now" in x ? variante("now", u32(x.now)) : variante("at", u64(x.at))),
};

/** Un valor suelto, como lo recibe el contrato. Solo pueden ir sin valor un `Option` y la lista sin anunciar, que tiene su variante. */
export function escribir<T extends Tipo>(tipo: T, valor: Valores[T] | null | undefined): xdr.ScVal {
  const { simple, opcion } = sinMarca(tipo);
  if (valor === null || valor === undefined) {
    if (opcion) return V.scvVoid();
    if (simple === "listaAnunciada") return variante("unannounced");
    throw new RangeError(`falta un campo de tipo ${tipo}`);
  }
  return ESCRIBIR[simple](valor as never);
}

/** Una estructura del contrato: un mapa con todos los campos de la tabla, ordenados por su nombre en la red. */
export function escribirCampos<C extends { readonly [campo: string]: Tipo }>(tabla: C, valores: { readonly [K in keyof C]?: unknown }): xdr.ScVal {
  const filas = Object.entries(tabla).map(([campo, tipo]): [string, xdr.ScVal] => {
    try {
      return [nombreEnLaRed(campo), escribir(tipo, valores[campo] as Valores[Tipo] | null | undefined)];
    } catch (e) {
      throw new RangeError(`${nombreEnLaRed(campo)}: ${e instanceof Error ? e.message : String(e)}`, { cause: e });
    }
  });
  filas.sort(([a], [b]) => (a < b ? -1 : 1));
  return V.scvMap(filas.map(([nombre, val]) => new xdr.ScMapEntry({ key: simbolo(nombre), val })));
}

/* ------------------------------------------------------------------- leer */

/** Un valor de la red en JavaScript, o `undefined` si no se entiende. */
function nativo(valor: xdr.ScVal): unknown {
  try {
    return scValToNative(valor);
  } catch {
    return undefined;
  }
}

/** Todos los elementos de un vector, o `undefined` si falta uno: una lista a medias no es la lista. */
function todos<R>(valor: xdr.ScVal, uno: (v: xdr.ScVal) => R | undefined): R[] | undefined {
  if (valor.type !== "scvVec") return undefined;
  const salida: R[] = [];
  for (const v of valor.vec ?? []) {
    const leido = uno(v);
    if (leido === undefined) return undefined;
    salida.push(leido);
  }
  return salida;
}

const leerU32 = (v: xdr.ScVal): number | undefined => (v.type === "scvU32" ? v.u32 : undefined);
const leerU64 = (v: xdr.ScVal): bigint | undefined => (v.type === "scvU64" ? v.u64 : undefined);
const leerCuenta = (v: xdr.ScVal): string | undefined => (v.type === "scvAddress" ? Address.fromScVal(v).toString() : undefined);
const leerBytes = (v: xdr.ScVal | undefined, largo?: number): Uint8Array | undefined => {
  if (v?.type !== "scvBytes") return undefined;
  const bytes = nativo(v);
  return bytes instanceof Uint8Array && (largo === undefined || bytes.length === largo) ? Uint8Array.from(bytes) : undefined;
};
const leerHex = (v: xdr.ScVal | undefined, largo: number): string | undefined => {
  const bytes = leerBytes(v, largo);
  return bytes && aHex(bytes);
};
const leerHuella = (v: xdr.ScVal | undefined): string | undefined => leerHex(v, 32);
/** La variante de un enum, con el nombre como lo dice el protocolo, y sus datos. */
const leerVariante = (v: xdr.ScVal): { nombre: string; datos: readonly xdr.ScVal[] } | undefined => {
  if (v.type !== "scvVec") return undefined;
  const [primero, ...datos] = v.vec ?? [];
  const nombre = primero?.type === "scvSymbol" ? nativo(primero) : undefined;
  return typeof nombre === "string" && nombre ? { nombre: nombre.charAt(0).toLowerCase() + nombre.slice(1), datos } : undefined;
};

const LEER: { readonly [T in TipoSimple]: (valor: xdr.ScVal) => Valores[T] | undefined } = {
  u32: leerU32,
  u64: leerU64,
  siNo: (v) => (v.type === "scvBool" ? v.b : undefined),
  texto: (v) => {
    const texto = v.type === "scvString" ? nativo(v) : undefined;
    return typeof texto === "string" ? texto : undefined;
  },
  cuenta: leerCuenta,
  cuentas: (v) => todos(v, leerCuenta),
  huella: leerHuella,
  firma: (v) => leerBytes(v, 96),
  firmaComprimida: (v) => leerHex(v, 48),
  lineas: (v) => todos(v, leerU32),
  lineasJuntas: (v) => {
    const bytes = leerBytes(v);
    if (!bytes || bytes.length % 4 !== 0) return undefined;
    const vista = new DataView(bytes.buffer);
    return Array.from({ length: bytes.length / 4 }, (_, i) => vista.getUint32(i * 4));
  },
  listaAnunciada: (v) => {
    const x = leerVariante(v);
    if (x?.nombre === "unannounced") return null;
    const hash = leerHuella(x?.datos[0]);
    const count = x?.datos[1] && leerU32(x.datos[1]);
    return x?.nombre === "announced" && hash !== undefined && count !== undefined ? { hash, count } : undefined;
  },
  vuelta: (v) => {
    const nombre = leerVariante(v)?.nombre;
    return nombre === "remaining" || nombre === "everyone" ? nombre : undefined;
  },
  cuando: (v) => {
    const x = leerVariante(v);
    const dato = x?.datos[0];
    if (!x || !dato) return undefined;
    const now = x.nombre === "now" ? leerU32(dato) : undefined;
    if (now !== undefined) return { now };
    const at = x.nombre === "at" ? leerU64(dato) : undefined;
    return at === undefined ? undefined : { at };
  },
};

/** Un valor de la red con ese tipo, o `undefined` si no se entiende. Un `Void` es `null` solo donde el contrato declara un `Option`. */
export function leer<T extends Tipo>(tipo: T, valor: xdr.ScVal): Valores[T] | undefined {
  const { simple, opcion } = sinMarca(tipo);
  return (opcion && valor.type === "scvVoid" ? null : LEER[simple](valor)) as Valores[T] | undefined;
}

/** Lo que se leyó de una estructura: cada campo puede ser desconocido. */
export type Leidos<C> = { readonly [K in keyof C]: C[K] | undefined };

export interface EstructuraLeida {
  readonly campos: { readonly [campo: string]: unknown };
  /** Lo que vino y la tabla no nombra, con su nombre de la red: lo que un contrato más nuevo sume. */
  readonly otros: { readonly [nombre: string]: unknown };
}

/** Lee un mapa de la red con una tabla. `null` si no es un mapa. Todos los campos de la tabla están, aunque sean desconocidos. */
export function leerCampos(tabla: { readonly [campo: string]: Tipo }, valor: xdr.ScVal): EstructuraLeida | null {
  if (valor.type !== "scvMap") return null;
  const campoDe = new Map(Object.keys(tabla).map((campo) => [nombreEnLaRed(campo), campo]));
  const campos = new Map<string, unknown>(Object.keys(tabla).map((campo) => [campo, undefined]));
  const otros = new Map<string, unknown>();
  for (const fila of valor.map ?? []) {
    const nombre = nativo(fila.key);
    if (typeof nombre !== "string") continue;
    const campo = campoDe.get(nombre);
    const tipo = campo === undefined ? undefined : tabla[campo];
    if (campo !== undefined && tipo !== undefined) campos.set(campo, leer(tipo, fila.val));
    else otros.set(nombre, nativo(fila.val));
  }
  return { campos: Object.fromEntries(campos), otros: Object.fromEntries(otros) };
}

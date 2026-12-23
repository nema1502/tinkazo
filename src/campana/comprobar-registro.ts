/**
 * El registro de un sorteo leído desde el celular sin la librería de Stellar, que pesa más que toda la página: con una sala de
 * cientos de personas tocando Comprobar yo, lo que baja cada una cuenta. Arma las mismas tres claves que `stellar/registro.ts`
 * y lee las mismas respuestas, con las mismas exigencias. Las dos lecturas se comparan en `comprobar-registro.test.ts`.
 */

import { decodeAddress } from "../protocol/v3/direccion";
import type { Registro } from "../protocol/verificacion";
import { RPC_LISTAS } from "../stellar/config";
import type { ContratoOficial } from "../stellar/oficiales";
import { RegistroDeforme, resultadoDe, selloDe } from "../stellar/registro";

const DATOS_DE_CONTRATO = 6;
const PERSISTENTE = 1;
/** Los tipos de valor que guarda el contrato de Tinkazo, con el número que les da la red. */
const T = { bool: 0, nada: 1, u32: 3, i32: 4, u64: 5, i64: 6, bytes: 13, texto: 14, simbolo: 15, lista: 16, mapa: 17, direccion: 18, instancia: 19, claveDeInstancia: 20 } as const;
/** Más hondo que esto no guarda nada el contrato: una respuesta así no es suya. */
const HONDO = 8;

const deBase64 = (s: string): Uint8Array => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const aBase64 = (b: readonly number[]): string => btoa(String.fromCharCode(...b));
const aHex = (b: Uint8Array): string => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
const be32 = (n: number): number[] => [n >>> 24, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
const be64 = (n: bigint): number[] => [...be32(Number(n >> 32n)), ...be32(Number(n & 0xffff_ffffn))];
const conRelleno = (b: readonly number[]): number[] => [...b, ...Array.from({ length: (4 - (b.length % 4)) % 4 }, () => 0)];

/** Una dirección de contrato como la escribe la red: su tipo y sus 32 bytes. */
const contratoEnXdr = (contractId: string): number[] => {
  const { kind, raw } = decodeAddress(contractId);
  if (kind !== "contract") throw new RegistroDeforme("contrato");
  return [...be32(1), ...raw];
};
const claveCon = (contractId: string, valor: readonly number[]): string =>
  aBase64([...be32(DATOS_DE_CONTRATO), ...contratoEnXdr(contractId), ...valor, ...be32(PERSISTENTE)]);
const claveDeInstancia = (contractId: string): string => claveCon(contractId, be32(T.claveDeInstancia));
const claveDeSorteo = (contractId: string, variante: "Raffle" | "Draw", id: string): string => {
  const nombre = [...variante].map((c) => c.charCodeAt(0));
  return claveCon(contractId, [
    ...be32(T.lista), ...be32(1), ...be32(2),
    ...be32(T.simbolo), ...be32(nombre.length), ...conRelleno(nombre),
    ...be32(T.u64), ...be64(BigInt(id)),
  ]);
};

/** Lee una respuesta de principio a fin. Lo que no entiende lo rechaza: nunca adivina. */
class Lector {
  private i = 0;
  constructor(private readonly b: Uint8Array) {}
  get donde(): number {
    return this.i;
  }
  tramo(desde: number): number[] {
    return [...this.b.subarray(desde, this.i)];
  }
  bytes(n: number): Uint8Array {
    if (this.i + n > this.b.length) throw new RegistroDeforme("cortado");
    const r = this.b.slice(this.i, this.i + n);
    this.i += n;
    return r;
  }
  u32(): number {
    const [a = 0, b = 0, c = 0, d = 0] = this.bytes(4);
    return ((a << 24) | (b << 16) | (c << 8) | d) >>> 0;
  }
  u64(): bigint {
    return (BigInt(this.u32()) << 32n) | BigInt(this.u32());
  }
  variable(): Uint8Array {
    const largo = this.u32();
    const r = this.bytes(largo);
    this.bytes((4 - (largo % 4)) % 4);
    return r;
  }
  /** Un sí o no de la red, que es un cero o un uno. */
  hay(): boolean {
    const n = this.u32();
    if (n > 1) throw new RegistroDeforme("opcional");
    return n === 1;
  }
  direccion(): string {
    const tipo = this.u32();
    if (tipo === 0 && this.u32() === 0) return direccionEscrita(6 << 3, this.bytes(32));
    if (tipo === 1) return direccionEscrita(2 << 3, this.bytes(32));
    throw new RegistroDeforme("dirección");
  }
  mapa(hondo: number): [unknown, unknown][] {
    const n = this.hay() ? this.u32() : 0;
    const r: [unknown, unknown][] = [];
    for (let k = 0; k < n; k++) r.push([this.valor(hondo), this.valor(hondo)]);
    return r;
  }
  valor(hondo = 0): unknown {
    if (hondo > HONDO) throw new RegistroDeforme("hondo");
    const tipo = this.u32();
    switch (tipo) {
      case T.bool: return this.hay();
      case T.nada: return null;
      case T.u32: return this.u32();
      case T.i32: return this.u32() | 0;
      case T.u64: return this.u64();
      case T.i64: return BigInt.asIntN(64, this.u64());
      case T.bytes: return this.variable();
      case T.texto:
      case T.simbolo: return new TextDecoder().decode(this.variable());
      case T.lista: {
        const n = this.hay() ? this.u32() : 0;
        const r: unknown[] = [];
        for (let k = 0; k < n; k++) r.push(this.valor(hondo + 1));
        return r;
      }
      case T.mapa: return Object.fromEntries(this.mapa(hondo + 1).map(([k, v]) => [String(k), v]));
      case T.direccion: return this.direccion();
      case T.claveDeInstancia: return null;
      case T.instancia: {
        const wasm = this.u32() === 0 ? aHex(this.bytes(32)) : "contractExecutableStellarAsset";
        return { wasm, guardado: this.mapa(hondo + 1) };
      }
      default: throw new RegistroDeforme(`tipo ${tipo}`);
    }
  }
  fin(): void {
    if (this.i !== this.b.length) throw new RegistroDeforme("sobra");
  }
}

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
/** Una dirección (G… o C…) desde sus 32 bytes: la versión, los bytes y la suma de control, en base32. */
function direccionEscrita(version: number, raw: Uint8Array): string {
  const cuerpo = [version, ...raw];
  let crc = 0;
  for (const byte of cuerpo) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff;
  }
  let salida = "";
  let bits = 0;
  let resto = 0;
  for (const byte of [...cuerpo, crc & 0xff, crc >> 8]) {
    resto = (resto << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      salida += BASE32[(resto >>> bits) & 31];
      resto &= (1 << bits) - 1;
    }
  }
  return salida;
}

/** El valor de una entrada, si la entrada es de verdad la que se pidió: el mismo contrato, la misma clave y la misma duración. */
function valorDe(entrada: { key: string; xdr: string }): unknown {
  const l = new Lector(deBase64(entrada.xdr));
  if (l.u32() !== DATOS_DE_CONTRATO || l.u32() !== 0) throw new RegistroDeforme("entrada");
  const desde = l.donde;
  l.direccion();
  l.valor();
  l.u32();
  const suya = aBase64([...be32(DATOS_DE_CONTRATO), ...l.tramo(desde)]);
  if (suya !== entrada.key) throw new RegistroDeforme("clave");
  const v = l.valor();
  l.fin();
  return v;
}

/** Lo más que se espera a un servicio. Con el reparto y la pausa más largos, el segundo también tiene su tiempo entero (`RESPUESTA_MS`). */
export const SERVICIO_MS = 4_000;

export interface ComoLeer {
  rpcUrl: string;
  signal?: AbortSignal | undefined;
  fetch?: typeof fetch;
  /** Lo más que se espera a este servicio. Sin esto, `SERVICIO_MS`. */
  topeMs?: number;
}

/** Un pedido, uno solo. Lanza si no se pudo leer, y nunca toma una respuesta rara por un registro vacío. */
export async function leerRegistroLigero(contrato: ContratoOficial, id: string, como: ComoLeer): Promise<Registro> {
  const claves = {
    instancia: claveDeInstancia(contrato.contractId),
    sello: claveDeSorteo(contrato.contractId, "Raffle", id),
    resultado: claveDeSorteo(contrato.contractId, "Draw", id),
  };
  const corte = new AbortController();
  const cortar = (): void => corte.abort();
  como.signal?.addEventListener("abort", cortar);
  if (como.signal?.aborted) cortar();
  const reloj = setTimeout(cortar, como.topeMs ?? SERVICIO_MS);
  let cuerpo: { result?: { entries?: unknown; latestLedger?: unknown }; error?: unknown };
  try {
    const res = await (como.fetch ?? fetch)(como.rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getLedgerEntries", params: { keys: Object.values(claves) } }),
      signal: corte.signal,
    });
    if (!res.ok) throw new Error(`rpc ${res.status}`);
    cuerpo = (await res.json()) as typeof cuerpo;
  } finally {
    clearTimeout(reloj);
    como.signal?.removeEventListener("abort", cortar);
  }
  // Sin el número de bloque no es una respuesta: no se toma como que no hay nada.
  if (cuerpo.error || typeof cuerpo.result?.latestLedger !== "number") throw new Error("rpc-sin-respuesta");
  const valores = new Map<string, unknown>();
  for (const e of Array.isArray(cuerpo.result.entries) ? (cuerpo.result.entries as { key?: unknown; xdr?: unknown }[]) : []) {
    if (typeof e?.key !== "string" || typeof e.xdr !== "string") continue;
    if (!Object.values(claves).includes(e.key) || valores.has(e.key)) throw new RegistroDeforme("clave");
    valores.set(e.key, valorDe({ key: e.key, xdr: e.xdr }));
  }
  const instancia = valores.get(claves.instancia) as { wasm: string; guardado: [unknown, unknown][] } | null | undefined;
  if (instancia && typeof instancia.wasm !== "string") throw new RegistroDeforme("instancia");
  const wasm = instancia?.wasm ?? null;
  // Lo que guarda un contrato con otro código no se lee: no tiene por qué tener esta forma, y no vale nada aunque la tenga.
  if (wasm !== contrato.wasmSha256) return { wasm, siguiente: null, sello: null, resultado: null };
  const contador = instancia?.guardado.find(([k]) => Array.isArray(k) && k[0] === "NextId")?.[1];
  const sello = valores.get(claves.sello);
  const resultado = valores.get(claves.resultado);
  return {
    wasm,
    siguiente: contador === undefined ? 1 : Number(contador),
    sello: sello === undefined ? null : selloDe(sello),
    resultado: resultado === undefined ? null : resultadoDe(resultado),
  };
}

/** Cuánto se reparten las lecturas de una sala: 20 ms por persona de la lista, hasta 5 segundos. */
export const repartoMs = (personas: number): number => Math.min(5_000, Math.max(0, personas) * 20);
/** La segunda vuelta espera entre 1 y 2 segundos. */
export const PAUSA_MS = [1_000, 2_000] as const;

/** Lo que ya se leyó con su resultado grabado no cambia nunca: no se vuelve a pedir en esta página. */
const leidos = new Map<string, Registro>();
/** El último servicio que falló y con qué sorteo: si la persona prueba de nuevo ese, se empieza por el otro. */
let fallo = "";
export const olvidarLoLeido = (): void => {
  leidos.clear();
  fallo = "";
};

/**
 * Lee el registro cuidando a la sala. Trescientas personas tocan juntas, por el mismo internet con el que la compu de la sala
 * lleva el sorteo: cada celular sale en un momento al azar, empieza por el servicio que esa compu no usa de entrada y vuelve a
 * probar una sola vez, con el otro. Después de eso decide la persona. También le pregunta al otro si el primero muestra el sello
 * sin el resultado: el botón sale con el resultado a la vista, así que lo más probable es que ese servicio vaya atrasado.
 */
export async function leerRepartido(
  contrato: ContratoOficial,
  id: string,
  op: { personas: number; signal?: AbortSignal | undefined; azar?: () => number; fetch?: typeof fetch },
): Promise<Registro> {
  const clave = `${contrato.red}:${contrato.contractId}:${id}`;
  const guardado = leidos.get(clave);
  if (guardado) return guardado;
  const azar = op.azar ?? Math.random;
  const otros = RPC_LISTAS[contrato.red].filter((u) => u !== contrato.rpcUrl);
  const rpcs = [otros[0] ?? contrato.rpcUrl, contrato.rpcUrl];
  if (`${clave} ${rpcs[0]}` === fallo) rpcs.reverse();
  await dormir(azar() * repartoMs(op.personas), op.signal);
  let falla: unknown;
  /** Lo que contestó el primero, si traía el sello y le faltaba el resultado. */
  let aMedias: Registro | null = null;
  for (const [vuelta, rpcUrl] of rpcs.entries()) {
    if (vuelta) await dormir(PAUSA_MS[0] + azar() * (PAUSA_MS[1] - PAUSA_MS[0]), op.signal);
    try {
      const r = await leerRegistroLigero(contrato, id, { rpcUrl, signal: op.signal, ...(op.fetch ? { fetch: op.fetch } : {}) });
      if (r.sello && r.resultado) leidos.set(clave, r);
      if ((r.sello && r.resultado) || (r.wasm !== null && r.wasm !== contrato.wasmSha256)) return r;
      // Un servicio atrasado o que borró lo viejo no lo muestra: se le pregunta al otro antes de decir que no está.
      if (vuelta) return r.sello ? r : (aMedias ?? r);
      if (r.sello) aMedias = r;
    } catch (e) {
      if (op.signal?.aborted) throw e;
      falla = e;
      fallo = `${clave} ${rpcUrl}`;
    }
  }
  if (aMedias) return aMedias;
  throw falla instanceof Error ? falla : new Error("rpc-sin-respuesta");
}

function dormir(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((listo, no) => {
    const cortar = (): void => {
      clearTimeout(reloj);
      no(new DOMException("cortado", "AbortError"));
    };
    const reloj = setTimeout(() => {
      signal?.removeEventListener("abort", cortar);
      listo();
    }, ms);
    if (signal?.aborted) cortar();
    else signal?.addEventListener("abort", cortar, { once: true });
  });
}

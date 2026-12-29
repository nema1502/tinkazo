/**
 * Comprobante: todo lo necesario para rehacer un sorteo, en un enlace.
 *
 * Va en el fragmento de la URL (después del `#`) por una razón concreta: el
 * fragmento no viaja al servidor. Los nombres de los participantes nunca salen
 * del navegador de quien abre el enlace, ni siquiera a los registros de Vercel.
 *
 * Se comprime con deflate porque una lista de 200 nombres en JSON crudo hace
 * una URL que WhatsApp corta. Si el navegador no trae `CompressionStream`, se
 * guarda sin comprimir y el enlace sigue funcionando, solo más largo.
 */

import "../version-nueva";
import type { OpenedLine } from "./codigos";
import { MuyGrande, NavegadorViejo, descomprimir } from "./descomprimir";
import type { TandasDeLaNoche } from "./noche";
import { MAX_WINNERS } from "./select";

/** Versión del formato. Sube si cambia la forma, no si cambia el contenido. */
export const PROOF_VERSION = 2;

export interface Proof {
  v: number;
  /** Lista canónica, en orden. Es lo que se vuelve a hashear al verificar. */
  names: string[];
  /** Ronda objetivo de quicknet. */
  round: number;
  /** Premio, si el organizador lo escribió. */
  prize?: string;
  /** Momento del sello (Unix, segundos). */
  sealedAt?: number;
  /** Red de Stellar, si el sorteo quedó anclado. */
  net?: string;
  /** Dirección del contrato. */
  contract?: string;
  /** Id del sorteo en el contrato, como texto porque es un u64. */
  id?: string;
  /**
   * Firma de la ronda, comprimida en hex. Va siempre, esté anclado o no: así
   * la matemática se puede rehacer aunque el RPC no conteste o la entrada se
   * archive. El veredicto verde sigue exigiendo que la cadena atestigüe la lista.
   */
  signature?: string;
  /**
   * Hash de la transacción del sello (`seal`): 64 caracteres hexadecimales en
   * minúsculas. El estado del contrato vence y mantenerlo cuesta renta; la
   * transacción no necesita renta y sigue en el historial de Stellar mientras la
   * fuente que lo guarda la conserve (no para siempre: protocolo §7.1). Con este
   * hash la verificación puede seguir dando verde cuando el estado ya no está
   * (`stellar/historial.ts`); si el historial no se puede leer, el resultado es
   * "no confirmado". Opcional: un comprobante sin él se verifica como siempre.
   */
  stx?: string;
  /**
   * Hash de la transacción del sorteo (`draw`), con la misma forma. Viaja en el
   * comprobante para quien quiera mirarla en un explorador; hoy no cambia el
   * veredicto, porque el ganador se rehace con la firma de la ronda.
   */
  dtx?: string;
  /**
   * Se siguió sin sello: la cuenta podía sellar y la red no lo dejó (protocolo §8).
   * Es la marca que lleva el comprobante para que todo lo que sale de la app (el
   * mensaje, la foto, el enlace del evento, la página de verificación) lo diga y
   * nada lo llame verificable. Opcional y solo `true`: falta en los demás, un
   * comprobante sin ella se lee como siempre y una página anterior la ignora.
   * Solo cuenta si el comprobante no dice estar anclado (`esSinSello`): un sello
   * que entró a tiempo la apaga, y el ancla manda.
   */
  sinSello?: boolean;
  /**
   * Cuántas personas ganaron un sorteo sin anclar (protocolo §8). Con sello ese dato lo guarda el contrato y manda él;
   * sin sello no hay contrato, y sin este campo la verificación no sabe cuántos lugares rehacer. Opcional: un entero de
   * 1 a la cantidad de participantes (tope `MAX_WINNERS`). No cambia la huella, la ronda ni quién sale en cada lugar.
   */
  numWinners?: number;
  /**
   * Las tandas hermanas: los sellos del mismo evento, con el de este comprobante, en el orden en que se sellaron
   * (`noche.ts`, protocolo §7.4). Va fuera de lo que se comprueba: no cambia la huella, la ronda ni quién gana. La
   * página no le cree: busca en la red los sellos de esa cuenta esa noche y cuenta solo los que son suyos. Opcional:
   * un comprobante sin ella se lee como siempre, y una página anterior la ignora.
   */
  noche?: TandasDeLaNoche;
  /**
   * En una lista con códigos (docs/lista-con-codigos.md), los renglones que salieron, cada uno con su nombre y su sal para
   * rehacer el código. No cambia la huella, la ronda ni quién gana. Opcional: una página que no lo conoce lo ignora, y muestra
   * los códigos. Llega de un enlace, así que se lee con `openedInReceipt` (`codigos.ts`), que lo comprueba.
   */
  opened?: OpenedLine[];
}

/**
 * ¿Es un sorteo hecho sin sello? Lleva la marca y no trae red, contrato ni número
 * (el mismo "libre" que `anclaDe`, en `verificacion.ts`). La marca no prueba nada
 * por sí sola: quien arma un enlace puede quitarla, pero entonces queda un sorteo
 * libre, que la página ya muestra sin anclar y nunca como verificable.
 */
export function esSinSello(p: { sinSello?: unknown; net?: unknown; contract?: unknown; id?: unknown }): boolean {
  return p.sinSello === true && p.net === undefined && p.contract === undefined && p.id === undefined;
}

/** El mismo objeto con la marca `sinSello` solo si es `true`; cualquier otra cosa se descarta al leer. */
export function conMarcaValida<T extends { sinSello?: unknown }>(x: T): T {
  const { sinSello, ...resto } = x;
  return (sinSello === true ? { ...resto, sinSello: true } : resto) as unknown as T;
}

/**
 * Un hash de transacción bien formado (64 hexadecimales), en minúsculas, o
 * `null`. Nunca lanza: el comprobante llega de un enlace y trae lo que quiso quien lo armó.
 */
export function hashDeTx(valor: unknown): string | null {
  return typeof valor === "string" && /^[0-9a-fA-F]{64}$/.test(valor) ? valor.toLowerCase() : null;
}

/**
 * El mismo objeto con `stx` y `dtx` bien formados, o sin ellos. Lo que no son 64
 * hexadecimales se descarta en vez de viajar: una transacción que no existe no
 * puede dar un testigo, y un texto cualquiera no tiene por qué llegar a la
 * pantalla ni a un pedido a la red.
 */
export function conHashesValidos<T extends { stx?: unknown; dtx?: unknown }>(x: T): T {
  const { stx, dtx, ...resto } = x;
  const s = hashDeTx(stx);
  const d = hashDeTx(dtx);
  return { ...resto, ...(s ? { stx: s } : {}), ...(d ? { dtx: d } : {}) } as unknown as T;
}

/** El mismo objeto con `numWinners` solo si es un entero de 1 a la cantidad de participantes; si no, se descarta. */
function conGanadoresValidos<T extends object>(x: T): T {
  const { numWinners: k, ...resto } = x as { numWinners?: unknown; names?: unknown };
  const tope = Array.isArray(resto.names) ? Math.min(resto.names.length, MAX_WINNERS) : 0;
  return (typeof k === "number" && Number.isInteger(k) && k >= 1 && k <= tope ? { ...resto, numWinners: k } : resto) as unknown as T;
}

/**
 * Lo que un comprobante deja pasar al armarse o leerse: los hashes de transacción
 * bien formados (`conHashesValidos`), la marca `sinSello` solo si es `true`
 * (`conMarcaValida`) y `numWinners` solo si entra en la lista. Todo lo demás va tal cual. Las tandas hermanas (`noche`) no
 * se tocan acá: al leer un enlace pasan por `conNocheSegun`.
 */
export function conCamposValidos<T extends { stx?: unknown; dtx?: unknown; sinSello?: unknown }>(x: T): T {
  return conGanadoresValidos(conMarcaValida(conHashesValidos(x)));
}

/**
 * Las tandas hermanas de un comprobante que llegó en un enlace (`noche`, protocolo §7.4). Con la noche a la vista
 * (`laNoche`, la bandera de la página) se limpian con el código de `./noche`, que baja solo en ese caso. Sin ella el campo
 * se ignora: se saca al leer, sin bajar ese código y sin dejarlo viajar a otro enlace. Si el código no baja (la red se
 * corta a medias, un archivo viejo), el enlace sigue siendo válido y se lee igual que sin la bandera.
 */
export async function conNocheSegun<T extends { noche?: unknown }>(x: T, laNoche: boolean): Promise<T> {
  if (laNoche) {
    const modulo = await import("./noche").catch(() => null);
    if (modulo) return modulo.conNocheValida(x);
  }
  const { noche: _ignorada, ...resto } = x;
  return resto as unknown as T;
}

const enc = new TextEncoder();
const dec = new TextDecoder();

const toBase64Url = (bytes: Uint8Array): string => {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const fromBase64Url = (s: string): Uint8Array<ArrayBuffer> => {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

async function through(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) chunks.push(value);
  }
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

const hasCompression = (): boolean => typeof CompressionStream === "function";

/** Serializa un comprobante al texto que va después del `#`. */
export async function encodeProof(proof: Proof): Promise<string> {
  return encodeFragment(conCamposValidos(proof));
}

/** Cualquier valor al texto que va después del `#`: comprimido si conviene. */
export async function encodeFragment(value: unknown): Promise<string> {
  const json = enc.encode(JSON.stringify(value));
  if (!hasCompression()) return "r" + toBase64Url(json);
  let compresor: CompressionStream;
  try {
    compresor = new CompressionStream("deflate-raw");
  } catch {
    // Algunos navegadores tienen CompressionStream pero no aceptan este formato.
    return "r" + toBase64Url(json);
  }
  const packed = await through(new Blob([json as BlobPart]).stream().pipeThrough(compresor));
  // Si comprimir no ayuda (listas muy cortas), se guarda crudo.
  return packed.length < json.length ? "z" + toBase64Url(packed) : "r" + toBase64Url(json);
}

/**
 * Lo que puede ocupar, ya descomprimido, lo que viene después del `#`: el mismo tope que los recibos de la v3 (`TOPES.enlace`). Una lista
 * de 100.000 nombres con apellido ocupa entre 2 y 5 MB. Sin tope, un enlace de pocas letras armado a propósito se abre a cientos de
 * megas y cuelga la pestaña de quien lo abre (#840).
 */
export const TOPE_DEL_FRAGMENTO = 8_000_000;

/** Lo contrario de `encodeFragment`. Lanza si el texto no tiene el formato, o si al abrirse pasa `TOPE_DEL_FRAGMENTO`. */
export async function decodeFragment(fragment: string): Promise<unknown> {
  const raw = fragment.replace(/^#/, "");
  if (raw.length < 2) throw new Error("proof-empty");
  const kind = raw[0];
  const body = fromBase64Url(raw.slice(1));
  let json: Uint8Array;
  if (kind === "z") {
    if (!hasCompression()) throw new Error("proof-no-decompression");
    try {
      json = await descomprimir(body, TOPE_DEL_FRAGMENTO);
    } catch (e) {
      if (e instanceof MuyGrande) throw new Error("proof-too-big");
      if (e instanceof NavegadorViejo) throw new Error("proof-no-decompression");
      throw e;
    }
  } else if (kind === "r") {
    json = body;
  } else {
    throw new Error("proof-unknown-format");
  }
  return JSON.parse(dec.decode(json)) as unknown;
}

/**
 * La lista para revisar antes de sellar.
 *
 * Es la defensa contra inflar la lista: se le muestra a la sala antes del
 * sello, con un QR para que cada uno se busque en su celular. Viaja en el
 * fragmento del enlace, igual que el comprobante, así que no pasa por ningún
 * servidor. No prueba nada por sí sola: lo que la ata al sorteo es que la
 * huella que se sella empiece igual que la que se mostró.
 */
export interface ListPreview {
  v: 1;
  kind: "lista";
  names: string[];
  /** Cuándo se armó la vista, en segundos. */
  at: number;
  prize?: string;
}

/** El enlace a la lista para revisar antes de sellar. */
export async function previewUrl(names: string[], prize = "", base = location.origin): Promise<string> {
  const p: ListPreview = { v: 1, kind: "lista", names, at: Math.floor(Date.now() / 1000), ...(prize ? { prize } : {}) };
  return `${base}/lista.html#${await encodeFragment(p)}`;
}

/** Lee una lista para revisar. Lanza si el enlace no trae una. */
export async function decodePreview(fragment: string): Promise<ListPreview> {
  const v = (await decodeFragment(fragment)) as Partial<ListPreview> | null;
  if (!v || v.kind !== "lista" || !Array.isArray(v.names) || v.names.some((n) => typeof n !== "string")) {
    throw new Error("preview-malformed");
  }
  return v as ListPreview;
}

/**
 * El enlace personal de un Amigo secreto (issue #99).
 *
 * Cada persona recibe uno que dice solo a quién le regala, el nombre del sorteo y el número del sello. Viaja en el
 * fragmento de la URL, igual que el comprobante y la lista: no pasa por ningún servidor, y sobre todo no lleva la
 * lista entera — el orden completo del reparto nunca sale del navegador de quien organiza.
 */
export interface AmigoLink {
  v: 1;
  kind: "amigo";
  /** La ronda de quicknet que decidió el orden: es el número del sello que dice la página. */
  round: number;
  /** Quien abre el enlace. */
  from: string;
  /** A quién le regala. */
  to: string;
  /** El nombre del sorteo, si el organizador lo escribió. */
  prize?: string;
  /** Cuándo se armó el enlace, en segundos. */
  at?: number;
}

/** El enlace personal de una persona: `{base}/confirmar.html#…`, con su parte en el fragmento. */
export async function amigoUrl(l: Omit<AmigoLink, "v" | "kind">, base = location.origin): Promise<string> {
  const p: AmigoLink = { v: 1, kind: "amigo", at: Math.floor(Date.now() / 1000), ...l };
  return `${base}/confirmar.html#${await encodeFragment(p)}`;
}

/** Lee un enlace personal. Lanza si el enlace no trae uno, o si le falta a quién le regala. */
export async function decodeAmigo(fragment: string): Promise<AmigoLink> {
  const v = (await decodeFragment(fragment)) as Partial<AmigoLink> | null;
  if (
    !v ||
    v.kind !== "amigo" ||
    typeof v.round !== "number" ||
    typeof v.from !== "string" ||
    typeof v.to !== "string" ||
    !v.from ||
    !v.to
  ) {
    throw new Error("amigo-malformed");
  }
  return v as AmigoLink;
}

/**
 * Lee un comprobante. Lanza si el texto no es un comprobante válido. Un
 * comprobante anterior a `stx`, `dtx` y `sinSello` se lee igual; si traen algo
 * que no es un hash de transacción, o una marca que no es `true`, se descarta.
 * `laNoche`: la noche a la vista está prendida (`conNocheSegun`).
 */
export async function decodeProof(fragment: string, laNoche = false): Promise<Proof> {
  const parsed = (await decodeFragment(fragment)) as Proof;
  if (!Array.isArray(parsed.names) || typeof parsed.round !== "number") {
    throw new Error("proof-malformed");
  }
  return conNocheSegun(conCamposValidos(parsed), laNoche);
}

/** Enlace completo a la página de verificación. */
export async function proofUrl(proof: Proof, base = location.origin): Promise<string> {
  return `${base}/verificar.html#${await encodeProof(proof)}`;
}

/** El mismo comprobante como archivo, para quien prefiera guardarlo. */
export function proofFile(proof: Proof): Blob {
  return new Blob([JSON.stringify(conCamposValidos(proof), null, 2)], { type: "application/json" });
}

/**
 * Dice estar anclado en Stellar: trae red, contrato y número. No prueba nada:
 * cualquiera escribe eso en un enlace. Si el ancla es de Tinkazo y qué dice el
 * registro lo deciden `anclaDe` y `revisarComprobante` (`verificacion.ts`).
 */
export const isAnchored = (p: Proof): boolean => !!(p.net && p.contract && p.id);

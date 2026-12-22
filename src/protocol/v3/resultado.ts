import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, concatBytes, hexToBytes } from "@noble/hashes/utils.js";
import type { Published } from "./avisos";
import { assertHash } from "./constantes";
import { addressScValXdr, decodeAddress } from "./direccion";
import type { EventV3 } from "./evento";

/**
 * Los bytes del resultado de una llamada, rehechos (docs/protocolo-v3.md §13.1 y §13.2, paso 2).
 *
 * La red guarda para siempre un solo hash de lo que contestó el contrato: el SHA-256 del valor devuelto y de sus avisos, en el
 * XDR `InvokeHostFunctionSuccessPreImage`. En una llamada directa todo eso sale de los argumentos, la hora del bloque, el
 * número de sala y las firmas, así que se arma de nuevo y se compara. Con eso se prueba el número de sala, y un sello de otra
 * apertura no da: su aviso lleva otro `opened_at`.
 *
 * Arma el XDR a mano, sin la librería de Stellar: lo que hace falta es poco y así no depende de nadie.
 */

type Bytes = Uint8Array;
const utf8 = (s: string): Bytes => new TextEncoder().encode(s);

function be32(n: number): Bytes {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n);
  return b;
}
function be64(n: bigint): Bytes {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigUint64(0, n);
  return b;
}
/** Con su largo adelante y ceros hasta un múltiplo de 4. */
const padded = (b: Bytes): Bytes => concatBytes(be32(b.length), b, new Uint8Array((4 - (b.length % 4)) % 4));

const VOID = be32(1);
const bool = (x: boolean): Bytes => concatBytes(be32(0), be32(x ? 1 : 0));
const u32 = (n: number): Bytes => concatBytes(be32(3), be32(n));
const u64 = (n: bigint): Bytes => concatBytes(be32(5), be64(n));
const bytes = (b: Bytes): Bytes => concatBytes(be32(13), padded(b));
const hex = (h: string): Bytes => bytes(hexToBytes(h));
const text = (b: Bytes): Bytes => concatBytes(be32(14), padded(b));
const symbol = (s: string): Bytes => concatBytes(be32(15), padded(utf8(s)));
const vec = (items: readonly Bytes[]): Bytes => concatBytes(be32(16), be32(1), be32(items.length), ...items);
const lines = (xs: readonly number[]): Bytes => vec(xs.map(u32));
/** Una estructura: un mapa con los campos ordenados por nombre. */
function map(fields: { readonly [name: string]: Bytes }): Bytes {
  const names = Object.keys(fields).sort();
  return concatBytes(be32(17), be32(1), be32(names.length), ...names.flatMap((n) => [symbol(n), fields[n] as Bytes]));
}

/** Los temas de un aviso, después de su nombre, y su dato (§9.5). */
function noticeParts(p: Published): { readonly topics: Bytes[]; readonly data: Bytes } {
  switch (p.name) {
    case "opened": {
      const { topics: t, data: d } = p;
      return {
        topics: [hex(t.id), addressScValXdr(t.organizer), u64(t.room)],
        data: map({
          opened_at: u64(d.opened_at),
          devices: vec(d.devices.map(addressScValXdr)),
          flags: u32(d.flags),
          max_batches: u32(d.max_batches),
          not_before: u64(d.not_before),
          ends_at: u64(d.ends_at),
          tail_days: u32(d.tail_days),
          list_lock: vec(d.list_lock ? [symbol("Announced"), hex(d.list_lock.hash), u32(d.list_lock.count)] : [symbol("Unannounced")]),
          terms: hex(d.terms),
          meta: text(p.metaRaw ?? utf8(d.meta)),
          valid_until: u64(d.valid_until),
        }),
      };
    }
    case "sealed": {
      const { topics: t, data: d } = p;
      return {
        topics: [hex(t.id), u32(t.batch), hex(t.commitment)],
        data: map({
          opened_at: u64(d.opened_at),
          by: addressScValXdr(d.by),
          when: vec("now" in d.when ? [symbol("Now"), u32(d.when.now)] : [symbol("At"), u64(d.when.at)]),
          round: u64(d.round),
          count: u32(d.count),
          add_count: u32(d.add_count),
          add_hash: hex(d.add_hash),
          retire: lines(d.retire),
          absent: lines(d.absent),
          prizes: u32(d.prizes),
          alternates: u32(d.alternates),
          everyone: bool(d.everyone),
          program: hex(d.program),
          meta: text(p.metaRaw ?? utf8(d.meta)),
          valid_until: u64(d.valid_until),
        }),
      };
    }
    case "drawn": {
      const { topics: t, data: d } = p;
      return { topics: [hex(t.id), u32(t.batch)], data: map({ round: u64(d.round), signature: hex(d.signature), randomness: hex(d.randomness), selected: lines(d.selected) }) };
    }
    case "closed": {
      const { topics: t, data: d } = p;
      return { topics: [hex(t.id)], data: map({ opened_at: u64(d.opened_at), by: addressScValXdr(d.by), batches: u32(d.batches), absent: lines(d.absent) }) };
    }
  }
}

/** Un aviso como `ContractEvent`: sin extensión, del contrato `contract`, de tipo contrato y con el cuerpo de la versión 0. */
function noticeXdr(contract: Bytes, p: Published): Bytes {
  const { topics, data } = noticeParts(p);
  return concatBytes(be32(0), be32(1), contract, be32(1), be32(0), be32(topics.length + 1), symbol(p.name), ...topics, data);
}

/** Lo que devolvió la llamada, que también sale de sus avisos: el recibo de la apertura, la ronda, los elegidos o nada. */
function returned(notices: readonly Published[]): Bytes {
  const first = notices[0];
  const last = notices[notices.length - 1];
  if (!first || !last) throw new RangeError("una llamada que pasa publica al menos un aviso");
  if (first.name === "opened") {
    return map({
      id: hex(first.topics.id),
      opened_at: u64(first.data.opened_at),
      room: u64(first.topics.room),
      round: last.name === "sealed" ? u64(last.data.round) : VOID,
    });
  }
  if (last.name === "sealed") return u64(last.data.round);
  if (last.name === "drawn") return lines(last.data.selected);
  return VOID;
}

/** `InvokeHostFunctionSuccessPreImage` de una llamada directa al contrato `contract` (C…) que publicó `notices`, en orden. */
export function successPreimage(contract: string, notices: readonly Published[]): Uint8Array {
  const { kind, raw } = decodeAddress(contract);
  if (kind !== "contract") throw new RangeError("la dirección de un contrato empieza con C");
  return concatBytes(returned(notices), be32(notices.length), ...notices.map((p) => noticeXdr(raw, p)));
}

/** Una llamada del recibo, o la que grabó una tanda. */
export type CallOf = { readonly call: "open" } | { readonly call: "seal" | "draw"; readonly batch: number } | { readonly call: "close" };

/**
 * Lo que pudo publicar esa llamada en un evento ya rehecho. Puede ser más de una cosa: un sello que trajo la firma de la tanda
 * anterior publica su `drawn` solo si nadie la había grabado antes, y eso no está en los argumentos. Cuál fue lo dice el hash.
 */
export function possibleNotices(event: EventV3, c: CallOf): (readonly Published[])[] {
  const find = (name: Published["name"], batch?: number): Published[] => event.published.filter((p) => p.name === name && p.topics.batch === batch);
  if (c.call === "open") {
    const opened = find("opened");
    return opened.length ? [[...opened, ...find("sealed", 1)], opened] : [];
  }
  if (c.call === "close") return [find("closed")].filter((n) => n.length > 0);
  if (c.call === "draw") return [find("drawn", c.batch)].filter((n) => n.length > 0);
  const sealed = find("sealed", c.batch);
  const drawn = find("drawn", c.batch - 1);
  return sealed.length === 0 ? [] : drawn.length ? [sealed, [...drawn, ...sealed]] : [sealed];
}

/**
 * Qué se pudo decir del resultado de una llamada:
 * - `rebuilt`: es directa, y los bytes rehechos dan el hash que guardó la red.
 * - `given`: entró por dentro de otro contrato, y los bytes del recibo dan ese hash. Los argumentos salen de esos avisos.
 * - `missing`: falta el hash de la red, o faltan los bytes de una llamada por dentro de otro contrato. Nunca es verde a secas.
 * - `mismatch`: no da, o el evento rehecho no tiene esa llamada. En rojo, traiga o no el hash.
 */
export type ResultCheck = "rebuilt" | "given" | "missing" | "mismatch";

export interface ResultToCheck {
  /** El contrato oficial, C… */
  readonly contract: string;
  readonly event: EventV3;
  readonly call: CallOf;
  /** La operación llama al contrato oficial, y no a otro que lo llama. */
  readonly direct: boolean;
  /** El hash del resultado que guardó la red, en hexadecimal, o null si no se tiene. */
  readonly hash: string | null;
  /** Los bytes que trae el recibo, o null. */
  readonly bytes: Uint8Array | null;
}

export function checkResult(r: ResultToCheck): ResultCheck {
  if (r.hash !== null) assertHash(r.hash, "el hash del resultado");
  // Una llamada que el evento no tiene no se arregla con más datos: el recibo cuenta algo que no pasó en él.
  const possible = possibleNotices(r.event, r.call);
  if (possible.length === 0) return "mismatch";
  const given = r.bytes === null ? null : bytesToHex(sha256(r.bytes));
  if (given !== null && r.hash !== null && given !== r.hash) return "mismatch";
  if (!r.direct) return given === null || r.hash === null ? "missing" : "given";
  const rebuilt = possible.map((n) => bytesToHex(sha256(successPreimage(r.contract, n))));
  // Sin el hash de la red, unos bytes que no son los que publica esa llamada igual son falsos.
  const wanted = r.hash ?? given;
  if (wanted !== null && !rebuilt.includes(wanted)) return "mismatch";
  return r.hash === null ? "missing" : "rebuilt";
}

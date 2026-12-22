import { TransactionBuilder } from "@stellar/stellar-sdk";
import { bytesToHex } from "@noble/hashes/utils.js";
import { leerAvisos, type AvisoV3 } from "../stellar/v3/avisos";
import { pedirRpc, type RedV3 } from "../stellar/v3/contrato";
import { mirarEvento, type Mirada } from "../stellar/v3/lecturas";
import type { PedidoEnCurso, Transaccion } from "./estado";
import { DIAS_DE_VIDA } from "./plan";

/**
 * Cómo terminó un pedido que se mandó. Se decide con lo que dice la red, nunca con el reloj del aparato ni con el texto de un
 * error (docs/protocolo-v3.md §9.7):
 *
 * - **Entró** si la red tiene su transacción, o si el evento ya lo tiene y su aviso dice lo mismo que el pedido, campo por campo.
 *   Que la tanda esté no alcanza: la pudo sellar otro aparato con otras ausencias.
 * - **No entró** si el evento no lo tiene y ya no puede entrar: su transacción falló, la cuenta ya usó ese número de secuencia
 *   (leído en el mismo bloque que el evento) o cerró un bloque con una hora mayor que la hora límite y el evento, leído en ese
 *   bloque o después, sigue igual.
 * - Si no, **no se sabe**, y nadie manda otro.
 */

/** Un pedido firmado, con lo que se lee de adentro. */
export interface PedidoFirmado {
  readonly sobre: string;
  readonly hash: string;
  /** La cuenta que lo firma y lo paga. */
  readonly cuenta: string;
  readonly secuencia: bigint;
  /** Hasta qué hora de la red puede entrar, en segundos. */
  readonly venceEn: number;
}

export function leerSobre(sobre: string, passphrase: string): PedidoFirmado {
  const tx = TransactionBuilder.fromXDR(sobre, passphrase);
  if ("innerTransaction" in tx) throw new Error("v3-firma: el pedido volvió envuelto en otro");
  const venceEn = Number(tx.timeBounds?.maxTime ?? 0);
  if (!(venceEn > 0)) throw new Error("v3-firma: el pedido no tiene hora límite");
  return { sobre, hash: bytesToHex(tx.hash()), cuenta: tx.source, secuencia: BigInt(tx.sequence), venceEn };
}

export interface Reloj {
  /** Milisegundos que solo avanzan, para medir cuánto se espera. No es una hora: la de la red sale de sus bloques. */
  readonly ahora: () => number;
  readonly dormir: (ms: number) => Promise<void>;
}
/** No usa la hora del aparato: si se corrige sola a mitad de un envío, no se reenviaría más y ningún tope llegaría. */
export const relojDelAparato: Reloj = { ahora: () => performance.now(), dormir: (ms) => new Promise((listo) => setTimeout(listo, ms)) };

/** El último bloque que conoce un nodo, y su hora de cierre en segundos. */
export interface Bloque {
  readonly bloque: number;
  readonly cierre: number;
}

/** Lo que contesta la red por una transacción. `tx` viene si entró a un bloque, haya salido bien o no. */
export interface EstadoDeTx extends Bloque {
  readonly estado: "SUCCESS" | "FAILED" | "NOT_FOUND";
  readonly tx: (Transaccion & { readonly bloque: number }) | null;
}

/** Cuánto puede estar un nodo sin mostrar un bloque nuevo antes de pasar al otro. */
const TRABADO_MS = 25_000;

const entero = (x: unknown): number => {
  const n = typeof x === "string" && x !== "" ? Number(x) : x;
  if (typeof n !== "number" || !Number.isSafeInteger(n) || n <= 0) throw new Error("rpc-sin-respuesta: falta un número");
  return n;
};

/** Lo que se le pregunta a la red mientras hay un pedido. Si el nodo deja de avanzar, se pasa al otro. */
export class Vista {
  private mayor = 0;
  private desde: number;

  constructor(
    readonly red: RedV3,
    readonly reloj: Reloj,
  ) {
    this.desde = reloj.ahora();
  }

  private anotar(bloque: number): void {
    const ahora = this.reloj.ahora();
    if (bloque > this.mayor) {
      this.mayor = bloque;
      this.desde = ahora;
    } else if (ahora - this.desde >= TRABADO_MS) {
      this.red.rpc.cambiar("atrasado");
      this.desde = ahora;
    }
  }

  /** El bloque más nuevo que mostró algún nodo. */
  get conocido(): number {
    return this.mayor;
  }

  /** Este nodo todavía no llegó a un bloque que ya se conoce: la próxima pregunta va al otro. */
  atrasado(): void {
    this.red.rpc.cambiar("atrasado");
  }

  async ultimoBloque(): Promise<Bloque> {
    const r = await pedirRpc(this.red, "getLatestLedger");
    const b = { bloque: entero(r.sequence), cierre: entero(r.closeTime) };
    this.anotar(b.bloque);
    return b;
  }

  async transaccion(hash: string): Promise<EstadoDeTx> {
    const r = await pedirRpc(this.red, "getTransaction", { hash });
    const b = { bloque: entero(r.latestLedger), cierre: entero(r.latestLedgerCloseTime) };
    this.anotar(b.bloque);
    if (r.status !== "SUCCESS" && r.status !== "FAILED") return { ...b, estado: "NOT_FOUND", tx: null };
    const sobre = typeof r.envelopeXdr === "string" ? { sobre: r.envelopeXdr } : {};
    return { ...b, estado: r.status, tx: { hash, ...sobre, bloque: entero(r.ledger), hora: entero(r.createdAt) } };
  }

  async mirar(id: string, tanda: number, cuenta: string): Promise<Mirada> {
    const m = await mirarEvento(this.red, id, tanda > 0 ? [tanda] : [], cuenta);
    this.anotar(m.bloque);
    return m;
  }
}

/** ¿El evento ya tiene lo que pide? Lo que la red no dice no se supone. */
export function yaEsta(pedido: Pick<PedidoEnCurso, "tipo" | "tanda">, m: Mirada): boolean {
  if (m.evento === null) return false;
  const t = m.tandas.find((x) => x.batch === pedido.tanda);
  // Una tanda que ese bloque no tiene no está grabada.
  if (pedido.tipo === "grabar" && t === undefined) return false;
  const dice = pedido.tipo === "cerrar" ? m.evento.closed : pedido.tipo === "grabar" ? t?.selected : m.evento.batches;
  if (dice === undefined) throw new Error("v3-ilegible: el evento no dice cómo está");
  return typeof dice === "number" ? dice >= pedido.tanda : dice !== null && dice !== false;
}

const iguales = (a: readonly number[] | undefined, b: readonly number[]): boolean => a !== undefined && a.length === b.length && a.every((x, i) => x === b[i]);

/** ¿Ese aviso es de este pedido? Mira todo lo que el sello lleva, y también quién lo hizo y hasta cuándo valía. */
export function esDeEstePedido(aviso: AvisoV3, pedido: PedidoEnCurso, cuenta: string): boolean {
  // Para el cierre importa qué quedó anotado, no quién lo mandó: después no hay nada más que hacer.
  if (aviso.name === "closed") return pedido.tipo === "cerrar" && iguales(aviso.absent, pedido.ausencias ?? []);
  const { plan } = pedido;
  if (aviso.name !== "sealed" || plan === undefined) return false;
  const { sello } = plan;
  return (
    aviso.batch === plan.tanda &&
    aviso.by === cuenta &&
    aviso.valid_until === BigInt(pedido.horaLimite) &&
    aviso.commitment === plan.huella &&
    aviso.count === plan.cantidad &&
    aviso.add_count === sello.addCount &&
    aviso.add_hash === sello.addHash &&
    iguales(aviso.retire, sello.retire) &&
    iguales(aviso.absent, sello.absent) &&
    aviso.prizes === sello.prizes &&
    aviso.alternates === sello.alternates &&
    aviso.everyone === plan.conTodos &&
    aviso.program === sello.program &&
    aviso.meta === sello.meta &&
    aviso.when !== undefined &&
    "now" in aviso.when &&
    aviso.when.now === sello.when.now
  );
}

export type Resolucion =
  /** Entró. Sin `tx` es una tanda que grabó otra cuenta: el resultado es el mismo y no hace falta saber quién. */
  | { readonly estado: "entro"; readonly tx: Transaccion | null; readonly mirada: Mirada }
  /** No entró ni puede entrar. `codigo` es lo que contestó la red si no lo tomó. */
  | { readonly estado: "no-entro"; readonly por: "fallo" | "secuencia" | "vencida" | "rechazada"; readonly codigo?: string; readonly hora: Bloque }
  /** Lo que había que hacer ya está hecho, y no es lo de este pedido. */
  | { readonly estado: "lo-hizo-otro"; readonly mirada: Mirada }
  /** Ya está hecho, y el aviso que dice de quién es salió de lo que la red guarda, unos 7 días: no se va a saber preguntando más. */
  | { readonly estado: "sin-aviso"; readonly mirada: Mirada }
  | { readonly estado: "no-se-sabe"; readonly error: unknown };

/** El evento ya tiene la tanda o el cierre: de quién es, según su aviso. Null si la red no lo dejó ver. */
export async function quienLoHizo(vista: Vista, id: string, pedido: PedidoEnCurso, cuenta: string, mirada: Mirada, propio?: string): Promise<Exclude<Resolucion, { estado: "no-entro" | "no-se-sabe" }> | null> {
  if (pedido.tipo === "grabar") return { estado: "entro", tx: null, mirada };
  const que = pedido.tipo === "cerrar" ? ({ name: "closed", id } as const) : ({ name: "sealed", id, batch: pedido.tanda } as const);
  const { avisos, recortado, hasta } = await leerAvisos(vista.red, que, { ...(pedido.desdeBloque === undefined ? {} : { desde: pedido.desdeBloque }), dormir: vista.reloj.dormir });
  const aviso = avisos[avisos.length - 1];
  // Si se miró todo lo que queda, hasta el bloque donde ya estaba, y empieza después de lo que se buscaba, el aviso ya se borró.
  if (aviso === undefined) return recortado && hasta >= mirada.bloque ? { estado: "sin-aviso", mirada } : null;
  if (aviso.tx !== propio && !esDeEstePedido(aviso, pedido, cuenta)) return { estado: "lo-hizo-otro", mirada };
  // El recibo lleva el sobre de la transacción que entró, que puede no ser la de este aparato (§13.1).
  const sobre = await vista.transaccion(aviso.tx).then(
    (c) => c.tx?.sobre,
    () => undefined,
  );
  const tx = { hash: aviso.tx, bloque: aviso.bloque, ...(aviso.hora === undefined ? {} : { hora: Number(aviso.hora) }), ...(sobre === undefined ? {} : { sobre }) };
  return { estado: "entro", tx, mirada };
}

/**
 * ¿Que el evento no lo tenga quiere decir que no entró? Un evento abierto vive en la red por lo menos hasta unos días después de su
 * plazo: antes de eso, si no está es que no se abrió. Después no se sabe, y uno que ya estaba abierto y no aparece tampoco dice nada.
 */
function sirveQueNoEste(pedido: PedidoEnCurso, m: Mirada, hora: number): boolean {
  return m.evento !== null || (pedido.tipo === "abrir" && hora <= (pedido.terminaA ?? 0) + DIAS_DE_VIDA * 86_400);
}

export interface OpcionesDeResolver {
  /** Lo que contestó la red si no lo tomó la primera vez que lo recibió: entonces no lo tiene nadie. */
  readonly rechazo?: string;
  /** Cuánto se pregunta antes de rendirse, en milisegundos. Con cero se mira una sola vez. */
  readonly topeMs?: number;
}

/** Una mirada a la red: cómo terminó, o null si todavía no se puede decir. */
async function unVistazo(vista: Vista, id: string, pedido: PedidoEnCurso, firmado: PedidoFirmado, rechazo?: string): Promise<Resolucion | null> {
  // Primero la transacción, después el evento: así el evento sale de ese bloque o de uno posterior.
  const c = await vista.transaccion(firmado.hash);
  const m = await vista.mirar(id, pedido.tanda, firmado.cuenta);
  const esta = yaEsta(pedido, m);
  if (c.tx && m.bloque < c.tx.bloque) {
    vista.atrasado();
    return null;
  }
  if (c.estado === "SUCCESS") return esta ? { estado: "entro", tx: c.tx, mirada: m } : null;
  if (esta) return quienLoHizo(vista, id, pedido, firmado.cuenta, m, firmado.hash);
  // Para decir que no, el evento tiene que venir de lo más nuevo que se conoce: el pedido pudo entrar de otra forma en ese rato.
  if (m.bloque < vista.conocido) {
    vista.atrasado();
    return null;
  }
  if (!sirveQueNoEste(pedido, m, c.cierre)) return null;
  const no = (por: "fallo" | "secuencia" | "vencida"): Resolucion => ({ estado: "no-entro", por, hora: { bloque: c.bloque, cierre: c.cierre } });
  if (c.estado === "FAILED") return no("fallo");
  if (m.secuencia !== null && m.secuencia >= firmado.secuencia) return no("secuencia");
  // Mayor de verdad: dos bloques seguidos pueden cerrar en el mismo segundo, y el segundo todavía lo puede traer.
  if (c.cierre > firmado.venceEn) return no("vencida");
  return rechazo === undefined ? null : { estado: "no-entro", por: "rechazada", codigo: rechazo, hora: { bloque: c.bloque, cierre: c.cierre } };
}

/** Pregunta hasta saber cómo terminó un pedido. No manda nada. */
export async function resolver(vista: Vista, id: string, pedido: PedidoEnCurso, firmado: PedidoFirmado, o: OpcionesDeResolver = {}): Promise<Resolucion> {
  const { ahora, dormir } = vista.reloj;
  const hasta = ahora() + (o.topeMs ?? 20_000);
  let error: unknown = new Error("sin-confirmar");
  for (let espera = 1_000; ; espera = Math.min(espera * 1.5, 4_000)) {
    try {
      const r = await unVistazo(vista, id, pedido, firmado, o.rechazo);
      if (r) return r;
    } catch (e) {
      error = e;
    }
    if (ahora() >= hasta) return { estado: "no-se-sabe", error };
    await dormir(espera);
  }
}

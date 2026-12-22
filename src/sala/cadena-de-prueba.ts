/**
 * Una red de mentira para probar los premios que van en camino (issue 804), con las reglas de la de verdad que importan acá: un pago
 * entra solo en un bloque que cierra a su hora límite o antes, y solo con la secuencia que sigue de la cuenta que paga. Entrar la gasta,
 * también si falla. Cada nodo ve su parte de los bloques: uno atrasado no ve los últimos y uno sin historia no guarda los primeros.
 */
import { Account, Asset, Keypair, Networks, Operation, StrKey, TransactionBuilder, xdr } from "@stellar/stellar-sdk/base";
import { USDC_MAINNET } from "../stellar/pagos";

export interface PagoDePrueba {
  sobre: string;
  tx: string;
  secuencia: bigint;
  vence: number;
}

export interface OpcionesDelPago {
  origen: string;
  /** La secuencia de la cuenta antes del pago, como la lee quien lo arma. */
  secuencia: bigint;
  destino: string;
  /** Lo que llega, en stroops. */
  llega: bigint;
  /** La hora límite (Unix, segundos). `0` es sin hora límite. */
  vence: number;
  /** La cuenta que recibe el segundo pago, el del costo. `null` es un pago sin costo. */
  costo?: string | null;
  /** Cuánto es ese costo, en stroops. */
  cuesta?: bigint;
  emisor?: string;
  passphrase?: string;
  /** Algo más al final. */
  demas?: (b: TransactionBuilder, activo: Asset) => void;
}

const siete = (s: bigint): string => `${s / 10_000_000n}.${(s % 10_000_000n).toString().padStart(7, "0")}`;
const COSTOS = Keypair.random().publicKey();

/** Un premio armado como lo arma la ventana de Mandar: el premio entero a quien ganó y el costo a su cuenta. */
export function armarPago(o: OpcionesDelPago): PagoDePrueba {
  const activo = new Asset("USDC", o.emisor ?? USDC_MAINNET.issuer);
  const b = new TransactionBuilder(new Account(o.origen, o.secuencia.toString()), {
    fee: "1000",
    networkPassphrase: o.passphrase ?? Networks.PUBLIC,
    timebounds: { minTime: 0, maxTime: o.vence },
  }).addOperation(Operation.payment({ destination: o.destino, asset: activo, amount: siete(o.llega) }));
  if (o.costo !== null) b.addOperation(Operation.payment({ destination: o.costo ?? COSTOS, asset: activo, amount: siete(o.cuesta ?? 5_000_000n) }));
  o.demas?.(b, activo);
  const t = b.build();
  return { sobre: t.toXDR(), tx: Buffer.from(t.hash()).toString("hex"), secuencia: o.secuencia + 1n, vence: o.vence };
}

interface Bloque {
  cierre: number;
  txs: Map<string, "SUCCESS" | "FAILED">;
  /** La secuencia de la cuenta que paga, después de este bloque. */
  secuencia: bigint;
}

/** Lo que ve un nodo: desde qué bloque guarda la historia y cuántos de los últimos no vio. */
export interface NodoDePrueba {
  desde: number;
  atraso: number;
  caido?: boolean;
  /** No contesta nunca: el pedido termina recién cuando quien pregunta lo corta. */
  colgado?: boolean;
  /** Cambia una respuesta. `null` es un error del nodo. */
  dice?: (metodo: string, r: Record<string, unknown>, params: Record<string, unknown>) => Record<string, unknown> | null;
  /** Cuántas veces le preguntaron. */
  pedidos: number;
}

export class CadenaDePrueba {
  readonly bloques: Bloque[] = [];
  /** Los pagos que movieron plata. */
  readonly pagados: string[] = [];
  readonly nodos: Record<string, NodoDePrueba> = {
    "uno.example.org": { desde: 0, atraso: 0, pedidos: 0 },
    "dos.example.org": { desde: 0, atraso: 0, pedidos: 0 },
  };

  constructor(
    readonly origen: string,
    private readonly inicial: bigint,
  ) {}

  /** La secuencia de la cuenta que paga, ahora. */
  get secuencia(): bigint {
    return this.bloques[this.bloques.length - 1]?.secuencia ?? this.inicial;
  }

  /** Cierra un bloque. Devuelve los pagos que entraron: los que no valen no los toma. Con `falla`, entran y no mueven plata. */
  cerrar(cierre: number, pagos: readonly PagoDePrueba[] = [], falla = false): string[] {
    const anterior = this.bloques[this.bloques.length - 1];
    if (anterior && cierre < anterior.cierre) throw new Error("la hora de un bloque nunca es menor que la del anterior");
    const b: Bloque = { cierre, txs: new Map(), secuencia: this.secuencia };
    for (const p of pagos) {
      // Una cuenta paga una sola transacción por bloque.
      if (b.txs.size > 0 || (p.vence !== 0 && cierre > p.vence) || p.secuencia !== b.secuencia + 1n) continue;
      b.secuencia = p.secuencia;
      b.txs.set(p.tx, falla ? "FAILED" : "SUCCESS");
      if (!falla) this.pagados.push(p.tx);
    }
    this.bloques.push(b);
    return [...b.txs.keys()];
  }

  /** Lo que contesta un nodo con lo que ve. */
  contesta(n: NodoDePrueba, metodo: string, params: Record<string, unknown>): Record<string, unknown> {
    const hasta = this.bloques.length - 1 - n.atraso;
    const vistos = this.bloques.slice(n.desde, hasta + 1);
    const ultimo = vistos[vistos.length - 1];
    const primero = vistos[0];
    if (!ultimo || !primero) throw new Error("un nodo sin bloques");
    if (metodo === "getTransaction") {
      const en = vistos.findIndex((b) => b.txs.has(String(params.hash)));
      return {
        status: vistos[en]?.txs.get(String(params.hash)) ?? "NOT_FOUND",
        latestLedger: 1000 + hasta,
        latestLedgerCloseTime: String(ultimo.cierre),
        oldestLedger: 1000 + n.desde,
        oldestLedgerCloseTime: String(primero.cierre),
        ledger: en < 0 ? 0 : 1000 + n.desde + en,
        // El servicio de comisiones manda el pago envuelto en otra transacción, que tiene su propia huella.
        ...(en < 0 ? {} : { feeBump: true, txHash: "ff".repeat(32) }),
      };
    }
    const pedida = String((params.keys as string[])[0]);
    const clave = xdr.LedgerKey.fromXdr(pedida, "base64");
    if (clave.type !== "account") throw new Error("solo se lee la cuenta");
    const cuenta = StrKey.encodeEd25519PublicKey(clave.account.accountId.ed25519.value as never);
    const entradas = cuenta === this.origen ? [{ key: pedida, xdr: entradaDeCuenta(clave.account.accountId, ultimo.secuencia) }] : [];
    return { entries: entradas, latestLedger: 1000 + hasta };
  }

  /** El `fetch` de los nodos. */
  readonly pedir = async (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const n = this.nodos[new URL(String(url)).host];
    if (!n) throw new Error("ese servidor no es de la red");
    n.pedidos++;
    if (n.colgado) {
      return new Promise((_listo, corte) => init?.signal?.addEventListener("abort", () => corte(new Error("se cortó la espera")), { once: true }));
    }
    if (n.caido) throw new Error("un nodo caído");
    const { method, params } = JSON.parse(String(init?.body)) as { method: string; params: Record<string, unknown> };
    const r = this.contesta(n, method, params);
    const dicho = n.dice ? n.dice(method, r, params) : r;
    return Response.json(dicho === null ? { jsonrpc: "2.0", id: 1, error: { code: -32603, message: "falla" } } : { jsonrpc: "2.0", id: 1, result: dicho });
  };
}

/** La entrada de una cuenta en la red, con esa secuencia. */
function entradaDeCuenta(accountId: xdr.AccountId, seqNum: bigint): string {
  return xdr.LedgerEntryData.account(
    new xdr.AccountEntry({
      accountId,
      balance: 20_000_000n,
      seqNum,
      numSubEntries: 1,
      inflationDest: null,
      flags: 0,
      homeDomain: "",
      thresholds: new Uint8Array([1, 0, 0, 0]) as never,
      signers: [],
      ext: xdr.AccountEntryExt.v0(),
    }),
  ).toXdr("base64");
}

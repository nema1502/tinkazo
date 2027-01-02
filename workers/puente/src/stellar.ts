/**
 * Stellar de verdad, por su RPC, con el mismo modo de simular y mandar que el servicio de patrocinio. Lo que llegó se lee
 * del suceso que deja el contrato del dólar en la misma transacción: de quién, a quién y cuánto.
 */
import { Account, Asset, Operation, StrKey, TransactionBuilder, scValToNative, xdr } from "@stellar/stellar-sdk/base";
import { deHex } from "./octetos";
import { type Destino, type LlegadaSimulada, type LlegadaVista, SinRespuesta, type Stellar } from "./puertos";
import type { RedDeLlegada } from "./redes";
import { type Pedir, preguntar, preguntarATodos, preguntarAlguno } from "./rpc";

/** El número con el que el transmisor de Circle dice que el comprobante ya se usó. */
const YA_USADO = 6908;
/** Lo que la red pide tener guardado por cada entrada de una cuenta, en stroops. */
const RESERVA = 5_000_000n;
const AUTORIZADA = 1;
/** Cuánto puede tener el último bloque de un servidor. La red cierra uno cada pocos segundos. */
const AL_DIA_MS = 3 * 60_000;
/** Cada cuánto se vuelve a mirar si un servidor sigue al día. */
const RECONOCER_CADA_MS = 60_000;
/** Un número que no es de ninguna transacción: la respuesta trae igual la hora del último bloque. */
const NINGUNA = "0".repeat(64);

type Objeto = Record<string, unknown>;

function objeto(x: unknown): Objeto {
  if (!x || typeof x !== "object") throw new SinRespuesta("stellar");
  return x as Objeto;
}

const idDe = (g: string) => xdr.PublicKey.publicKeyTypeEd25519(new xdr.Uint256Bytes(StrKey.decodeEd25519PublicKey(g)));

/** Cuánto recibió `destino` del reenviador en el dólar de Circle, según los sucesos de la transacción. Null si no se ve. */
export function montoQueLlego(eventos: unknown, red: RedDeLlegada, destino: string): bigint | null {
  const porOperacion = eventos && typeof eventos === "object" ? (eventos as Objeto).contractEventsXdr : undefined;
  if (!Array.isArray(porOperacion)) return null;
  let suma: bigint | null = null;
  try {
    for (const texto of porOperacion.flat()) {
      if (typeof texto !== "string") return null;
      const e = xdr.ContractEvent.fromXDR(texto, "base64");
      if (!e.contractId || StrKey.encodeContract(e.contractId.value as never) !== red.dolar || e.body.type !== "v0") continue;
      const temas = e.body.value.topics.map((t) => scValToNative(t) as unknown);
      if (temas[0] !== "transfer" || temas[1] !== red.reenviador || temas[2] !== destino) continue;
      const dato = scValToNative(e.body.value.data) as unknown;
      if (typeof dato !== "bigint") return null;
      suma = (suma ?? 0n) + dato;
    }
  } catch {
    return null;
  }
  return suma;
}

function costoDe(resultado: unknown): number {
  try {
    return Number(xdr.TransactionResult.fromXDR(String(resultado), "base64").feeCharged);
  } catch {
    return 0;
  }
}

export class StellarPorRpc implements Stellar {
  /** Los servidores al día, y a qué hora se vio. */
  private readonly alDia = new Map<string, number>();

  constructor(
    private readonly red: RedDeLlegada,
    private readonly cuentaPagadora: string,
    private readonly cuentaDestino: string,
    private readonly pedir: Pedir = (u, i) => fetch(u, i),
    private readonly ahora: () => number = Date.now,
  ) {}

  private async reconocer(u: string): Promise<void> {
    const r = await preguntar(this.pedir, u, "getTransaction", { hash: NINGUNA }).catch(() => null);
    const hora = r?.bien && r.resultado && typeof r.resultado === "object" ? Number((r.resultado as Objeto).latestLedgerCloseTime) : Number.NaN;
    if (Math.abs(this.ahora() - hora * 1_000) <= AL_DIA_MS) this.alDia.set(u, this.ahora());
    else this.alDia.delete(u);
  }

  /** Los que están al día, en orden. Uno clavado contesta igual: con él, una llegada que no entró se mandaría siempre al mismo lugar. */
  private async servidores(): Promise<string[]> {
    const vence = this.ahora() - RECONOCER_CADA_MS;
    await Promise.all(this.red.rpc.filter((u) => (this.alDia.get(u) ?? 0) <= vence).map((u) => this.reconocer(u)));
    const van = this.red.rpc.filter((u) => this.alDia.has(u));
    if (!van.length) throw new SinRespuesta("stellar");
    return van;
  }

  private async preguntar(metodo: string, parametros: unknown): Promise<Objeto> {
    return objeto(await preguntarAlguno(this.pedir, await this.servidores(), metodo, parametros));
  }

  /** Una entrada de la red, o null si la red dice que no existe. */
  private async entradas(claves: xdr.LedgerKey[]): Promise<Array<xdr.LedgerEntryData | null>> {
    const pedidas = claves.map((c) => c.toXDR("base64"));
    const r = await this.preguntar("getLedgerEntries", { keys: pedidas });
    if (r.entries !== null && r.entries !== undefined && !Array.isArray(r.entries)) throw new SinRespuesta("stellar");
    const vienen = (r.entries ?? []) as Array<{ key?: unknown; xdr?: unknown }>;
    return pedidas.map((k) => {
      const e = vienen.find((x) => x.key === k);
      if (!e) return null;
      try {
        return xdr.LedgerEntryData.fromXDR(String(e.xdr), "base64");
      } catch {
        throw new SinRespuesta("stellar");
      }
    });
  }

  /** El número del último bloque de Stellar. Con él se sabe si un comprobante venció. */
  async ultimoBloque(): Promise<number> {
    const n = Number((await this.preguntar("getLatestLedger", undefined)).sequence);
    if (!Number.isSafeInteger(n) || n <= 0) throw new SinRespuesta("stellar");
    return n;
  }

  async pagadora(): Promise<{ libre: bigint; secuencia: string } | null> {
    const [e] = await this.entradas([xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: idDe(this.cuentaPagadora) }))]);
    if (!e) return null;
    if (e.type !== "account") throw new SinRespuesta("stellar");
    const c = e.value;
    const ext = c.ext.type === "v1" ? c.ext.value : null;
    const patrocinio = ext && ext.ext.type === "v2" ? BigInt(ext.ext.value.numSponsoring) - BigInt(ext.ext.value.numSponsored) : 0n;
    const guardado = (2n + BigInt(c.numSubEntries) + patrocinio) * RESERVA + (ext ? BigInt(ext.liabilities.selling) : 0n);
    const libre = BigInt(c.balance) - guardado;
    return { libre: libre > 0n ? libre : 0n, secuencia: String(c.seqNum) };
  }

  async destino(monto: bigint): Promise<Destino> {
    const accountId = idDe(this.cuentaDestino);
    const asset = new Asset("USDC", this.red.emisorDolar).toTrustLineXDRObject();
    const [cuenta, linea] = await this.entradas([xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId })), xdr.LedgerKey.trustline(new xdr.LedgerKeyTrustLine({ accountId, asset }))]);
    if (!cuenta) return "sin-cuenta";
    if (!linea) return "sin-linea";
    if (linea.type !== "trustline") throw new SinRespuesta("stellar");
    const l = linea.value;
    if ((Number(l.flags) & AUTORIZADA) === 0) return "sin-autorizar";
    const comprometido = l.ext.type === "v1" ? BigInt(l.ext.value.liabilities.buying) : 0n;
    return BigInt(l.balance) + comprometido + monto <= BigInt(l.limit) ? "lista" : "sin-lugar";
  }

  /** Lo que contesta cada servidor a una función de un contrato que dice sí o no. Solo lee. Lanza si no contestó ninguno. */
  private async siONo(contract: string, funcion: string, args: xdr.ScVal[]): Promise<boolean[]> {
    const b = new TransactionBuilder(new Account(this.cuentaPagadora, "0"), { fee: "100", networkPassphrase: this.red.frase }).addOperation(Operation.invokeContractFunction({ contract, function: funcion, args }));
    b.setTimebounds(0, 0);
    const cs = await preguntarATodos(this.pedir, await this.servidores(), "simulateTransaction", { transaction: b.build().toXDR() });
    const dichos = cs.flatMap((c) => {
      const r = c.bien && c.resultado && typeof c.resultado === "object" ? (c.resultado as Objeto) : {};
      const valor = Array.isArray(r.results) ? (r.results[0] as { xdr?: unknown } | undefined)?.xdr : undefined;
      if (r.error || typeof valor !== "string") return [];
      try {
        const dicho = scValToNative(xdr.ScVal.fromXDR(valor, "base64")) as unknown;
        return typeof dicho === "boolean" ? [dicho] : [];
      } catch {
        return [];
      }
    });
    if (!dichos.length) throw new SinRespuesta("stellar");
    return dichos;
  }

  async usado(nonce: string): Promise<boolean> {
    // Darlo por usado cierra el pase: con uno que diga que no, se vuelve a mirar.
    return (await this.siONo(this.red.transmisor, "is_nonce_used", [xdr.ScVal.scvBytes(deHex(nonce))])).every(Boolean);
  }

  async enPausa(): Promise<boolean> {
    const dichos = await Promise.all([this.red.reenviador, this.red.transmisor, this.red.acunador].map((c) => this.siONo(c, "paused", [])));
    return dichos.flat().some(Boolean);
  }

  async simular(sobre: string): Promise<LlegadaSimulada> {
    const r = await this.preguntar("simulateTransaction", { transaction: sobre });
    if (typeof r.error === "string") return Number(/Error\(Contract, #(\d{1,6})\)/.exec(r.error)?.[1]) === YA_USADO ? { como: "usado" } : { como: "no-pasa" };
    const minimo = Number(r.minResourceFee);
    // Con entradas archivadas que la red no restaura sola, así no pasa: lo tiene que mirar una persona si sigue.
    if (r.restorePreamble || typeof r.transactionData !== "string" || !r.transactionData) return { como: "no-pasa" };
    if (!Number.isSafeInteger(minimo) || minimo <= 0) throw new SinRespuesta("stellar");
    return { como: "pasa", datos: r.transactionData, minimo };
  }

  /** A todos. Lo que contesten no decide nada: en qué quedó se sabe preguntando por su número. */
  async mandar(sobre: string): Promise<void> {
    await preguntarATodos(this.pedir, await this.servidores(), "sendTransaction", { transaction: sobre });
  }

  /** Lo que dice un servidor de una transacción, o null si no se entiende o es de otra. */
  private leerVista(x: unknown, numero: string): LlegadaVista | null {
    if (!x || typeof x !== "object") return null;
    const r = x as Objeto;
    if (typeof r.txHash === "string" && r.txHash.toLowerCase() !== numero) return null;
    if (r.status === "SUCCESS") return { como: "entro", monto: montoQueLlego(r.events, this.red, this.cuentaDestino), costo: costoDe(r.resultXdr) };
    if (r.status === "FAILED") return { como: "fallo", costo: costoDe(r.resultXdr) };
    const hora = Number(r.latestLedgerCloseTime);
    return r.status === "NOT_FOUND" && Number.isSafeInteger(hora) && hora > 0 ? { como: "no-esta", hora } : null;
  }

  async ver(numero: string): Promise<LlegadaVista[]> {
    const vistas = (await preguntarATodos(this.pedir, await this.servidores(), "getTransaction", { hash: numero })).flatMap((c) => {
      const v = c.bien ? this.leerVista(c.resultado, numero) : null;
      return v ? [v] : [];
    });
    if (!vistas.length) throw new SinRespuesta("stellar");
    return vistas;
  }
}

/** Una sola para contarle a una persona: la que entró, si alguien la muestra, y mejor si dice cuánto. */
export const laMejorVista = (vistas: readonly LlegadaVista[]): LlegadaVista => vistas.find((v) => v.como === "entro" && v.monto !== null) ?? vistas.find((v) => v.como === "entro") ?? (vistas[0] as LlegadaVista);

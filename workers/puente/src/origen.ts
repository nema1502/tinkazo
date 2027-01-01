/**
 * La red de origen de verdad, por sus servidores públicos. Lo que decide algo se les pregunta a todos y se toma lo más
 * prudente: el saldo menor, el nonce mayor. Un servidor de otra cadena no cuenta.
 */
import { esHex } from "./octetos";
import type { Registro } from "./mensaje";
import { type Mandado, type Origen, type Recibo, SinRespuesta } from "./puertos";
import type { RedDeOrigen } from "./redes";
import { type Contestacion, type Pedir, preguntar, preguntarATodos } from "./rpc";

/** balanceOf(address) y allowance(address,address) */
const SALDO = "0x70a08231";
const PERMITIDO = "0xdd62ed3e";

const relleno = (direccion: string) => direccion.slice(2).toLowerCase().padStart(64, "0");

/** Un número de la red, en hexadecimal con `0x`. Null si no lo es. */
function numeroDeRed(x: unknown): bigint | null {
  return typeof x === "string" && /^0x[0-9a-fA-F]{1,64}$/.test(x) ? BigInt(x) : null;
}

const menor = (xs: bigint[]): bigint => xs.reduce((a, b) => (b < a ? b : a));
const mayor = (xs: bigint[]): bigint => xs.reduce((a, b) => (b > a ? b : a));

/** Los números que contestaron. Lanza si ninguno contestó uno. */
function numeros(cs: readonly Contestacion[], de: (r: unknown) => unknown = (r) => r): bigint[] {
  const ns = cs.flatMap((c) => {
    const n = c.bien ? numeroDeRed(de(c.resultado)) : null;
    return n === null ? [] : [n];
  });
  if (!ns.length) throw new SinRespuesta("origen");
  return ns;
}

const campo = (nombre: string) => (r: unknown) => (r && typeof r === "object" ? (r as Record<string, unknown>)[nombre] : undefined);

function registrosDe(x: unknown): Registro[] | null {
  if (!Array.isArray(x)) return null;
  const salen: Registro[] = [];
  for (const r of x as Array<Record<string, unknown> | null>) {
    if (!r || typeof r.address !== "string" || !esHex(r.data) || !Array.isArray(r.topics) || !r.topics.every((t) => typeof t === "string")) return null;
    salen.push({ address: r.address, data: r.data, topics: r.topics as string[] });
  }
  return salen;
}

/** El recibo, si es de esa transacción y tiene su forma. Uno de otra, o a medias, no cuenta como recibo. */
export function leerRecibo(x: unknown, numero: string): Recibo | null {
  if (!x || typeof x !== "object") return null;
  const r = x as Record<string, unknown>;
  const [estado, bloque, gas, precio] = [r.status, r.blockNumber, r.gasUsed, r.effectiveGasPrice].map(numeroDeRed);
  const registros = registrosDe(r.logs);
  if (typeof r.transactionHash !== "string" || r.transactionHash.toLowerCase() !== numero || !registros) return null;
  if ((estado !== 0n && estado !== 1n) || bloque === null || bloque === undefined) return null;
  return { bueno: estado === 1n, bloque: Number(bloque), costo: (gas ?? 0n) * (precio ?? 0n), registros };
}

/** Qué quiso decir un servidor que no tomó la transacción. Cada programa lo escribe a su modo. */
export function leerRechazo(texto: string): Mandado {
  const t = texto.toLowerCase();
  if (/already known|already imported|known transaction|already exists/.test(t)) return "ya-estaba";
  if (/nonce too low|nonce is too low|nonce has already|invalid nonce/.test(t)) return "nonce-usado";
  if (/underpriced|fee too low|gas price too low|less than block base fee|tip cap|below.*minimum/.test(t)) return "barata";
  return /insufficient funds|insufficient balance/.test(t) ? "sin-fondos" : "rechazada";
}

const ORDEN: readonly Mandado[] = ["entro", "ya-estaba", "nonce-usado", "barata", "sin-fondos", "rechazada"];

export class OrigenPorRpc implements Origen {
  /** Los servidores que ya dijeron ser de esta cadena. */
  private readonly buenos = new Set<string>();

  constructor(
    private readonly red: RedDeOrigen,
    private readonly cuenta: string,
    private readonly pedir: Pedir = (u, i) => fetch(u, i),
  ) {}

  /** Los servidores que son de esta cadena. A cada uno se le pregunta una vez. */
  private async servidores(): Promise<string[]> {
    await Promise.all(
      this.red.rpc
        .filter((u) => !this.buenos.has(u))
        .map(async (u) => {
          const r = await preguntar(this.pedir, u, "eth_chainId", []).catch(() => null);
          if (r?.bien && numeroDeRed(r.resultado) === BigInt(this.red.cadena)) this.buenos.add(u);
        }),
    );
    const van = this.red.rpc.filter((u) => this.buenos.has(u));
    if (!van.length) throw new SinRespuesta("origen");
    return van;
  }

  private async todos(metodo: string, parametros: unknown[]): Promise<Contestacion[]> {
    return preguntarATodos(this.pedir, await this.servidores(), metodo, parametros);
  }

  private async leer(datos: string): Promise<bigint> {
    return menor(numeros(await this.todos("eth_call", [{ to: this.red.dolar, data: datos }, "latest"])));
  }

  saldo(): Promise<bigint> {
    return this.leer(SALDO + relleno(this.cuenta));
  }

  permitido(): Promise<bigint> {
    return this.leer(PERMITIDO + relleno(this.cuenta) + relleno(this.red.mensajero));
  }

  async fondos(): Promise<bigint> {
    return menor(numeros(await this.todos("eth_getBalance", [this.cuenta, "latest"])));
  }

  async nonce(): Promise<{ usado: number; pendiente: number }> {
    const [usados, pendientes] = await Promise.all([this.todos("eth_getTransactionCount", [this.cuenta, "latest"]), this.todos("eth_getTransactionCount", [this.cuenta, "pending"])]);
    const usado = Number(mayor(numeros(usados)));
    return { usado, pendiente: Math.max(usado, Number(mayor(numeros(pendientes)))) };
  }

  async precio(): Promise<{ base: bigint; propina: bigint }> {
    const [bloques, propinas] = await Promise.all([this.todos("eth_getBlockByNumber", ["latest", false]), this.todos("eth_maxPriorityFeePerGas", [])]);
    // De la propina sugerida, la menor: un servidor puede pedir cualquier cosa. Por debajo de la mínima la red no la toma.
    return { base: mayor(numeros(bloques, campo("baseFeePerGas"))), propina: mayor([menor(numeros(propinas)), this.red.propinaMinima]) };
  }

  async simular(llamada: { a: string; datos: string }): Promise<bigint | null> {
    const cs = await this.todos("eth_estimateGas", [{ from: this.cuenta, to: llamada.a, data: llamada.datos }]);
    // Con que uno diga que fallaría alcanza para no firmar: se vuelve a preguntar más tarde.
    if (cs.some((c) => !c.bien && (c.codigo === 3 || /revert/i.test(c.texto)))) return null;
    return mayor(numeros(cs));
  }

  async mandar(f: { numero: string; cruda: string }): Promise<Mandado> {
    const cs = await this.todos("eth_sendRawTransaction", [f.cruda]);
    // Un servidor que contesta con otro número no tomó esta transacción, diga lo que diga.
    const dichos = cs.map((c): Mandado => (c.bien ? (typeof c.resultado === "string" && c.resultado.toLowerCase() === f.numero ? "entro" : "rechazada") : leerRechazo(c.texto)));
    return ORDEN.find((x) => dichos.includes(x)) ?? "rechazada";
  }

  async recibos(numero: string): Promise<Recibo[]> {
    const cs = await this.todos("eth_getTransactionReceipt", [numero]);
    const dichos = cs.filter((c) => c.bien);
    const recibos = dichos.flatMap((c) => leerRecibo(c.bien ? c.resultado : null, numero) ?? []);
    // Solo un `null` quiere decir que no está. Cualquier otra cosa es no saber.
    if (!recibos.length && !dichos.some((c) => c.bien && c.resultado === null)) throw new SinRespuesta("origen");
    return recibos;
  }

  async bloqueFinal(): Promise<number> {
    return Number(menor(numeros(await this.todos("eth_getBlockByNumber", ["finalized", false]), campo("number"))));
  }
}

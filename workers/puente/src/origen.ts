/**
 * La red de origen de verdad, por sus servidores públicos. Lo que decide algo se les pregunta a todos y se toma lo más
 * prudente, o lo que ve más de la mitad cuando uno solo podría trabar al puente o hacerle gastar comisión. Un servidor de otra cadena, o que se quedó atrás, no cuenta: uno clavado en una
 * hora vieja escondería el dinero que llegó o no dejaría cerrar nunca un envío deshecho.
 */
import { esHex } from "./octetos";
import type { Registro } from "./mensaje";
import { type Contestan, type Mandado, type Origen, type Recibo, type Salida, SinRespuesta } from "./puertos";
import type { RedDeOrigen } from "./redes";
import { type Contestacion, type Pedir, preguntar, preguntarATodos } from "./rpc";

/** balanceOf(address) y allowance(address,address) */
const SALDO = "0x70a08231";
const PERMITIDO = "0xdd62ed3e";

/** Transfer(address,address,uint256), el aviso que deja el dólar cada vez que se mueve. */
const MOVIO = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
/** De a cuántos bloques se leen los avisos: es lo que aceptan todos los servidores de la lista. */
const TRAMO = 100;
/** Cuántos tramos como mucho en una vuelta. Lo que falte sigue en la que viene. */
const TRAMOS_POR_VUELTA = 30;

/** Con menos servidores al día que estos no se arma un pase ni se da por mirado un bloque: la mayoría de uno es uno solo. */
export const MINIMO_DE_SERVIDORES = 2;

const relleno = (direccion: string) => direccion.slice(2).toLowerCase().padStart(64, "0");

/** Un número de la red, en hexadecimal con `0x`. Null si no lo es. */
function numeroDeRed(x: unknown): bigint | null {
  return typeof x === "string" && /^0x[0-9a-fA-F]{1,64}$/.test(x) ? BigInt(x) : null;
}

const menor = (xs: bigint[]): bigint => xs.reduce((a, b) => (b < a ? b : a));
const mayor = (xs: bigint[]): bigint => xs.reduce((a, b) => (b > a ? b : a));
/** El primer valor al que llega más de la mitad. Con `1`, yendo desde el menor. Con `-1`, desde el mayor. */
export const delMedio = <T extends bigint | number>(xs: readonly T[], sentido: 1 | -1): T => [...xs].sort((a, b) => (a < b ? -sentido : a > b ? sentido : 0))[Math.floor(xs.length / 2)] as T;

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

/** Los dólares que salieron de `cuenta` según una lista de avisos. Null si la lista no tiene su forma. */
function salidasDe(x: unknown, dolar: string, cuenta: string): Salida[] | null {
  const registros = registrosDe(x);
  if (!registros) return null;
  const salen: Salida[] = [];
  for (const [i, r] of registros.entries()) {
    const monto = salioDe(r, dolar, cuenta);
    if (monto === null) continue;
    const { transactionHash, blockNumber } = (x as Array<Record<string, unknown>>)[i] as Record<string, unknown>;
    const bloque = numeroDeRed(blockNumber);
    if (typeof transactionHash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(transactionHash) || bloque === null) return null;
    salen.push({ numero: transactionHash.toLowerCase(), bloque: Number(bloque), a: `0x${(r.topics[2] as string).slice(-40).toLowerCase()}`, monto, dicen: 1 });
  }
  return salen;
}

/**
 * Cuánto sacó de `cuenta` un aviso del dólar, o null si es de otra cosa. Uno de cero no sacó nada, y lo puede dejar cualquiera sin
 * tener la llave: el contrato del dólar acepta mover cero de una cuenta ajena.
 */
export function salioDe(r: Registro, dolar: string, cuenta: string): bigint | null {
  // En algunas redes la moneda y el dólar son lo mismo y cada movimiento deja dos avisos: cuenta solo el del dólar.
  if (r.address.toLowerCase() !== dolar || r.topics.length !== 3 || r.topics[0]?.toLowerCase() !== MOVIO) return null;
  return r.topics[1]?.toLowerCase() === `0x${relleno(cuenta)}` ? numeroDeRed(r.data) || null : null;
}

/** Las de todos los servidores, cada una una vez y con cuántos la muestran. Uno que la repite cuenta uno. */
function juntarSalidas(porServidor: Salida[][]): Salida[] {
  const juntas = new Map<string, Salida>();
  for (const suyas of porServidor) {
    for (const [clave, s] of new Map(suyas.map((x) => [`${x.numero} ${x.a}`, x]))) juntas.set(clave, { ...s, dicen: (juntas.get(clave)?.dicen ?? 0) + 1 });
  }
  return [...juntas.values()];
}

/** Cuánto puede separarse un bloque de la hora de ahora. Más que esto, el servidor está clavado o miente. */
const AL_DIA_MS = 10 * 60_000;
/** Cada cuánto se vuelve a mirar si un servidor sigue al día. */
const RECONOCER_CADA_MS = 5 * 60_000;

const ORDEN: readonly Mandado[] = ["entro", "ya-estaba", "nonce-usado", "barata", "sin-fondos", "rechazada"];

export class OrigenPorRpc implements Origen {
  /** Los servidores que dijeron ser de esta cadena, y a qué hora se vio que estaban al día. */
  private readonly deEstaCadena = new Set<string>();
  private readonly alDia = new Map<string, number>();

  constructor(
    private readonly red: RedDeOrigen,
    private readonly cuenta: string,
    private readonly pedir: Pedir = (u, i) => fetch(u, i),
    private readonly ahora: () => number = Date.now,
  ) {}

  /** Si ese bloque es de ahora: ni de hace rato ni del futuro. */
  private deAhora(bloque: unknown): boolean {
    const hora = numeroDeRed(campo("timestamp")(bloque));
    return hora !== null && Math.abs(this.ahora() - Number(hora) * 1_000) <= AL_DIA_MS;
  }

  private async reconocer(u: string): Promise<void> {
    const dice = async (metodo: string, parametros: unknown[]): Promise<unknown> => {
      const r = await preguntar(this.pedir, u, metodo, parametros).catch(() => null);
      return r?.bien ? r.resultado : null;
    };
    this.alDia.delete(u);
    if (!this.deEstaCadena.has(u)) {
      if (numeroDeRed(await dice("eth_chainId", [])) !== BigInt(this.red.cadena)) return;
      this.deEstaCadena.add(u);
    }
    if (this.deAhora(await dice("eth_getBlockByNumber", ["latest", false]))) this.alDia.set(u, this.ahora());
  }

  /** Los servidores de esta cadena que están al día. */
  private async servidores(): Promise<string[]> {
    const vence = this.ahora() - RECONOCER_CADA_MS;
    await Promise.all(this.red.rpc.filter((u) => (this.alDia.get(u) ?? 0) <= vence).map((u) => this.reconocer(u)));
    const van = this.red.rpc.filter((u) => this.alDia.has(u));
    if (!van.length) throw new SinRespuesta("origen");
    return van;
  }

  private async todos(metodo: string, parametros: unknown[]): Promise<Contestacion[]> {
    return preguntarATodos(this.pedir, await this.servidores(), metodo, parametros);
  }

  private async leer(datos: string): Promise<bigint[]> {
    return numeros(await this.todos("eth_call", [{ to: this.red.dolar, data: datos }, "latest"]));
  }

  async saldo(): Promise<{ menor: bigint; firme: bigint }> {
    const dichos = await this.leer(SALDO + relleno(this.cuenta));
    return { menor: menor(dichos), firme: delMedio(dichos, 1) };
  }

  async permitido(): Promise<bigint> {
    // Con el menor, uno solo que diga cero haría firmar un permiso tras otro. Si el que se equivoca es el resto, lo frena simular.
    return delMedio(await this.leer(PERMITIDO + relleno(this.cuenta) + relleno(this.red.mensajero)), 1);
  }

  async fondos(): Promise<bigint> {
    // Si no alcanza de verdad, la red no la toma. Con el menor, uno solo que diga cero sonaría a que alguien se la llevó.
    return delMedio(numeros(await this.todos("eth_getBalance", [this.cuenta, "latest"])), 1);
  }

  async nonce(): Promise<{ firme: number; pendiente: number }> {
    const [usados, pendientes] = await Promise.all([this.todos("eth_getTransactionCount", [this.cuenta, "latest"]), this.todos("eth_getTransactionCount", [this.cuenta, "pending"])]);
    const firme = Number(delMedio(numeros(usados), -1));
    return { firme, pendiente: Math.max(firme, Number(delMedio(numeros(pendientes), -1))) };
  }

  async contestan(): Promise<Contestan> {
    const van = await this.servidores().catch(() => []);
    return { contestan: van.length, de: this.red.rpc.length };
  }

  async precio(): Promise<{ base: bigint; propina: bigint }> {
    const [bloques, propinas] = await Promise.all([this.todos("eth_getBlockByNumber", ["latest", false]), this.todos("eth_maxPriorityFeePerGas", [])]);
    // De la propina sugerida, la menor: un servidor puede pedir cualquier cosa. Por debajo de la mínima la red no la toma.
    // Con la base mayor, uno solo que la infle sonaría a que alguien se llevó la comisión. Si queda corta, se reemplaza.
    return { base: delMedio(numeros(bloques, campo("baseFeePerGas")), -1), propina: mayor([menor(numeros(propinas)), this.red.propinaMinima]) };
  }

  async simular(llamada: { a: string; datos: string }): Promise<bigint | null> {
    const cs = await this.todos("eth_estimateGas", [{ from: this.cuenta, to: llamada.a, data: llamada.datos }]);
    // Con que uno diga que fallaría alcanza para no firmar: se vuelve a preguntar más tarde.
    if (cs.some((c) => !c.bien && (c.codigo === 3 || /revert/i.test(c.texto)))) return null;
    return delMedio(numeros(cs), 1);
  }

  async mandar(f: { numero: string; cruda: string }): Promise<Mandado> {
    const cs = await this.todos("eth_sendRawTransaction", [f.cruda]);
    // Un servidor que contesta con otro número no tomó esta transacción, diga lo que diga.
    const dichos = cs.map((c): Mandado => (c.bien ? (typeof c.resultado === "string" && c.resultado.toLowerCase() === f.numero ? "entro" : "rechazada") : leerRechazo(c.texto)));
    return ORDEN.find((x) => dichos.includes(x)) ?? "rechazada";
  }

  async recibos(numero: string): Promise<Array<Recibo | null>> {
    const cs = await this.todos("eth_getTransactionReceipt", [numero]);
    // Solo un `null` quiere decir que no está. Un recibo a medias o de otra transacción no dice nada.
    const dichos = cs.flatMap((c) => {
      if (!c.bien) return [];
      const r = leerRecibo(c.resultado, numero);
      return r || c.resultado === null ? [r] : [];
    });
    if (!dichos.length) throw new SinRespuesta("origen");
    return dichos;
  }

  async bloqueFinal(): Promise<number> {
    // Un servidor puede estar al día en todo menos en esto, así que se mira también la hora de este bloque.
    const cs = (await this.todos("eth_getBlockByNumber", ["finalized", false])).filter((c) => c.bien && this.deAhora(c.resultado));
    const bloques = numeros(cs, campo("number"));
    // Con él se cierra un movimiento para siempre: lo que dice uno solo no alcanza.
    if (bloques.length < MINIMO_DE_SERVIDORES) throw new SinRespuesta("origen");
    // Hasta donde llegó más de la mitad. Con el menor, uno solo que diga un bloque viejo no dejaría cerrar nada nunca.
    return Number(delMedio(bloques, -1));
  }

  async ultimoBloque(): Promise<number> {
    return Number(delMedio(numeros(await this.todos("eth_blockNumber", [])), -1));
  }

  /** Lo que ve un servidor desde `desde`, hasta el tramo que pudo leer. Null si no leyó ninguno. */
  private async salidasSegun(u: string, desde: number): Promise<{ hasta: number; punta: number; salidas: Salida[] } | null> {
    const dice = async (metodo: string, parametros: unknown[]): Promise<unknown> => {
      const r = await preguntar(this.pedir, u, metodo, parametros).catch(() => null);
      return r?.bien ? r.resultado : null;
    };
    const ultimo = numeroDeRed(await dice("eth_blockNumber", []));
    if (ultimo === null) return null;
    const punta = Number(ultimo);
    const hasta = Math.min(punta, desde + TRAMO * TRAMOS_POR_VUELTA - 1);
    const salidas: Salida[] = [];
    for (let a = desde; a <= hasta; a += TRAMO) {
      const b = Math.min(hasta, a + TRAMO - 1);
      const vistas = salidasDe(await dice("eth_getLogs", [{ address: this.red.dolar, topics: [MOVIO, `0x${relleno(this.cuenta)}`], fromBlock: `0x${a.toString(16)}`, toBlock: `0x${b.toString(16)}` }]), this.red.dolar, this.cuenta);
      // Si se corta a la mitad vale lo leído: pedir siempre los mismos tramos a uno que limita no avanzaría nunca.
      if (!vistas) return a === desde ? null : { hasta: a - 1, punta, salidas };
      salidas.push(...vistas);
    }
    return { hasta: Math.max(hasta, desde - 1), punta, salidas };
  }

  async salidas(desde: number): Promise<{ hasta: number; falta: boolean; salidas: Salida[] }> {
    const dichos = (await Promise.all((await this.servidores()).map((u) => this.salidasSegun(u, desde)))).filter((d) => d !== null);
    if (dichos.length < MINIMO_DE_SERVIDORES) throw new SinRespuesta("origen");
    // Un servidor que todavía no tiene un bloque contesta que no hubo nada. Por eso se avanza hasta donde llegó más de la mitad:
    // con el más atrasado, uno solo clavado dejaría de mirar para siempre.
    const llegaron = (xs: number[]) => Number(delMedio(xs.map(BigInt), -1));
    const hasta = llegaron(dichos.map((d) => d.hasta));
    return { hasta, falta: llegaron(dichos.map((d) => d.punta)) > hasta, salidas: juntarSalidas(dichos.map((d) => d.salidas)) };
  }

  async nuncaEntra(numerosDeEnvio: string[], nonce: number, cuenta: string): Promise<boolean> {
    // Contra todos los de la tabla, no contra los que contestaron hoy: con la mitad caída no se sabe.
    const bastan = (cuantos: number) => cuantos * 2 > this.red.rpc.length;
    const usados = (await this.todos("eth_getTransactionCount", [cuenta, "finalized"])).flatMap((c) => (c.bien ? [numeroDeRed(c.resultado)] : []));
    if (!bastan(usados.filter((n) => n !== null && n > BigInt(nonce)).length)) return false;
    for (const numero of numerosDeEnvio) {
      const dichos = (await this.todos("eth_getTransactionReceipt", [numero])).flatMap((c) => (c.bien ? [c.resultado] : []));
      if (!bastan(dichos.length) || dichos.some((r) => r !== null)) return false;
    }
    return true;
  }
}

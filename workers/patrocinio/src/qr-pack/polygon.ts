/**
 * Lo que la venta con QR mira en Polygon, por servidores públicos y sin ninguna llave. Ninguno manda solo: lo que da o quita algo pide que lo
 * digan **dos servidores distintos**. Lo que no se sabe es null o `no-se-sabe`, nunca un no.
 *
 *  - `saldos` pregunta a uno solo por muchas cuentas a la vez. Dice nada más que algo cambió y que hay que mirar.
 *  - `entradas` lee los avisos de cada pago que llegó, uno por uno. Con eso se decide, nunca con cuánto subió el saldo: entre dos miradas
 *    pueden entrar dos pagos, o entrar uno y salir.
 *  - `vale`, `usado` y `probar` son preguntas comunes: no mandan nada ni abren ninguna cuenta.
 *  - `firme` es la única que sirve para dar algo por cobrado: la transacción en un bloque que ya no se deshace, con sus avisos.
 */
import { aHex, deHex, juntar, palabra } from "../../../../src/cuenta-para-pagar/abi";
import { llamadaDeUsado, llamadaDeVale } from "../../../../src/cuenta-para-pagar/autorizacion";
import { llamadaDeAbrir } from "../../../../src/cuenta-para-pagar/direccion";
import { AVISO_MOVIO, AVISO_USADO, CAJA, DOLAR, FABRICA, LLAMADAS, RED, VARIAS } from "../../../../src/cuenta-para-pagar/red";
import { leerRecibo } from "../../../puente/src/origen";
import { esHex } from "../../../puente/src/octetos";
import { ORIGENES } from "../../../puente/src/redes";
import { type Pedir, preguntar } from "../../../puente/src/rpc";
import { type Llamada, juntas, leerJuntas } from "./varias";

/** Un pago que entró a una cuenta, según su aviso. */
export interface Entrada {
  tx: string;
  /** El lugar del aviso en su bloque: con la transacción, es único. */
  lugar: number;
  /** Quién lo recibió y quién lo mandó, en minúsculas. */
  cuenta: string;
  de: string;
  monto: number;
  bloque: number;
}

/** Un aviso del dólar adentro de una transacción. */
export interface Aviso {
  que: string;
  temas: string[];
  datos: string;
}

export type Dicho = "si" | "no" | "no-se-sabe";

/** Cuántos servidores tienen que decir lo mismo. */
const DOS = 2;
/** Cuánto puede separarse la hora de un servidor de la nuestra. Más que esto está clavado o miente. */
const AL_DIA_MS = 10 * 60_000;
/** De a cuántos bloques se leen los avisos. Cada servidor acepta lo suyo: al que no quiso se le pide menos, hasta lo que aceptan todos. */
const TRAMO = 5_000;
const TRAMO_MINIMO = 100;
/** Cuántos pedazos como mucho por vuelta y por servidor. Lo que falte sigue en la que viene. */
const PEDAZOS = 30;
/** Cuántas cuentas entran en una pregunta. */
export const CUENTAS_POR_PREGUNTA = 100;
/** Un aviso que vio un solo servidor frena la lectura ahí, hasta que este bloque quede tan atrás: después, ese servidor mentía. */
const ESPERA_BLOQUES = 900;
/** getChainId() y getCurrentBlockTimestamp() de Multicall3. */
const QUE_RED = "3408e470";
const QUE_HORA = "0f28c97d";

const relleno = (x: string): string => `0x${x.slice(2).toLowerCase().padStart(64, "0")}`;
const aNumero = (b: Uint8Array): number => Number(BigInt(b.length ? aHex(b) : "0x0"));
const deRed = (x: unknown): number | null => (typeof x === "string" && /^0x[0-9a-fA-F]{1,13}$/.test(x) ? Number(x) : null);
const campo = (x: unknown, nombre: string): unknown => (x && typeof x === "object" ? (x as Record<string, unknown>)[nombre] : undefined);

/** Las entradas de una lista de avisos, o null si algo no tiene su forma. */
function entradasDe(x: unknown, cuentas: ReadonlySet<string>): Entrada[] | null {
  if (!Array.isArray(x)) return null;
  const salen: Entrada[] = [];
  for (const r of x) {
    const temas = campo(r, "topics");
    const bloque = deRed(campo(r, "blockNumber"));
    const lugar = deRed(campo(r, "logIndex"));
    const [de, tx, datos] = [campo(r, "address"), campo(r, "transactionHash"), campo(r, "data")];
    if (!Array.isArray(temas) || temas.length !== 3 || !temas.every((t) => typeof t === "string" && /^0x[0-9a-fA-F]{64}$/.test(t)) || bloque === null || lugar === null) return null;
    if (typeof de !== "string" || typeof tx !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(tx) || !esHex(datos) || datos.length !== 66) return null;
    const cuenta = `0x${String(temas[2]).slice(26).toLowerCase()}`;
    // Otro contrato, otro aviso u otra cuenta: el servidor contestó de más.
    if (de.toLowerCase() !== DOLAR.toLowerCase() || String(temas[0]).toLowerCase() !== AVISO_MOVIO || !cuentas.has(cuenta)) return null;
    const monto = BigInt(datos);
    if (monto === 0n) continue;
    if (monto > BigInt(Number.MAX_SAFE_INTEGER)) return null;
    salen.push({ tx: tx.toLowerCase(), lugar, cuenta, de: `0x${String(temas[1]).slice(26).toLowerCase()}`, monto: Number(monto), bloque });
  }
  return salen;
}

export class RedDePagos {
  private turno = 0;
  /** De a cuántos bloques acepta cada servidor. */
  private readonly tramos = new Map<string, number>();

  constructor(
    private readonly o: { pedir: Pedir; reloj: () => number; desde: string; rpc?: readonly string[] },
    private readonly rpc: readonly string[] = o.rpc ?? ORIGENES.polygon.rpc,
  ) {}

  private async dice(url: string, metodo: string, parametros: unknown): Promise<unknown> {
    const r = await preguntar(this.o.pedir, url, metodo, parametros).catch(() => null);
    return r?.bien ? r.resultado : undefined;
  }

  /** Lo mismo a todos. Los que no contestaron, o contestaron otra cosa, no están. */
  private async cada<T>(f: (url: string) => Promise<T | null>): Promise<T[]> {
    return (await Promise.all(this.rpc.map((u) => f(u).catch(() => null)))).filter((x): x is Awaited<T> & T => x !== null);
  }

  private async varias(url: string, llamadas: readonly Llamada[]): Promise<Array<{ bien: boolean; datos: Uint8Array }> | null> {
    return leerJuntas(await this.dice(url, "eth_call", [{ from: this.o.desde, to: VARIAS, data: aHex(juntas(llamadas)) }, "latest"]), llamadas.length);
  }

  /** El saldo de cada cuenta, en una sola pregunta al primero que conteste y esté al día. Null si no contestó ninguno. */
  async saldos(cuentas: readonly string[]): Promise<{ bloque: number; saldos: Map<string, number> } | null> {
    const unas = cuentas.slice(0, CUENTAS_POR_PREGUNTA);
    const deVarias = (x: string): Llamada => ({ a: VARIAS, datos: deHex(x) });
    const pregunta = [deVarias(LLAMADAS.bloque), deVarias(QUE_RED), deVarias(QUE_HORA), ...unas.map((c) => ({ a: DOLAR, datos: juntar(deHex(LLAMADAS.saldo), palabra(c)) }))];
    // Cada vuelta empieza por otro: uno clavado no esconde los pagos para siempre.
    const primero = this.turno++;
    for (let i = 0; i < this.rpc.length; i++) {
      const r = await this.varias(this.rpc[(primero + i) % this.rpc.length] as string, pregunta);
      if (!r?.every((x) => x.bien && x.datos.length === 32)) continue;
      const [bloque, red, hora, ...suyos] = r.map((x) => aNumero(x.datos)) as [number, number, number, ...number[]];
      if (red !== RED || Math.abs(this.o.reloj() - hora * 1_000) > AL_DIA_MS) continue;
      return { bloque, saldos: new Map(unas.map((c, k) => [c, suyos[k] as number])) };
    }
    return null;
  }

  /** El bloque de ahora, según el segundo que va más adelante. Null sin dos respuestas. */
  async bloque(): Promise<number | null> {
    const dichos = (await this.cada(async (u) => deRed(await this.dice(u, "eth_blockNumber", [])))).sort((a, b) => b - a);
    return dichos[DOS - 1] ?? null;
  }

  /**
   * Si esa cuenta acepta esa firma, también cuando todavía no existe: la pregunta la abre y se olvida. Uno que dice que no alcanza para no, y
   * para sí hacen falta dos.
   */
  async vale(duenos: readonly string[], cuenta: string, que: Uint8Array, firma: string): Promise<Dicho> {
    const pregunta = [
      { a: FABRICA, datos: llamadaDeAbrir(duenos) },
      { a: cuenta, datos: llamadaDeVale(que, firma) },
    ];
    const dichos = await this.cada(async (u) => {
      const r = await this.varias(u, pregunta);
      // Sin la cuenta abierta no hay a quién preguntarle: eso no es un no.
      if (!r?.[0]?.bien || !r[1]) return null;
      return r[1].bien && r[1].datos.length === 32 && aHex(r[1].datos.slice(0, 4)) === `0x${LLAMADAS.vale}`;
    });
    return dichos.includes(false) ? "no" : dichos.length >= DOS ? "si" : "no-se-sabe";
  }

  /** Si ese número ya se usó en esa cuenta. Cancelado también cuenta como usado. */
  async usado(cuenta: string, numero: string): Promise<Dicho> {
    return this.acuerdo(
      await this.cada(async (u) => {
        const r = (await this.varias(u, [{ a: DOLAR, datos: llamadaDeUsado(cuenta, numero) }]))?.[0];
        return r?.bien && r.datos.length === 32 ? aNumero(r.datos) === 1 : null;
      }),
    );
  }

  private acuerdo(dichos: readonly boolean[]): Dicho {
    const cuantos = (x: boolean) => dichos.filter((d) => d === x).length;
    const [si, no] = [cuantos(true), cuantos(false)];
    return si >= DOS && si > no ? "si" : no >= DOS && no > si ? "no" : "no-se-sabe";
  }

  /** Prueba una transacción sin mandarla: qué haría cada llamada, según dos servidores. Null si no contestaron dos. */
  async probar(llamadas: readonly Llamada[]): Promise<Dicho[] | null> {
    const dichos = await this.cada((u) => this.varias(u, llamadas));
    if (dichos.length < DOS) return null;
    return llamadas.map((_, i) => this.acuerdo(dichos.map((d) => d[i]?.bien === true)));
  }

  /** El saldo de una cuenta, con dos que digan lo mismo. */
  async saldoFirme(cuenta: string): Promise<number | null> {
    const dichos = await this.cada(async (u) => {
      const r = (await this.varias(u, [{ a: DOLAR, datos: juntar(deHex(LLAMADAS.saldo), palabra(cuenta)) }]))?.[0];
      return r?.bien && r.datos.length === 32 ? aNumero(r.datos) : null;
    });
    // Dos atrasados también se ponen de acuerdo: entre dos acuerdos vale el que ve más plata.
    const acordados = dichos.filter((d) => dichos.filter((x) => x === d).length >= DOS);
    return acordados.length ? Math.max(...acordados) : null;
  }

  /**
   * Lo que le queda para comisiones a la cuenta que cobra, apenas dos servidores digan lo mismo: el que no contesta no hace esperar. Si no se ponen
   * de acuerdo vale el segundo que más dice, y con menos de dos respuestas, null.
   */
  comision(): Promise<bigint | null> {
    return new Promise((resolver) => {
      const dichos: bigint[] = [];
      const de = async (u: string): Promise<void> => {
        const x = await this.dice(u, "eth_getBalance", [this.o.desde, "latest"]);
        if (typeof x !== "string" || !/^0x[0-9a-fA-F]{1,32}$/.test(x)) return;
        dichos.push(BigInt(x));
        if (dichos.filter((d) => d === BigInt(x)).length >= DOS) resolver(BigInt(x));
      };
      void Promise.allSettled(this.rpc.map(de)).then(() => resolver(dichos.sort((a, b) => (a < b ? 1 : a > b ? -1 : 0))[DOS - 1] ?? null));
    });
  }

  /**
   * Si de esa cuenta salió plata a otro lado que no es la caja, desde ese bloque y sin contar esas transacciones. Uno de cero no cuenta: lo puede
   * dejar cualquiera. Para no, tienen que haber mirado todo.
   */
  async salioAOtroLado(cuenta: string, desde: number, salvo: ReadonlySet<string>): Promise<Dicho> {
    const filtro = { address: DOLAR.toLowerCase(), topics: [AVISO_MOVIO, relleno(cuenta)] };
    const esSalida = (a: unknown): boolean => {
      const [temas, datos, tx] = [campo(a, "topics"), campo(a, "data"), campo(a, "transactionHash")];
      return Array.isArray(temas) && temas[1] === relleno(cuenta) && typeof temas[2] === "string" && temas[2] !== relleno(CAJA) && esHex(datos) && datos.length === 66 && BigInt(datos) > 0n && !salvo.has(String(tx).toLowerCase());
    };
    return this.acuerdo(
      await this.cada(async (u) => {
        const punta = deRed(await this.dice(u, "eth_blockNumber", []));
        const r = punta === null ? null : await this.avisos(u, filtro, desde, punta);
        return r === null ? null : r.avisos.some(esSalida) ? true : r.hasta >= (punta as number) ? false : null;
      }),
    );
  }

  /** Los avisos de un servidor entre dos bloques, de a pedazos que acepte. Null si no los pudo dar. `hasta`: hasta dónde llegó. */
  private async avisos(url: string, filtro: { address: string; topics: unknown[] }, desde: number, hasta: number): Promise<{ hasta: number; avisos: unknown[] } | null> {
    const avisos: unknown[] = [];
    let a = desde;
    for (let n = 0; n < PEDAZOS && a <= hasta; n++) {
      const tramo = this.tramos.get(url) ?? TRAMO;
      const b = Math.min(hasta, a + tramo - 1);
      const r = await this.dice(url, "eth_getLogs", [{ ...filtro, fromBlock: `0x${a.toString(16)}`, toBlock: `0x${b.toString(16)}` }]);
      if (!Array.isArray(r)) {
        if (b - a < TRAMO_MINIMO) return null;
        this.tramos.set(url, Math.max(TRAMO_MINIMO, Math.floor(Math.min(tramo, b - a + 1) / 7)));
        continue;
      }
      avisos.push(...r);
      a = b + 1;
    }
    return { hasta: a - 1, avisos };
  }

  /**
   * Lo que entró a esas cuentas desde `desde`, según dos servidores. `hasta`: hasta qué bloque ya se sabe todo, que puede quedar antes del último.
   * Null si no contestaron dos.
   */
  async entradas(cuentas: readonly string[], desde: number): Promise<{ hasta: number; punta: number; entradas: Entrada[] } | null> {
    const mias = new Set(cuentas.map((c) => c.toLowerCase()));
    const filtro = { address: DOLAR.toLowerCase(), topics: [AVISO_MOVIO, null, [...mias].map(relleno)] };
    const dichos = await this.cada(async (u) => {
      const punta = deRed(await this.dice(u, "eth_blockNumber", []));
      if (punta === null) return null;
      const r = punta < desde ? { hasta: punta, avisos: [] } : await this.avisos(u, filtro, desde, punta);
      const entradas = r && entradasDe(r.avisos, mias);
      return r && entradas ? { hasta: r.hasta, punta, entradas } : null;
    });
    if (dichos.length < DOS) return null;
    const segundo = (xs: number[]): number => xs.sort((a, b) => b - a)[DOS - 1] as number;
    const clave = (e: Entrada): string => `${e.tx}|${e.lugar}|${e.cuenta}|${e.de}|${e.monto}|${e.bloque}`;
    const votos = new Map<string, { e: Entrada; n: number }>();
    for (const d of dichos) for (const e of d.entradas) votos.set(clave(e), { e, n: (votos.get(clave(e))?.n ?? 0) + 1 });
    const punta = segundo(dichos.map((d) => d.punta));
    let hasta = segundo(dichos.map((d) => d.hasta));
    // Lo que vio uno solo puede ser cierto y que los otros vengan atrás: no se pasa de largo.
    for (const { e, n } of votos.values()) if (n < DOS && e.bloque > punta - ESPERA_BLOQUES) hasta = Math.min(hasta, e.bloque - 1);
    return { hasta: Math.max(hasta, desde - 1), punta, entradas: [...votos.values()].filter((v) => v.n >= DOS).map((v) => v.e).sort((a, b) => a.bloque - b.bloque || a.lugar - b.lugar) };
  }

  /** En qué transacción se usó ese número, desde ese bloque. Null si no se encontró. */
  async dondeSeUso(cuenta: string, numero: string, desde: number): Promise<string | null> {
    const filtro = { address: DOLAR.toLowerCase(), topics: [AVISO_USADO, relleno(cuenta), numero] };
    const dichos = await this.cada(async (u) => {
      const punta = deRed(await this.dice(u, "eth_blockNumber", []));
      const r = punta === null ? null : await this.avisos(u, filtro, desde, punta);
      const tx = r && campo(r.avisos[0], "transactionHash");
      return typeof tx === "string" && /^0x[0-9a-fA-F]{64}$/.test(tx) ? tx.toLowerCase() : null;
    });
    // Alcanza con uno: si es cierto lo dice `firme`, que pide dos.
    return dichos[0] ?? null;
  }

  /**
   * Una transacción en un bloque que ya no se deshace, con los avisos del dólar que dejó. Lo tienen que decir dos servidores, cada uno con su
   * recibo y su último bloque firme, y con los mismos avisos. Null si todavía no, o si no se sabe.
   */
  async firme(tx: string): Promise<{ bloque: number; bueno: boolean; avisos: Aviso[] } | null> {
    const dichos = await this.cada(async (u) => {
      const [recibo, final] = await Promise.all([this.dice(u, "eth_getTransactionReceipt", [tx]), this.dice(u, "eth_getBlockByNumber", ["finalized", false])]);
      const r = leerRecibo(recibo, tx);
      const firme = deRed(campo(final, "number"));
      if (!r || firme === null || r.bloque > firme) return null;
      const avisos = r.registros.filter((x) => x.address.toLowerCase() === DOLAR.toLowerCase()).map((x) => ({ que: x.topics[0]?.toLowerCase() ?? "", temas: x.topics.slice(1).map((t) => t.toLowerCase()), datos: x.data.toLowerCase() }));
      return { bloque: r.bloque, bueno: r.bueno, avisos };
    });
    const igual = (x: unknown): string => JSON.stringify(x);
    return dichos.find((d) => dichos.filter((x) => igual(x) === igual(d)).length >= DOS) ?? null;
  }
}

/**
 * Si esos avisos, de una misma transacción, prueban ese pago: el del número usado por esa cuenta, y el de ese monto de la cuenta al destino. El
 * número usado solo no alcanza: también figura usado si se canceló.
 */
export function pruebanElPago(avisos: readonly Aviso[], p: { cuenta: string; destino: string; monto: number; numero: string }): boolean {
  const usado = avisos.some((a) => a.que === AVISO_USADO && a.temas[0] === relleno(p.cuenta) && a.temas[1] === p.numero.toLowerCase());
  const movio = avisos.some((a) => a.que === AVISO_MOVIO && a.temas[0] === relleno(p.cuenta) && a.temas[1] === relleno(p.destino) && esHex(a.datos) && a.datos.length === 66 && BigInt(a.datos) === BigInt(p.monto));
  return usado && movio;
}

/**
 * Lo que la venta de packs mira en la red donde cobra (`redes-cobro.ts`; sin decirla, Polygon, la del QR), por servidores públicos y sin ninguna llave. Ninguno manda solo: lo que da o quita algo pide que lo
 * digan **dos servidores distintos**. Lo que no se sabe es null o `no-se-sabe`, nunca un no.
 *
 *  - `saldos` pregunta a uno solo por muchas cuentas a la vez. Dice nada más que algo cambió y que hay que mirar.
 *  - `entradas` lee los avisos de cada pago que llegó, uno por uno. Con eso se decide, nunca con cuánto subió el saldo: entre dos miradas
 *    pueden entrar dos pagos, o entrar uno y salir.
 *  - `saldosFirmes` es lo que decide en los depósitos: cuánto hay en muchas cuentas, con dos que digan lo mismo.
 *  - `vale`, `usado` y `probar` son preguntas comunes: no mandan nada ni abren ninguna cuenta.
 *  - `firme` es la única que sirve para dar algo por cobrado: la transacción en un bloque que ya no se deshace, o con la espera que pide su red, y
 *    con sus avisos.
 */
import { aHex, deHex, juntar, palabra } from "../../../../src/cuenta-para-pagar/abi";
import { llamadaDeUsado, llamadaDeVale } from "../../../../src/cuenta-para-pagar/autorizacion";
import { llamadaDeAbrir } from "../../../../src/cuenta-para-pagar/direccion";
import { AVISO_MOVIO, AVISO_USADO, FABRICA, LLAMADAS, VARIAS } from "../../../../src/cuenta-para-pagar/red";
import { leerRecibo } from "../../../puente/src/origen";
import { esHex } from "../../../puente/src/octetos";
import { type Pedir, preguntar } from "../../../puente/src/rpc";
import { llamadaDeEsDuena } from "./fondo";
import { COBROS, type Firmeza, type RedDelCobro } from "./redes-cobro";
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
/** De a cuántos bloques se leen los avisos. Cada servidor acepta lo suyo: al que no quiso se le pide menos, hasta lo que aceptan todos. */
const TRAMO = 5_000;
const TRAMO_MINIMO = 100;
/** Cuántos pedazos como mucho por vuelta y por servidor. Lo que falte sigue en la que viene. */
const PEDAZOS = 30;
/** Cuántas cuentas entran en una pregunta. */
export const CUENTAS_POR_PREGUNTA = 100;
/** AuthorizationCanceled(address,bytes32): su dueña canceló ese número, y no se movió nada. */
export const AVISO_CANCELADO = "0x1cdd46ff242716cdaa72d159d339a485b3438398348d68f09d7c8c0a59353d81";
/** getChainId() y getCurrentBlockTimestamp() de Multicall3. */
const QUE_RED = "3408e470";
const QUE_HORA = "0f28c97d";

const relleno = (x: string): string => `0x${x.slice(2).toLowerCase().padStart(64, "0")}`;
const aNumero = (b: Uint8Array): number => Number(BigInt(b.length ? aHex(b) : "0x0"));
const deRed = (x: unknown): number | null => (typeof x === "string" && /^0x[0-9a-fA-F]{1,13}$/.test(x) ? Number(x) : null);
const campo = (x: unknown, nombre: string): unknown => (x && typeof x === "object" ? (x as Record<string, unknown>)[nombre] : undefined);

/** Las entradas de una lista de avisos, o null si algo no tiene su forma. */
function entradasDe(x: unknown, cuentas: ReadonlySet<string>, dolar: string): Entrada[] | null {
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
    if (de.toLowerCase() !== dolar.toLowerCase() || String(temas[0]).toLowerCase() !== AVISO_MOVIO || !cuentas.has(cuenta)) return null;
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

  readonly fila: RedDelCobro;
  private readonly rpc: readonly string[];

  constructor(private readonly o: { pedir: Pedir; reloj: () => number; desde: string; red?: RedDelCobro; rpc?: readonly string[] }) {
    this.fila = o.red ?? COBROS.polygon;
    this.rpc = o.rpc ?? this.fila.rpc;
  }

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

  /** El saldo de esas cuentas según un servidor, y en qué bloque. Null si no contestó, si es de otra red o si se quedó atrás. */
  private async saldosDe(url: string, cuentas: readonly string[]): Promise<{ bloque: number; suyos: number[] } | null> {
    const deVarias = (x: string): Llamada => ({ a: VARIAS, datos: deHex(x) });
    const r = await this.varias(url, [deVarias(LLAMADAS.bloque), deVarias(QUE_RED), deVarias(QUE_HORA), ...cuentas.map((c) => ({ a: this.fila.dolar, datos: juntar(deHex(LLAMADAS.saldo), palabra(c)) }))]);
    if (!r?.every((x) => x.bien && x.datos.length === 32)) return null;
    const [bloque, red, hora, ...suyos] = r.map((x) => aNumero(x.datos)) as [number, number, number, ...number[]];
    return red === this.fila.numero && Math.abs(this.o.reloj() - hora * 1_000) <= this.fila.alDiaMs ? { bloque, suyos } : null;
  }

  /** El saldo de cada cuenta, en una sola pregunta al primero que conteste y esté al día. Null si no contestó ninguno. */
  async saldos(cuentas: readonly string[]): Promise<{ bloque: number; saldos: Map<string, number> } | null> {
    const unas = cuentas.slice(0, CUENTAS_POR_PREGUNTA);
    // Cada vuelta empieza por otro: uno clavado no esconde los pagos para siempre.
    const primero = this.turno++;
    for (let i = 0; i < this.rpc.length; i++) {
      const d = await this.saldosDe(this.rpc[(primero + i) % this.rpc.length] as string, unas);
      if (d) return { bloque: d.bloque, saldos: new Map(unas.map((c, k) => [c, d.suyos[k] as number])) };
    }
    return null;
  }

  /**
   * El saldo de cada cuenta con dos servidores que digan lo mismo. La que no lo tiene no está. `desde`: el bloque de lo último que salió de esa
   * cuenta. Uno que va más atrás todavía la vería llena, y no cuenta para esa.
   */
  async saldosFirmes(cuentas: ReadonlyArray<{ cuenta: string; desde: number }>): Promise<{ bloque: number; saldos: Map<string, number> }> {
    const salen = new Map<string, number>();
    let bloque = 0;
    for (let i = 0; i < cuentas.length; i += CUENTAS_POR_PREGUNTA) {
      const unas = cuentas.slice(i, i + CUENTAS_POR_PREGUNTA);
      const dichos = await this.cada((u) => this.saldosDe(u, unas.map((c) => c.cuenta)));
      bloque = Math.max(bloque, dichos.map((d) => d.bloque).sort((a, b) => b - a)[DOS - 1] ?? 0);
      for (const [k, c] of unas.entries()) {
        const suyos = dichos.filter((d) => d.bloque >= c.desde).map((d) => d.suyos[k] as number);
        const acordados = suyos.filter((x) => suyos.filter((y) => y === x).length >= DOS);
        // Dos atrasados también se ponen de acuerdo: entre dos acuerdos vale el que ve más plata.
        if (acordados.length) salen.set(c.cuenta, Math.max(...acordados));
      }
    }
    return { bloque, saldos: salen };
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
  async vale(duenos: readonly string[], cuenta: string, que: Uint8Array, firma: string, cual = 0): Promise<Dicho> {
    const pregunta = [
      { a: FABRICA, datos: llamadaDeAbrir(duenos, cual) },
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
        const r = (await this.varias(u, [{ a: this.fila.dolar, datos: llamadaDeUsado(cuenta, numero) }]))?.[0];
        return r?.bien && r.datos.length === 32 ? aNumero(r.datos) === 1 : null;
      }),
    );
  }

  /** Cuáles de esos números ya se usaron, según dos servidores. Los que no se saben no están. */
  async usados(pagos: ReadonlyArray<{ cuenta: string; numero: string }>): Promise<Set<string>> {
    const salen = new Set<string>();
    for (let i = 0; i < pagos.length; i += CUENTAS_POR_PREGUNTA) {
      const unos = pagos.slice(i, i + CUENTAS_POR_PREGUNTA);
      const dichos = await this.cada((u) => this.varias(u, unos.map((p) => ({ a: this.fila.dolar, datos: llamadaDeUsado(p.cuenta, p.numero) }))));
      for (const [k, p] of unos.entries()) if (dichos.filter((d) => d[k]?.bien === true && d[k].datos.length === 32 && aNumero(d[k].datos) === 1).length >= DOS) salen.add(p.numero);
    }
    return salen;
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

  /** Lo mismo con una que va derecho a otra cuenta y hace todo o nada, como sale. */
  async probarEntera(x: Llamada): Promise<Dicho> {
    const dichos = await this.cada(async (u) => {
      const r = await preguntar(this.o.pedir, u, "eth_call", [{ from: this.o.desde, to: x.a, data: aHex(x.datos) }, "latest"]);
      // Un servidor que contesta otra cosa (está lleno, no atiende eso) no dice que no pasaría.
      return r.bien ? true : r.codigo === 3 || /revert/i.test(r.texto) ? false : null;
    });
    return this.acuerdo(dichos);
  }

  /** Si esa cuenta nuestra ya está abierta: abierta, dice que quien cobra es su dueña. */
  async abierta(cuenta: string): Promise<Dicho> {
    return this.acuerdo(
      await this.cada(async (u) => {
        const r = (await this.varias(u, [{ a: cuenta, datos: llamadaDeEsDuena(this.o.desde) }]))?.[0];
        return r ? r.bien && r.datos.length === 32 && aNumero(r.datos) === 1 : null;
      }),
    );
  }

  /** El saldo de una cuenta, con dos que digan lo mismo. */
  async saldoFirme(cuenta: string): Promise<number | null> {
    const dichos = await this.cada(async (u) => {
      const r = (await this.varias(u, [{ a: this.fila.dolar, datos: juntar(deHex(LLAMADAS.saldo), palabra(cuenta)) }]))?.[0];
      return r?.bien && r.datos.length === 32 ? aNumero(r.datos) : null;
    });
    // Dos atrasados también se ponen de acuerdo: entre dos acuerdos vale el que ve más plata.
    const acordados = dichos.filter((d) => dichos.filter((x) => x === d).length >= DOS);
    return acordados.length ? Math.max(...acordados) : null;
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
    const filtro = { address: this.fila.dolar.toLowerCase(), topics: [AVISO_MOVIO, null, [...mias].map(relleno)] };
    const dichos = await this.cada(async (u) => {
      const punta = deRed(await this.dice(u, "eth_blockNumber", []));
      if (punta === null) return null;
      const r = punta < desde ? { hasta: punta, avisos: [] } : await this.avisos(u, filtro, desde, punta);
      const entradas = r && entradasDe(r.avisos, mias, this.fila.dolar);
      return r && entradas ? { hasta: r.hasta, punta, entradas } : null;
    });
    if (dichos.length < DOS) return null;
    const segundo = (xs: number[]): number => xs.sort((a, b) => b - a)[DOS - 1] as number;
    const clave = (e: Entrada): string => `${e.tx}|${e.lugar}|${e.cuenta}|${e.de}|${e.monto}|${e.bloque}`;
    const votos = new Map<string, { e: Entrada; n: number }>();
    for (const d of dichos) for (const e of d.entradas) votos.set(clave(e), { e, n: (votos.get(clave(e))?.n ?? 0) + 1 });
    const punta = segundo(dichos.map((d) => d.punta));
    let hasta = segundo(dichos.map((d) => d.hasta));
    const espera = Math.ceil(this.fila.esperaMs / this.fila.bloqueMs);
    // Lo que vio uno solo puede ser cierto y que los otros vengan atrás: no se pasa de largo.
    for (const { e, n } of votos.values()) if (n < DOS && e.bloque > punta - espera) hasta = Math.min(hasta, e.bloque - 1);
    return { hasta: Math.max(hasta, desde - 1), punta, entradas: [...votos.values()].filter((v) => v.n >= DOS).map((v) => v.e).sort((a, b) => a.bloque - b.bloque || a.lugar - b.lugar) };
  }

  /** En qué transacción se usó ese número, desde ese bloque. Null si no se encontró. `aviso`: o dónde se canceló. */
  async dondeSeUso(cuenta: string, numero: string, desde: number, aviso: string = AVISO_USADO): Promise<string | null> {
    const filtro = { address: this.fila.dolar.toLowerCase(), topics: [aviso, relleno(cuenta), numero] };
    const dichos = await this.cada(async (u) => {
      const punta = deRed(await this.dice(u, "eth_blockNumber", []));
      const r = punta === null ? null : await this.avisos(u, filtro, desde, punta);
      const tx = r && campo(r.avisos[0], "transactionHash");
      return typeof tx === "string" && /^0x[0-9a-fA-F]{64}$/.test(tx) ? tx.toLowerCase() : null;
    });
    // Alcanza con uno: si es cierto lo dice `firme`, que pide dos.
    return dichos[0] ?? null;
  }

  /** Si ese recibo ya tiene la espera que se pide, según el mismo servidor. */
  private async alcanza(u: string, recibo: unknown, bloque: number, firmeza: Firmeza): Promise<boolean> {
    if (firmeza.que !== "segundos") {
      const tope = deRed(campo(await this.dice(u, "eth_getBlockByNumber", [firmeza.que === "firme" ? "finalized" : "safe", false]), "number"));
      return tope !== null && bloque <= tope;
    }
    const [suyo, ultimo] = await Promise.all([this.dice(u, "eth_getBlockByNumber", [`0x${bloque.toString(16)}`, false]), this.dice(u, "eth_getBlockByNumber", ["latest", false])]);
    const [desde, ahora] = [deRed(campo(suyo, "timestamp")), deRed(campo(ultimo, "timestamp"))];
    // El recibo tiene que ser del bloque que hoy está en ese lugar: uno de un bloque que se deshizo no cuenta.
    const mismo = typeof campo(suyo, "hash") === "string" && campo(suyo, "hash") === campo(recibo, "blockHash");
    return mismo && desde !== null && ahora !== null && ahora - desde >= firmeza.cuantos;
  }

  /**
   * Una transacción en un bloque que ya no se deshace, con los avisos del dólar que dejó. Lo tienen que decir dos servidores, cada uno con su
   * recibo y su último bloque firme, y con los mismos avisos. Null si todavía no, o si no se sabe. `firmeza`: con cuánta espera alcanza.
   */
  async firme(tx: string, firmeza: Firmeza = { que: "firme" }): Promise<{ bloque: number; bueno: boolean; avisos: Aviso[] } | null> {
    const dichos = await this.cada(async (u) => {
      const recibo = await this.dice(u, "eth_getTransactionReceipt", [tx]);
      const r = leerRecibo(recibo, tx);
      if (!r || !(await this.alcanza(u, recibo, r.bloque, firmeza))) return null;
      const avisos = r.registros.filter((x) => x.address.toLowerCase() === this.fila.dolar.toLowerCase()).map((x) => ({ que: x.topics[0]?.toLowerCase() ?? "", temas: x.topics.slice(1).map((t) => t.toLowerCase()), datos: x.data.toLowerCase() }));
      return { bloque: r.bloque, bueno: r.bueno, avisos };
    });
    const igual = (x: unknown): string => JSON.stringify(x);
    return dichos.find((d) => dichos.filter((x) => igual(x) === igual(d)).length >= DOS) ?? null;
  }
}

/** Si en esa transacción se movió ese monto de una cuenta a la otra. */
export const seMovio = (avisos: readonly Aviso[], de: string, a: string, monto: number): boolean =>
  avisos.some((x) => x.que === AVISO_MOVIO && x.temas[0] === relleno(de) && x.temas[1] === relleno(a) && esHex(x.datos) && x.datos.length === 66 && BigInt(x.datos) === BigInt(monto));

/**
 * Si esos avisos, de una misma transacción, prueban ese pago: el del número usado por esa cuenta, y el de ese monto de la cuenta al destino. El
 * número usado solo no alcanza: también figura usado si se canceló.
 */
export function pruebanElPago(avisos: readonly Aviso[], p: { cuenta: string; destino: string; monto: number; numero: string }): boolean {
  const usado = avisos.some((a) => a.que === AVISO_USADO && a.temas[0] === relleno(p.cuenta) && a.temas[1] === p.numero.toLowerCase());
  return usado && seMovio(avisos, p.cuenta, p.destino, p.monto);
}

/**
 * La red de mentira para las pruebas de la venta de packs: los servidores de una red (sin decirla, Polygon), con saldos, avisos, turnos y bloques que
 * quedan firmes un rato después. La cuenta de quien compra comprueba la huella **de verdad**, con WebCrypto, y el dólar hace cumplir lo suyo: el
 * número que no se repite, la fecha, el saldo y la firma. Un cobro mal armado acá no mueve nada.
 *
 * Cada servidor se puede romper por separado (`servidores`). No toca la red y no entra en el Worker.
 */
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { aHex, deHex, juntar, palabra, resumen } from "../../../../src/cuenta-para-pagar/abi";
import { desafioPara, resumenDelPago } from "../../../../src/cuenta-para-pagar/autorizacion";
import { AVISO_MOVIO, AVISO_USADO, FABRICA, INICIO, LLAMADAS, VARIAS } from "../../../../src/cuenta-para-pagar/red";
import { leerSobre } from "../../../puente/src/lector";
import { ES_DUENA, JUNTAS_O_NADA, MANDAR } from "./fondo";
import { COBROS, type RedDelCobro } from "./redes-cobro";

export const SERVIDORES = COBROS.polygon.rpc;
/** Lo que hace falta saber de una red para imitarla. */
export type RedImitada = Pick<RedDelCobro, "clave" | "numero" | "dolar" | "rpc" | "bloqueMs">;
/** El código de la fábrica de mentira. */
export const CODIGO = "0x60006000";
const BASE = 80_000_000;
const GWEI = 10n ** 9n;
const AFUERA = `0x${"3".repeat(40)}`;
const bajo = (x: string): string => x.toLowerCase();
const relleno = (x: string): string => `0x${x.slice(2).toLowerCase().padStart(64, "0")}`;
const hexDe = (n: number | bigint): string => `0x${BigInt(n).toString(16)}`;

interface Registro {
  address: string;
  topics: string[];
  data: string;
}
interface EnBloque {
  hash: string;
  bloque: number;
  bueno: boolean;
  registros: Array<Registro & { logIndex: number }>;
  turno: number | null;
  de: string | null;
  /** Cuándo entró, y cómo estaba todo antes. */
  ms: number;
  antes: Estado | null;
}
interface Estado {
  saldos: Map<string, bigint>;
  abiertas: Set<string>;
  usados: Map<string, "usado" | "cancelado">;
}
type Resultado = { bien: boolean; datos: Uint8Array; registros: Registro[] };

/** Lee palabras de 32 bytes de los datos de una llamada. */
class Lee {
  constructor(private readonly b: Uint8Array) {}
  n = (i: number): number => Number(BigInt(aHex(this.b.slice(i, i + 32))));
  b32 = (i: number): Uint8Array => this.b.slice(i, i + 32);
  cuenta = (i: number): string => aHex(this.b.slice(i + 12, i + 32));
  trozo = (i: number): Uint8Array => this.b.slice(i + 32, i + 32 + this.n(i));
  desde = (i: number): Lee => new Lee(this.b.slice(i));
}

const ORDEN = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
const sha = async (b: Uint8Array): Promise<Uint8Array> => new Uint8Array(await crypto.subtle.digest("SHA-256", Uint8Array.from(b)));

/** Lo que comprueba la cuenta: que una de sus huellas firmó ese resumen. */
async function laCuentaAcepta(cuenta: string, duenos: readonly string[], que: Uint8Array, firma: Uint8Array, red: RedImitada["clave"]): Promise<boolean> {
  try {
    const s = new Lee(firma).desde(32);
    const dueno = duenos[s.n(0)];
    const a = new Lee(s.trozo(s.n(32))).desde(32);
    if (dueno === undefined) return false;
    const [autenticador, cliente] = [a.trozo(a.n(0)), a.trozo(a.n(32))];
    const texto = new TextDecoder().decode(cliente);
    const [desafio, tipo] = [a.n(64), a.n(96)];
    const esperado = btoa(String.fromCharCode(...desafioPara(cuenta, que, red))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    if (!texto.slice(tipo).startsWith('"type":"webauthn.get"') || !texto.slice(desafio).startsWith(`"challenge":"${esperado}"`)) return false;
    const [r, x] = [a.b32(128), a.b32(160)];
    if (((autenticador[32] ?? 0) & 1) === 0 || BigInt(aHex(x)) > ORDEN / 2n) return false;
    const llave = await crypto.subtle.importKey("raw", Uint8Array.from([4, ...deHex(dueno)]), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    return await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, llave, Uint8Array.from(juntar(r, x)), Uint8Array.from(juntar(autenticador, await sha(cliente))));
  } catch {
    return false;
  }
}

/** De quién es una firma común, de las de una llave: la de la cuenta que cobra, cuando pone algo. */
function deQuienEs(que: Uint8Array, firma: Uint8Array): string | null {
  if (firma.length !== 65) return null;
  try {
    const f = new secp256k1.Signature(BigInt(aHex(firma.slice(0, 32))), BigInt(aHex(firma.slice(32, 64))), (firma[64] as number) - 27);
    return aHex(resumen(f.recoverPublicKey(que).toBytes(false).slice(1)).slice(12));
  } catch {
    return null;
  }
}

export type Servidor = "bien" | "mudo" | { cambia: (metodo: string, parametros: unknown[], resultado: unknown) => unknown };

export class MundoPolygon {
  private estado: Estado = { saldos: new Map(), abiertas: new Set(), usados: new Map() };
  private readonly duenos = new Map<string, string[]>();
  readonly cadena: EnBloque[] = [];
  /** Las que se mandaron y todavía no entraron. */
  readonly espera: Array<{ hash: string; cruda: string; turno: number; tope: bigint }> = [];
  /** Cuántas transacciones, desde la próxima, se quedan esperando sin entrar. */
  noEntran = 0;
  /** La red deshace entera la próxima que entre. */
  deshace = false;
  fondos = 20n * 10n ** 18n;
  /** Cuántos bloques tarda en quedar firme uno, y en estar seguro. */
  firmeza: number;
  segura: number;
  /** El precio base del gas, en la unidad chica. */
  gas: bigint;
  propina: bigint;
  /** Otros dólares que hay en esta red, por contrato y cuenta. */
  private readonly otros = new Map<string, bigint>();
  readonly servidores = new Map<string, Servidor>();
  readonly preguntas: Array<{ url: string; metodo: string }> = [];
  /** Los turnos que gastó la cuenta que cobra. */
  turno = 7;
  /** Los turnos de otras cuentas que también mandan transacciones: quien paga, en el ensayo. */
  readonly otrosTurnos = new Map<string, number>();
  private n = 0;
  /** Un bloque que alguien ya vio no cambia más: lo que pasa después va en el que sigue. */
  private visto = 0;
  private demas = 0;

  constructor(
    private readonly reloj: () => number,
    private readonly inicio = reloj(),
    readonly red: RedImitada = COBROS.polygon,
  ) {
    const enBase = red.bloqueMs < 1_000;
    this.firmeza = enBase ? 5_000 : 2;
    this.segura = enBase ? 400 : 2;
    this.gas = enBase ? GWEI / 200n : 250n * GWEI;
    this.propina = enBase ? GWEI / 1_000n : 30n * GWEI;
  }

  bloque(): number {
    return BASE + this.demas + Math.floor((this.reloj() - this.inicio) / this.red.bloqueMs);
  }
  saldo(cuenta: string): bigint {
    return this.estado.saldos.get(bajo(cuenta)) ?? 0n;
  }
  romper(cuantos: number, como: Servidor): void {
    for (const u of this.red.rpc.slice(0, cuantos)) this.servidores.set(u, como);
  }
  arreglar(): void {
    this.servidores.clear();
  }
  cuantas(metodo: string): number {
    return this.preguntas.filter((p) => p.metodo === metodo).length;
  }

  private enUnBloque(registros: readonly Registro[], mas: Partial<EnBloque> = {}): EnBloque {
    if (this.visto >= this.bloque()) this.demas++;
    const bloque = this.bloque();
    const antes = this.cadena.filter((t) => t.bloque === bloque).reduce((k, t) => k + t.registros.length, 0);
    const t: EnBloque = { hash: aHex(resumen(`tx ${++this.n}`)), bloque, bueno: true, turno: null, de: null, ms: this.reloj(), antes: null, ...mas, registros: registros.map((r, i) => ({ ...r, logIndex: antes + i })) };
    this.cadena.push(t);
    return t;
  }
  private movio(de: string, a: string, monto: bigint): Registro {
    return { address: bajo(this.red.dolar), topics: [AVISO_MOVIO, relleno(de), relleno(a)], data: aHex(palabra(monto)) };
  }
  private sumar(e: Estado, cuenta: string, monto: bigint): void {
    e.saldos.set(bajo(cuenta), (e.saldos.get(bajo(cuenta)) ?? 0n) + monto);
  }

  /** Llegan dólares a una cuenta: los del proveedor, o de cualquier lado. En millonésimas. */
  entrar(cuenta: string, monto: number, de = `0x${"4".repeat(40)}`): string {
    this.sumar(this.estado, cuenta, BigInt(monto));
    return this.enUnBloque([this.movio(de, cuenta, BigInt(monto))]).hash;
  }
  /** Llega otra moneda de esta red, con los decimales que tenga. */
  entrarOtra(contrato: string, cuenta: string, monto: bigint): void {
    const clave = `${bajo(contrato)}|${bajo(cuenta)}`;
    this.otros.set(clave, (this.otros.get(clave) ?? 0n) + monto);
  }
  /** El bloque de la última que mandó la cuenta que cobra se deshace: nada de eso pasó. */
  seDeshace(hash: string): void {
    const i = this.cadena.findIndex((t) => t.hash === hash);
    const t = this.cadena[i];
    if (!t?.antes || i !== this.cadena.length - 1) throw new Error("solo la última");
    this.estado = t.antes;
    this.turno = t.turno as number;
    this.cadena.pop();
    this.deshechos++;
  }
  private deshechos = 0;
  /** El bloque se deshace y la misma vuelve a entrar en otro, pero esta vez el pago de adentro falla: figura bien y no movió nada. */
  vuelveSinMover(hash: string): void {
    const t = this.cadena.at(-1);
    this.seDeshace(hash);
    this.turno = (t?.turno as number) + 1;
    this.enUnBloque([], { hash, turno: t?.turno ?? null, de: t?.de ?? null });
  }
  /** Su dueña los manda a otro lado, por fuera de Tinkazo. */
  vaciar(cuenta: string): void {
    const monto = this.saldo(cuenta);
    this.sumar(this.estado, cuenta, -monto);
    this.enUnBloque([this.movio(cuenta, AFUERA, monto)]);
  }
  /** Su dueña canceló ese número: figura usado y no se movió nada. */
  cancelar(cuenta: string, numero: string): void {
    this.estado.usados.set(`${bajo(cuenta)}|${numero}`, "cancelado");
    this.enUnBloque([{ address: bajo(this.red.dolar), topics: [aHex(resumen("AuthorizationCanceled(address,bytes32)")), relleno(cuenta), numero], data: "0x" }]);
  }
  /** Cualquiera manda lo que ya está firmado. */
  mandaOtro(cruda: string): Promise<string> {
    const t = leerSobre(cruda);
    return this.mandaEsto(t.a, t.datos);
  }
  /** Cualquiera arma una suya con lo que vio. */
  async mandaEsto(a: string, datos: Uint8Array): Promise<string> {
    const rs = await this.ejecuta(a, `0x${"7".repeat(40)}`, datos, this.estado);
    return this.enUnBloque(rs.flatMap((r) => r.registros)).hash;
  }
  /** Alguien usa la llave de la cuenta que cobra para otra cosa. */
  robanElTurno(de: string): void {
    this.turno++;
    this.espera.length = 0;
    this.enUnBloque([], { turno: this.turno - 1, de: bajo(de) });
  }

  // ---------- lo que hacen los contratos ----------

  /** `quien`: qué contrato hace la llamada. */
  private async una(a: string, datos: Uint8Array, e: Estado, quien = bajo(VARIAS)): Promise<Resultado> {
    const que = aHex(datos.slice(0, 4)).slice(2);
    const d = new Lee(datos.slice(4));
    const bien = (x: Uint8Array, registros: Registro[] = []): Resultado => ({ bien: true, datos: x, registros });
    const mal: Resultado = { bien: false, datos: new Uint8Array(0), registros: [] };
    if (a === bajo(VARIAS)) {
      if (que === LLAMADAS.bloque) return bien(palabra(this.bloque()));
      if (que === "3408e470") return bien(palabra(this.red.numero));
      if (que === "0f28c97d") return bien(palabra(Math.floor(this.reloj() / 1_000)));
      return mal;
    }
    if (a === bajo(FABRICA) && que === LLAMADAS.abrir) {
      const lista = d.desde(d.n(0));
      const duenos = Array.from({ length: lista.n(0) }, (_, i) => aHex(lista.trozo(32 + lista.n(32 + 32 * i))));
      // Como la fábrica: la dirección sale de lo que le mandan, sea la dueña una huella u otra cuenta.
      const cuenta = aHex(resumen(juntar(Uint8Array.of(0xff), deHex(FABRICA), resumen(datos.slice(4)), deHex(INICIO))).slice(12));
      this.duenos.set(cuenta, duenos);
      e.abiertas.add(cuenta);
      return bien(palabra(cuenta));
    }
    if (a === bajo(FABRICA) && que === aHex(resumen("initCodeHash()")).slice(2, 10)) return bien(deHex(INICIO));
    if (e.abiertas.has(a) && que === ES_DUENA) return bien(palabra(this.esDuena(a, d.cuenta(0)) ? 1 : 0));
    if (e.abiertas.has(a) && que === LLAMADAS.vale) return (await laCuentaAcepta(a, this.duenos.get(a) ?? [], d.b32(0), d.trozo(d.n(32)), this.red.clave)) ? bien(juntar(deHex(LLAMADAS.vale), new Uint8Array(28))) : bien(juntar(deHex("ffffffff"), new Uint8Array(28)));
    if (a !== bajo(this.red.dolar)) return que === LLAMADAS.saldo ? bien(palabra(this.otros.get(`${a}|${d.cuenta(0)}`) ?? 0n)) : bien(new Uint8Array(0));
    if (que === LLAMADAS.saldo) return bien(palabra(e.saldos.get(d.cuenta(0)) ?? 0n));
    if (que === LLAMADAS.usado) return bien(palabra(e.usados.has(`${d.cuenta(0)}|${aHex(d.b32(32))}`) ? 1 : 0));
    if (que === MANDAR) {
      const [destino, monto] = [d.cuenta(0), BigInt(d.n(32))];
      if ((e.saldos.get(quien) ?? 0n) < monto) return mal;
      this.sumar(e, quien, -monto);
      this.sumar(e, destino, monto);
      return bien(palabra(1), [this.movio(quien, destino, monto)]);
    }
    if (que !== LLAMADAS.cobrar) return mal;
    const pago = { cuenta: d.cuenta(0), destino: d.cuenta(32), monto: d.n(64), hasta: d.n(128), numero: aHex(d.b32(160)) };
    const clave = `${pago.cuenta}|${pago.numero}`;
    if (d.n(96) !== 0 || pago.hasta <= this.reloj() / 1_000 || e.usados.has(clave) || (e.saldos.get(pago.cuenta) ?? 0n) < BigInt(pago.monto)) return mal;
    const [que2, firma] = [resumenDelPago({ ...pago, red: this.red.clave }), d.trozo(d.n(192))];
    const vale = e.abiertas.has(pago.cuenta) ? await laCuentaAcepta(pago.cuenta, this.duenos.get(pago.cuenta) ?? [], que2, firma, this.red.clave) : deQuienEs(que2, firma) === pago.cuenta;
    if (!vale) return mal;
    e.usados.set(clave, "usado");
    this.sumar(e, pago.cuenta, -BigInt(pago.monto));
    this.sumar(e, pago.destino, BigInt(pago.monto));
    return bien(new Uint8Array(0), [{ address: bajo(this.red.dolar), topics: [AVISO_USADO, relleno(pago.cuenta), pago.numero], data: "0x" }, this.movio(pago.cuenta, pago.destino, BigInt(pago.monto))]);
  }

  private esDuena(cuenta: string, quien: string): boolean {
    return (this.duenos.get(cuenta) ?? []).includes(relleno(quien));
  }

  /** Lo que hace una transacción de `de` que va a `a`. Lanza si se desharía entera. */
  private async ejecuta(a: string, de: string, datos: Uint8Array, e: Estado): Promise<Resultado[]> {
    const donde = bajo(a);
    if (donde === bajo(VARIAS)) return this.varias(datos, e);
    if (donde === bajo(FABRICA)) return [await this.una(donde, datos, e, bajo(de))];
    // A una cuenta que no existe se le puede mandar cualquier cosa: entra bien, y no pasa nada.
    if (!e.abiertas.has(donde)) return [];
    if (!this.esDuena(donde, de) || aHex(datos.slice(0, 4)) !== `0x${JUNTAS_O_NADA}`) throw new Error("execution reverted");
    const d = new Lee(datos.slice(4));
    const lista = d.desde(d.n(0));
    const salen: Resultado[] = [];
    for (let i = 0; i < lista.n(0); i++) {
      const c = lista.desde(32 + lista.n(32 + 32 * i));
      const r = await this.una(c.cuenta(0), c.trozo(c.n(64)), e, donde);
      if (!r.bien || c.n(32) !== 0) throw new Error("execution reverted");
      salen.push(r);
    }
    return salen;
  }

  private async varias(datos: Uint8Array, e: Estado): Promise<Resultado[]> {
    if (aHex(datos.slice(0, 4)) !== `0x${LLAMADAS.juntas}`) throw new Error("no es aggregate3");
    const d = new Lee(datos.slice(4));
    const lista = d.desde(d.n(0));
    const salen: Resultado[] = [];
    for (let i = 0; i < lista.n(0); i++) {
      const c = lista.desde(32 + lista.n(32 + 32 * i));
      const r = await this.una(c.cuenta(0), c.trozo(c.n(64)), e);
      if (!r.bien && c.n(32) !== 1) throw new Error("revert");
      salen.push(r);
    }
    return salen;
  }

  private copia(): Estado {
    return { saldos: new Map(this.estado.saldos), abiertas: new Set(this.estado.abiertas), usados: new Map(this.estado.usados) };
  }

  // ---------- lo que contestan los servidores ----------

  private async manda(cruda: string): Promise<string> {
    const t = leerSobre(cruda);
    const turno = Number(t.nonce);
    const deOtro = this.otrosTurnos.get(t.firmante);
    if (deOtro !== undefined) {
      if (turno !== deOtro) throw new Error("nonce");
      this.otrosTurnos.set(t.firmante, turno + 1);
      const rs = await this.ejecuta(t.a, t.firmante, t.datos, this.estado);
      this.enUnBloque(rs.flatMap((r) => r.registros), { hash: t.numero });
      return t.numero;
    }
    if (this.espera.some((x) => x.hash === t.numero) || this.cadena.some((x) => x.hash === t.numero)) throw new Error("already known");
    if (turno < this.turno) throw new Error("nonce too low");
    const otra = this.espera.findIndex((x) => x.turno === turno);
    if (otra >= 0 && t.tope * 10n < (this.espera[otra] as { tope: bigint }).tope * 11n) throw new Error("replacement transaction underpriced");
    if (this.noEntran > 0) {
      this.noEntran--;
      this.espera.push({ hash: t.numero, cruda, turno, tope: t.tope });
      return t.numero;
    }
    await this.entra(cruda);
    return t.numero;
  }

  /** Esa transacción entra en un bloque. */
  async entra(cruda: string): Promise<void> {
    const t = leerSobre(cruda);
    this.espera.splice(0, this.espera.length, ...this.espera.filter((x) => x.turno !== Number(t.nonce)));
    this.turno = Number(t.nonce) + 1;
    const bueno = !this.deshace;
    this.deshace = false;
    const [e, antes] = [this.copia(), this.copia()];
    // Con una llamada que no puede fallar sola, la transacción entera se deshace: entra igual, y no hizo nada.
    const rs = bueno ? await this.ejecuta(t.a, t.firmante, t.datos, e).catch(() => null) : null;
    if (rs) this.estado = e;
    this.enUnBloque((rs ?? []).flatMap((r) => r.registros), { hash: t.numero, bueno: rs !== null, turno: Number(t.nonce), de: t.firmante, antes });
  }

  private unBloque(n: number): { number: string; hash: string; timestamp: string; baseFeePerGas: string } {
    const ms = this.cadena.find((t) => t.bloque === n)?.ms ?? this.reloj();
    return { number: hexDe(n), hash: aHex(resumen(`bloque ${n} ${this.deshechos}`)), timestamp: hexDe(Math.floor(ms / 1_000)), baseFeePerGas: hexDe(this.gas) };
  }

  private turnoFirme(): number {
    const sinFirmar = this.cadena.filter((t) => t.turno !== null && t.bloque > this.bloque() - this.firmeza).length;
    return this.turno - sinFirmar;
  }

  private async contesta(metodo: string, p: unknown[]): Promise<unknown> {
    const llamada = p[0] as { from?: string; to?: string; data?: string; fromBlock?: string; toBlock?: string; topics?: unknown[] };
    switch (metodo) {
      case "eth_chainId":
        return hexDe(this.red.numero);
      case "eth_blockNumber":
        return hexDe(this.bloque());
      case "eth_getBlockByNumber":
        return this.unBloque(p[0] === "finalized" ? this.bloque() - this.firmeza : p[0] === "safe" ? this.bloque() - this.segura : p[0] === "latest" ? this.bloque() : Number(p[0]));
      case "eth_maxPriorityFeePerGas":
        return hexDe(this.propina);
      case "eth_getBalance":
        return hexDe(this.fondos);
      case "eth_getTransactionCount":
        return hexDe(this.otrosTurnos.get(bajo(String(p[0]))) ?? (p[1] === "finalized" ? this.turnoFirme() : this.turno));
      case "eth_call": {
        if (bajo(String(llamada.to)) !== bajo(VARIAS)) {
          await this.ejecuta(String(llamada.to), String(llamada.from), deHex(String(llamada.data)), this.copia());
          return "0x";
        }
        const rs = await this.varias(deHex(String(llamada.data)), this.copia());
        const partes = rs.map((r) => juntar(palabra(r.bien ? 1 : 0), palabra(64), palabra(r.datos.length), r.datos, new Uint8Array((32 - (r.datos.length % 32)) % 32)));
        let donde = partes.length * 32;
        const inicios = partes.map((x) => {
          const i = palabra(donde);
          donde += x.length;
          return i;
        });
        return aHex(juntar(palabra(32), palabra(partes.length), ...inicios, ...partes));
      }
      case "eth_getCode":
        return CODIGO;
      case "eth_estimateGas":
        // Como los de verdad: si la transacción se desharía entera, no dicen cuánto cuesta.
        await this.ejecuta(String(llamada.to), String(llamada.from), deHex(String(llamada.data)), this.copia());
        return hexDe(150_000 + 120 * String(llamada.data).length);
      case "eth_getLogs": {
        const [desde, hasta] = [Number(llamada.fromBlock), Number(llamada.toBlock)];
        // Como los de verdad: ninguno deja pedir cualquier cosa de una vez.
        if (hasta - desde >= 10_000) throw new Error("block range too large");
        const van = (t: string, filtro: unknown): boolean => filtro === null || filtro === undefined || (Array.isArray(filtro) ? filtro.includes(t) : filtro === t);
        return this.cadena
          .filter((t) => t.bloque >= desde && t.bloque <= hasta)
          .flatMap((t) => t.registros.filter((r) => (llamada.topics ?? []).every((f, i) => van(r.topics[i] ?? "", f))).map((r) => ({ ...r, blockNumber: hexDe(t.bloque), transactionHash: t.hash, logIndex: hexDe(r.logIndex) })));
      }
      case "eth_getTransactionReceipt": {
        const t = this.cadena.find((x) => x.hash === p[0]);
        return t ? { transactionHash: t.hash, status: t.bueno ? "0x1" : "0x0", blockNumber: hexDe(t.bloque), blockHash: this.unBloque(t.bloque).hash, gasUsed: "0x5208", effectiveGasPrice: hexDe(this.gas + this.propina), logs: t.registros } : null;
      }
      case "eth_sendRawTransaction":
        return this.manda(String(p[0]));
      default:
        throw new Error(`no se atiende ${metodo}`);
    }
  }

  readonly fetch = async (url: string, init?: RequestInit): Promise<Response> => {
    const { method, params } = JSON.parse(String(init?.body)) as { method: string; params: unknown[] };
    this.preguntas.push({ url, metodo: method });
    this.visto = Math.max(this.visto, this.bloque());
    const como = this.servidores.get(url) ?? "bien";
    if (como === "mudo") throw new TypeError("sin red");
    let cuerpo: Record<string, unknown>;
    try {
      const result = await this.contesta(method, params);
      cuerpo = { result: como === "bien" ? result : como.cambia(method, params, result) };
    } catch (e) {
      cuerpo = { error: { code: -32000, message: e instanceof Error ? e.message : "error" } };
    }
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, ...cuerpo }), { headers: { "Content-Type": "application/json" } });
  };
}

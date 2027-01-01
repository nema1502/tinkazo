/**
 * Un mundo de mentira entero para las pruebas: la red de origen con su fila de espera y sus bloques, Circle, Stellar, el
 * reloj y el libro en un SQLite en memoria. Lee de verdad lo que firma el puente (con el lector y con el SDK de Stellar) y
 * hace lo que harían las redes, así una transacción mal armada acá no quema ni entrega nada.
 *
 * Se puede romper todo: cada llamada pasa por `hacer`, que sabe cortar la luz justo antes o justo después de cualquiera.
 * No entra en el Worker.
 */
import { Keypair, SorobanDataBuilder, StrKey, Transaction, TransactionBuilder } from "@stellar/stellar-sdk/base";
import { keccak_256 } from "@noble/hashes/sha3.js";
import { sqlDePrueba } from "../../patrocinio/src/sqlite-prueba";
import { type EntornoDelPuente, type Puente, leerPuente } from "./config";
import { FirmanteDeOrigen } from "./firma";
import { Libro } from "./libro";
import { type SobreLeido, leerSobre as leerSobreDeVerdad } from "./lector";
import { Maquina, type Paso } from "./maquina";
import { type Registro, cuentaDelAviso, nonceDelMensaje } from "./mensaje";
import { aHex, deHex, juntar } from "./octetos";
import { type Circle, type Comprobante, type Destino, type LlegadaSimulada, type LlegadaVista, type Mandado, type Origen, type Recibo, SinRespuesta, type Stellar } from "./puertos";
import { type ClaveDeRed, LLEGADAS, ORIGENES } from "./redes";

export const LLAVE_DE_PRUEBA = "07".repeat(32);
export const PAGADORA = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(8));
export const COBROS = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(9)).publicKey();
const ARC: ClaveDeRed = "arc-de-prueba";
export const CUENTA_DE_PASO = new FirmanteDeOrigen(LLAVE_DE_PRUEBA, ARC, COBROS, 1n).cuenta;

export const T0 = Date.UTC(2027, 0, 1, 12, 0, 0);
export const DOLARES = (n: number): bigint => BigInt(Math.round(n * 1e6));
const GWEI = 1_000_000_000n;

/** Las variables del servicio en la red de prueba, todas bien escritas. */
export const entornoDePrueba = (cambios: Partial<EntornoDelPuente> = {}): EntornoDelPuente => ({
  PUENTE: "1",
  RED: "testnet",
  PUENTE_DESTINO: COBROS,
  PUENTE_CUENTA: CUENTA_DE_PASO,
  PUENTE_PAGADORA: PAGADORA.publicKey(),
  PUENTE_LLAVE_ORIGEN: LLAVE_DE_PRUEBA,
  PUENTE_LLAVE_LLEGADA: PAGADORA.secret(),
  ...cambios,
});

/** Averiguar quién firmó es lo más caro de estas pruebas, y los cortes repiten siempre las mismas transacciones. */
const leidos = new Map<string, SobreLeido>();
function leerSobre(cruda: string): SobreLeido {
  const t = leidos.get(cruda) ?? leerSobreDeVerdad(cruda);
  leidos.set(cruda, t);
  return t;
}

export class CorteDeLuz extends Error {}

const palabra = (n: bigint | number): Uint8Array => deHex(BigInt(n).toString(16).padStart(64, "0"));
const palabraDe = (d: string): Uint8Array => deHex(d.slice(2).padStart(64, "0"));
const contrato = (c: string): Uint8Array => Uint8Array.from(StrKey.decodeContract(c));
const u32 = (n: number): Uint8Array => palabra(n).slice(28);

export interface DatosDelMensaje {
  origen: number;
  destino: number;
  nonce: Uint8Array;
  mensajero: string;
  atiende: string;
  llama: Uint8Array;
  moneda: string;
  recibe: Uint8Array;
  monto: bigint;
  cuenta: string;
  aviso: Uint8Array;
  firmezaPedida?: number;
  firmeza?: number;
  comisionMaxima?: bigint;
  comision?: bigint;
  vence?: bigint;
}

/** El mensaje como lo arma Circle. Las pruebas lo comparan, byte por byte, con los de la red de prueba. */
export function armarMensaje(m: DatosDelMensaje): string {
  return aHex(
    juntar(
      ...[u32(1), u32(m.origen), u32(m.destino), m.nonce, palabraDe(m.mensajero), contrato(m.atiende), m.llama, u32(m.firmezaPedida ?? 2000), u32(m.firmeza ?? 2000)],
      ...[u32(1), palabraDe(m.moneda), m.recibe, palabra(m.monto), palabraDe(m.cuenta), palabra(m.comisionMaxima ?? 0n), palabra(m.comision ?? 0n), palabra(m.vence ?? 0n), m.aviso],
    ),
  );
}

interface EnBloque {
  t: SobreLeido;
  cruda: string;
  bloque: number;
  bueno: boolean;
  registros: Registro[];
  deshacer: () => void;
}

const QUEMA = "0x0c8c1cbdc5190613ebd485511d4e2812cfa45eecb79d845893331fedad5130a5";

export class MundoFalso {
  ahora = T0;
  readonly red = ORIGENES[ARC];
  readonly llegada = LLEGADAS.testnet;
  readonly sql = sqlDePrueba();
  puente: Puente;

  /* ---------- la red de origen ---------- */
  saldo = 0n;
  permitido = 1_000n * 1_000_000n;
  /** La moneda de la red. En esta prueba va aparte del dólar, para poder dejar una en cero y el otro no. */
  fondos = 10n ** 21n;
  base = 20n * GWEI;
  propina = 1n * GWEI;
  gas = 155_000n;
  nonceUsado = 0;
  /** Transacciones de la cuenta que esperan y no son del puente. */
  esperanDeAfuera = 0;
  fila = new Map<string, string>();
  cadena: EnBloque[] = [];
  altura = 100;
  /** Con esto prendido nada entra: la fila espera. */
  atascada = false;
  /** Por debajo de este tope la red no la mete en un bloque. */
  topeMinimo = 0n;
  finalizaALos = 2;

  /* ---------- Circle ---------- */
  /** Cuántas veces contesta que todavía no antes de firmar. */
  demoraDeCircle = 1;
  preguntasACircle = new Map<string, number>();
  cambiarMensaje: ((m: DatosDelMensaje) => void) | null = null;

  /* ---------- Stellar ---------- */
  secuencia = 50n;
  libre = 100_000_000n;
  estadoDelDestino: Destino = "lista";
  minimo = 90_000;
  usados = new Map<string, string>();
  filaStellar = new Map<string, string>();
  stellarAtascada = false;
  /** Lo que se entregó: la transacción, a quién y cuánto. */
  entregas: Array<{ numero: string; a: string; monto: bigint; deOtro: boolean }> = [];
  falladasEnStellar = new Set<string>();
  /** Cuántas transacciones distintas se mandaron en cada red. */
  mandadas = new Set<string>();
  mandadasAStellar = new Set<string>();

  /* ---------- romper ---------- */
  llamadas: string[] = [];
  corte: { en: number; cuando: "antes" | "despues" } | null = null;
  apagado = false;
  /** Se llama antes de cada pregunta: puede lanzar `SinRespuesta`. */
  falla: ((que: string) => void) | null = null;
  /** Cambia lo que contesta una pregunta, como un servidor que miente. */
  mentira: ((que: string, verdad: unknown) => unknown) | null = null;

  constructor(cambios: Partial<EntornoDelPuente> = {}) {
    const l = leerPuente(entornoDePrueba(cambios), ARC);
    if (!l.prendido) throw new Error(`mundo-falso: ${l.mal.join(" ")}`);
    this.puente = l.puente;
  }

  private marcar(que: string, cuando: "antes" | "despues"): void {
    if (this.corte && this.corte.en === this.llamadas.length && this.corte.cuando === cuando) {
      this.apagado = true;
      throw new CorteDeLuz(`${cuando} ${que}`);
    }
  }

  private hacer<T>(que: string, fn: () => T): T {
    if (this.apagado) throw new CorteDeLuz("apagado");
    this.llamadas.push(que);
    this.marcar(que, "antes");
    const r = fn();
    this.marcar(que, "despues");
    return r;
  }

  private async pregunta<T>(que: string, fn: () => T): Promise<T> {
    return this.hacer(que, () => {
      this.falla?.(que);
      const r = fn();
      return this.mentira ? (this.mentira(que, r) as T) : r;
    });
  }

  /** Prende la máquina de cero, como después de un corte: lo único que queda es el libro y las redes. */
  prender(): Maquina {
    this.apagado = false;
    const libro = new Libro(this.sql);
    const escribe = new Set(["ver", "frenar", "abrir", "cambiar", "cerrarAMano"]);
    const conCortes = new Proxy(libro, {
      get: (l, k) => {
        const v = Reflect.get(l, k, l) as unknown;
        if (typeof v !== "function") return v;
        const f = (v as (...a: unknown[]) => unknown).bind(l);
        return escribe.has(String(k)) || k === "reemplazar" || k === "llegando" ? (...a: unknown[]) => this.hacer(`libro.${String(k)}`, () => f(...a)) : f;
      },
    });
    return new Maquina({ puente: this.puente, libro: conCortes, origen: this.origen(), circle: this.circle(), stellar: this.stellar(), ahora: () => this.ahora });
  }

  get libro(): Libro {
    return new Libro(this.sql);
  }

  /* ---------- lo que pasa con el tiempo ---------- */

  /** Pasa el tiempo y entra lo que espera. */
  avanzar(ms: number): void {
    this.ahora += ms;
    this.altura += 1;
    if (!this.atascada) this.minar();
    if (!this.stellarAtascada) for (const s of [...this.filaStellar.values()]) this.entrarEnStellar(s);
  }

  /** Mete en un bloque, para el nonce que sigue, la que más paga de las que esperan. */
  minar(elegida?: string): void {
    const candidatas = [...this.fila.values()]
      .map((cruda) => ({ cruda, t: leerSobre(cruda) }))
      .filter(({ t }) => Number(t.nonce) === this.nonceUsado && t.tope >= this.base && t.tope >= this.topeMinimo && (!elegida || t.numero === elegida))
      .sort((a, b) => (b.t.tope > a.t.tope ? 1 : -1));
    const x = candidatas[0];
    if (!x) return;
    this.nonceUsado++;
    for (const c of candidatas) this.fila.delete(c.t.numero);
    for (const [n, cruda] of this.fila) if (Number(leerSobre(cruda).nonce) < this.nonceUsado) this.fila.delete(n);
    this.cadena.push({ ...this.ejecutar(x.t), cruda: x.cruda, t: x.t, bloque: this.altura });
  }

  /** Otra transacción de la cuenta, mandada por fuera del puente, entra en un bloque. */
  usarPorAfuera(): void {
    this.nonceUsado++;
  }

  /** La red se reordena: lo último que entró vuelve a la fila como si nunca hubiera entrado. */
  reordenar(vuelveALaFila = true): void {
    const x = this.cadena.pop();
    if (!x) throw new Error("mundo-falso: no hay qué reordenar");
    x.deshacer();
    this.nonceUsado--;
    if (vuelveALaFila) this.fila.set(x.t.numero, x.cruda);
  }

  private ejecutar(t: SobreLeido): { bueno: boolean; registros: Registro[]; deshacer: () => void } {
    const w = (i: number) => t.datos.slice(4 + 32 * i, 36 + 32 * i);
    const n = (i: number) => BigInt(aHex(w(i)));
    if (t.a === this.red.dolar) {
      const antes = this.permitido;
      this.permitido = n(1);
      return { bueno: true, registros: [], deshacer: () => void (this.permitido = antes) };
    }
    const monto = n(0);
    if (this.permitido < monto || this.saldo < monto) return { bueno: false, registros: [], deshacer: () => undefined };
    this.permitido -= monto;
    this.saldo -= monto;
    const aviso = t.datos.slice(4 + 32 * 9, 4 + 32 * 9 + Number(n(8)));
    const data = juntar(w(0), w(2), w(1), contrato(this.llegada.acunador), w(4), w(5), palabra(224), palabra(aviso.length), aviso, new Uint8Array((32 - (aviso.length % 32)) % 32));
    return {
      bueno: true,
      registros: [{ address: this.red.mensajero, topics: [QUEMA, aHex(w(3)), aHex(palabraDe(t.firmante)), aHex(w(6))], data: aHex(data) }],
      deshacer: () => {
        this.permitido += monto;
        this.saldo += monto;
      },
    };
  }

  /** Las quemas que están en la cadena. */
  get quemas(): EnBloque[] {
    return this.cadena.filter((x) => x.bueno && x.t.a === this.red.mensajero);
  }

  /* ---------- los puertos ---------- */

  private origen(): Origen {
    return {
      saldo: () => this.pregunta("origen.saldo", () => this.saldo),
      permitido: () => this.pregunta("origen.permitido", () => this.permitido),
      fondos: () => this.pregunta("origen.fondos", () => this.fondos),
      nonce: () => this.pregunta("origen.nonce", () => ({ usado: this.nonceUsado, pendiente: this.nonceUsado + this.esperanDeAfuera })),
      precio: () => this.pregunta("origen.precio", () => ({ base: this.base, propina: this.propina })),
      simular: (l) =>
        this.pregunta("origen.simular", () => {
          const monto = BigInt(`0x${l.datos.slice(10, 74)}`);
          return l.a === this.red.mensajero && (this.permitido < monto || this.saldo < monto) ? null : this.gas;
        }),
      mandar: (f) =>
        this.pregunta("origen.mandar", (): Mandado => {
          const t = leerSobre(f.cruda);
          this.mandadas.add(t.numero);
          if (this.fila.has(t.numero) || this.cadena.some((x) => x.t.numero === t.numero)) return "ya-estaba";
          if (Number(t.nonce) < this.nonceUsado) return "nonce-usado";
          const misma = [...this.fila.values()].map(leerSobre).find((x) => x.nonce === t.nonce);
          // La red pide un décimo más en las dos partes para cambiar una por otra.
          if (misma && (t.tope * 10n < misma.tope * 11n || t.propina * 10n < misma.propina * 11n)) return "barata";
          if (misma) this.fila.delete(misma.numero);
          this.fila.set(t.numero, f.cruda);
          return "entro";
        }),
      recibos: (numero) =>
        this.pregunta("origen.recibos", (): Recibo[] => {
          const x = this.cadena.find((e) => e.t.numero === numero);
          return x ? [{ bueno: x.bueno, bloque: x.bloque, costo: this.gas * this.base, registros: x.registros }] : [];
        }),
      bloqueFinal: () => this.pregunta("origen.bloqueFinal", () => this.altura - this.finalizaALos),
    };
  }

  private mensajeDe(x: EnBloque): string {
    const w = (i: number) => x.t.datos.slice(4 + 32 * i, 36 + 32 * i);
    const m: DatosDelMensaje = {
      origen: this.red.dominio,
      destino: Number(BigInt(aHex(w(1)))),
      nonce: keccak_256(deHex(x.t.numero)),
      mensajero: this.red.mensajero,
      atiende: this.llegada.acunador,
      llama: w(4),
      moneda: aHex(w(3).slice(12)),
      recibe: w(2),
      monto: BigInt(aHex(w(0))),
      cuenta: x.t.firmante,
      aviso: x.t.datos.slice(4 + 32 * 9, 4 + 32 * 9 + Number(BigInt(aHex(w(8))))),
    };
    this.cambiarMensaje?.(m);
    return armarMensaje(m);
  }

  private circle(): Circle {
    return {
      comprobante: (numero) =>
        this.pregunta("circle.comprobante", (): Comprobante => {
          const x = this.quemas.find((q) => q.t.numero === numero);
          if (!x) return { como: "nada" };
          const veces = this.preguntasACircle.get(numero) ?? 0;
          this.preguntasACircle.set(numero, veces + 1);
          if (veces < this.demoraDeCircle) return { como: "pendiente" };
          const mensaje = this.mensajeDe(x);
          return { como: "listo", mensaje, comprobante: `0x${"ab".repeat(130)}`, llegada: this.usados.get(nonceDelMensaje(mensaje)) ?? null };
        }),
    };
  }

  private leerLlegada(sobre: string): { tx: Transaction; numero: string; mensaje: string } {
    const tx = TransactionBuilder.fromXDR(sobre, this.llegada.frase) as Transaction;
    const op = tx.operations[0] as unknown as { func: { value: { args: Array<{ value: { value?: Uint8Array } | Uint8Array }> } } };
    const arg = op.func.value.args[0]?.value as { value?: Uint8Array } | Uint8Array;
    const bytes = arg instanceof Uint8Array ? arg : (arg.value as Uint8Array);
    return { tx, numero: aHex(tx.hash()).slice(2), mensaje: aHex(Uint8Array.from(bytes)) };
  }

  private entregar(numero: string, mensaje: string, deOtro: boolean): boolean {
    const nonce = nonceDelMensaje(mensaje);
    if (this.usados.has(nonce) || this.estadoDelDestino !== "lista") return false;
    const b = deHex(mensaje);
    this.usados.set(nonce, numero);
    this.entregas.push({ numero, a: String(cuentaDelAviso(b.slice(376))), monto: BigInt(aHex(b.slice(216, 248))) * 10n, deOtro });
    return true;
  }

  private entrarEnStellar(sobre: string): void {
    const { tx, numero, mensaje } = this.leerLlegada(sobre);
    this.filaStellar.delete(numero);
    if (Number(tx.timeBounds?.maxTime) < Math.floor(this.ahora / 1000) || BigInt(tx.sequence) !== this.secuencia + 1n) return;
    this.secuencia++;
    if (!this.entregar(numero, mensaje, false)) this.falladasEnStellar.add(numero);
  }

  /** Otro manda la llegada: cualquiera puede, el reenviador es público. */
  llegaPorOtro(): void {
    const x = this.quemas[this.quemas.length - 1] as EnBloque;
    if (!this.entregar("cc".repeat(32), this.mensajeDe(x), true)) throw new Error("mundo-falso: no se pudo entregar");
  }

  private stellar(): Stellar {
    return {
      pagadora: () => this.pregunta("stellar.pagadora", () => ({ libre: this.libre, secuencia: this.secuencia.toString() })),
      destino: () => this.pregunta("stellar.destino", () => this.estadoDelDestino),
      usado: (nonce) => this.pregunta("stellar.usado", () => this.usados.has(nonce)),
      simular: (sobre) =>
        this.pregunta("stellar.simular", (): LlegadaSimulada => {
          const { mensaje } = this.leerLlegada(sobre);
          if (this.usados.has(nonceDelMensaje(mensaje))) return { como: "usado" };
          if (this.estadoDelDestino !== "lista") return { como: "no-pasa" };
          return { como: "pasa", datos: new SorobanDataBuilder().setResourceFee(String(this.minimo)).build().toXDR("base64"), minimo: this.minimo };
        }),
      mandar: (sobre) =>
        this.pregunta("stellar.mandar", () => {
          const { numero } = this.leerLlegada(sobre);
          this.mandadasAStellar.add(numero);
          if (!this.entregas.some((e) => e.numero === numero) && !this.falladasEnStellar.has(numero)) this.filaStellar.set(numero, sobre);
        }),
      ver: (numero) =>
        this.pregunta("stellar.ver", (): LlegadaVista => {
          const e = this.entregas.find((x) => x.numero === numero);
          if (e) return { como: "entro", monto: e.a === COBROS ? e.monto : null, costo: this.minimo };
          return this.falladasEnStellar.has(numero) ? { como: "fallo", costo: 1_000 } : { como: "no-esta", hora: Math.floor(this.ahora / 1000) };
        }),
    };
  }

  /* ---------- correr ---------- */

  /**
   * Da pasos hasta que no quede nada andando, hasta que `hasta` lo diga o hasta `tope` pasos. Si se corta la luz, prende
   * otra máquina y sigue.
   */
  async correr(o: { hasta?: (p: Paso) => boolean; tope?: number; maquina?: Maquina } = {}): Promise<Maquina> {
    let m = o.maquina ?? this.prender();
    for (let i = 0; i < (o.tope ?? 400); i++) {
      try {
        const p = await m.paso();
        if (o.hasta ? o.hasta(p) : (p.estado === "quieto" || p.estado === "a-mano") && p.enMs > 0) return m;
        this.avanzar(Math.max(p.enMs, 1));
      } catch (e) {
        if (!(e instanceof CorteDeLuz)) throw e;
        this.corte = null;
        this.avanzar(1_000);
        m = this.prender();
      }
    }
    return m;
  }
}

/** Una red que no contesta. */
export const sinRed = (): never => {
  throw new SinRespuesta("rpc");
};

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
import { Maquina, type Modo, type Paso, TODO } from "./maquina";
import { type Registro, cuentaDelAviso, nonceDelMensaje } from "./mensaje";
import { aHex, deHex, juntar } from "./octetos";
import { OrigenPorRpc, salioDe } from "./origen";
import { type Circle, type Comprobante, type Destino, type LlegadaSimulada, type LlegadaVista, type Mandado, type Origen, type Recibo, type Salida, SinRespuesta, type Stellar } from "./puertos";
import { type ClaveDeRed, LLEGADAS, ORIGENES, type RedDeLlegada, type RedDeOrigen } from "./redes";

export const LLAVE_DE_PRUEBA = "07".repeat(32);
export const PAGADORA = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(8));
export const COBROS = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(9)).publicKey();
const ARC: ClaveDeRed = "arc-de-prueba";
export const CUENTA_DE_PASO = new FirmanteDeOrigen(LLAVE_DE_PRUEBA, ARC, COBROS, 1n).cuenta;

/** Inventadas, solo para las pruebas. */
export const CLAVE_LEER = "clave-de-leer-inventada-0123456789abcdef";
export const CLAVE_OPERAR = "clave-de-operar-inventada-0123456789abcdef";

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
  PUENTE_CLAVE_LEER: CLAVE_LEER,
  PUENTE_CLAVE_OPERAR: CLAVE_OPERAR,
  ...cambios,
});

/** Las de la red principal, con las mismas llaves inventadas. El destino es el único que esa red acepta. */
const entornoPrincipal = (cambios: Partial<EntornoDelPuente>): EntornoDelPuente => entornoDePrueba({ RED: "mainnet", PUENTE_DESTINO: LLEGADAS.mainnet.destinoFijo as string, ...cambios });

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
const MOVIO = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

export class MundoFalso {
  ahora = T0;
  readonly red: RedDeOrigen;
  readonly llegada: RedDeLlegada;
  readonly sql = sqlDePrueba();
  puente: Puente;
  modo: Modo = TODO;
  /** Con esto, `correr` da vueltas enteras, como el servicio, y no solo pasos. */
  entera = false;

  /* ---------- la red de origen ---------- */
  saldo = 0n;
  permitido = 1_000n * 1_000_000n;
  /** La moneda de la red. En esta prueba va aparte del dólar, para poder dejar una en cero y el otro no. */
  fondos = 10n ** 21n;
  base = 20n * GWEI;
  propina = 1n * GWEI;
  gas = 155_000n;
  gasDelPermiso = 50_000n;
  /** Donde la comisión se paga con dólares, que salga de verdad del mismo saldo. Apagado para que los montos de las pruebas sean redondos. */
  gasEnDolares = false;
  /** Cuántos pases deshace la red, desde el próximo que entre. */
  deshace = 0;
  nonceUsado = 0;
  /** Cuántos lugares usó cada cuenta de paso de antes. */
  lugaresDeAntes = new Map<string, number>();
  /** Cuántos servidores contestan en cada red, de tres y de dos. */
  servidores = { origen: 3, stellar: 2 };
  /** Transacciones de la cuenta que esperan y no son del puente. */
  esperanDeAfuera = 0;
  fila = new Map<string, string>();
  cadena: EnBloque[] = [];
  altura = 100;
  /** Las transacciones que sacaron dólares de la cuenta y no son del puente. */
  robos: Array<{ numero: string; bloque: number; registros: Registro[] }> = [];
  /** Con esto prendido nada entra: la fila espera. */
  atascada = false;
  /** Por debajo de este tope la red no la mete en un bloque. */
  topeMinimo = 0n;
  finalizaALos = 2;

  /* ---------- Circle ---------- */
  /** Cuántas veces contesta que todavía no antes de firmar. */
  demoraDeCircle = 1;
  preguntasACircle = new Map<string, number>();
  /** La firma de Circle que acepta Stellar, y la que da su servicio. Son la misma, salvo que una prueba las separe. */
  readonly comprobanteBueno = `0x${"ab".repeat(130)}`;
  comprobanteQueDa = this.comprobanteBueno;
  cambiarMensaje: ((m: DatosDelMensaje) => void) | null = null;

  /* ---------- Stellar ---------- */
  secuencia = 50n;
  libre = 100_000_000n;
  estadoDelDestino: Destino = "lista";
  /** Cuánto más acepta la cuenta que recibe, en la unidad de Stellar. */
  lugarEnElDestino = 10n ** 18n;
  /** Circle frenó sus contratos en Stellar: no se entrega nada. */
  enPausa = false;
  minimo = 90_000;
  usados = new Map<string, string>();
  filaStellar = new Map<string, string>();
  stellarAtascada = false;
  /** Cuántas llegadas pasan la simulación y fallan al entrar, desde la próxima. */
  fallanAlEntrar = 0;
  /** Lo que se entregó: la transacción, a quién, cuánto y cuándo. */
  entregas: Array<{ numero: string; a: string; monto: bigint; deOtro: boolean; cuando?: number }> = [];
  /** Cuánto guarda la red una transacción. Después contesta que no está, aunque haya entrado. Que el comprobante se usó no lo olvida. */
  guardaMs = 7 * 24 * 3_600_000;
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

  /** Con esto, la máquina habla con la red de origen por servidores de mentira y no por el puerto directo. */
  private porServidores: Origen | null = null;

  /** `clave`: de qué red salen. Con `polygon` son los números de la red principal, y todo sigue siendo de mentira. */
  constructor(cambios: Partial<EntornoDelPuente> = {}, clave: ClaveDeRed = ARC) {
    this.red = ORIGENES[clave];
    this.llegada = LLEGADAS[this.red.etapa];
    if (!this.red.comisionEnDolares) [this.base, this.propina] = [250n * GWEI, 30n * GWEI];
    const l = leerPuente(clave === ARC ? entornoDePrueba(cambios) : entornoPrincipal(cambios), clave);
    if (!l.puente) throw new Error(`mundo-falso: ${[...l.mal, ...l.falta].join(" ")}`);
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
    return new Maquina({ modo: () => this.modo, puente: this.puente, libro: this.conCortes(this.libro), ...this.puertos(), ahora: () => this.ahora });
  }

  /** El mismo libro, que se puede cortar antes o después de cada cosa que escribe. También el de otra cuenta. */
  private conCortes(libro: Libro): Libro {
    const escribe = new Set(["ver", "mirar", "frenar", "abrir", "cambiar", "cerrarAMano", "anotarMirado", "anotarAjena", "anotarFoto", "perdido", "lugarAjeno", "descartar", "anotarPedido", "anotarEnsayo", "darPorVista", "reemplazar", "llegando"]);
    return new Proxy(libro, {
      get: (l, k) => {
        const v = Reflect.get(l, k, l) as unknown;
        if (typeof v !== "function") return v;
        const f = (v as (...a: unknown[]) => unknown).bind(l);
        if (k === "de") return (cuenta: string) => this.conCortes(l.de(cuenta));
        return escribe.has(String(k)) ? (...a: unknown[]) => this.hacer(`libro.${String(k)}`, () => f(...a)) : f;
      },
    });
  }

  /** Las tres redes, para quien no usa la máquina directo. */
  puertos(): { origen: Origen; circle: Circle; stellar: Stellar } {
    return { origen: this.porServidores ?? this.origen(), circle: this.circle(), stellar: this.stellar() };
  }

  get libro(): Libro {
    return new Libro(this.sql, this.puente.origen.cuenta);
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

  /** Alguien con la llave se lleva dólares. Con una autorización firmada afuera no gasta ningún lugar de la cuenta. */
  robar(monto: bigint, o: { gastaLugar?: boolean; a?: string } = {}): string {
    this.saldo -= monto;
    if (o.gastaLugar) this.nonceUsado++;
    const numero = `0x${(0xbad0000n + BigInt(this.robos.length)).toString(16).padStart(64, "0")}`;
    const registros = [{ address: this.red.dolar, topics: [MOVIO, aHex(palabraDe(CUENTA_DE_PASO)), aHex(palabraDe(o.a ?? `0x${"66".repeat(20)}`))], data: aHex(palabra(monto)) }];
    this.robos.push({ numero, bloque: this.altura, registros });
    return numero;
  }

  /** Las salidas de la cuenta que hay en la red. */
  private salidas(): Salida[] {
    return [...this.cadena.map((x) => ({ numero: x.t.numero, bloque: x.bloque, registros: x.registros })), ...this.robos].flatMap(({ numero, bloque, registros }) =>
      registros.flatMap((r) => {
        const monto = salioDe(r, this.red.dolar, CUENTA_DE_PASO);
        return monto === null ? [] : [{ numero, bloque, a: `0x${String(r.topics[2]).slice(-40)}`, monto, dicen: 1 }];
      }),
    );
  }

  /** La red se reordena: lo último que entró vuelve a la fila como si nunca hubiera entrado. */
  reordenar(vuelveALaFila = true): void {
    const x = this.cadena.pop();
    if (!x) throw new Error("mundo-falso: no hay qué reordenar");
    x.deshacer();
    this.nonceUsado--;
    if (vuelveALaFila) this.fila.set(x.t.numero, x.cruda);
  }

  private gasDe(t: { a: string }): bigint {
    return t.a === this.red.dolar ? this.gasDelPermiso : this.gas;
  }

  private ejecutar(t: SobreLeido): { bueno: boolean; registros: Registro[]; deshacer: () => void } {
    // La comisión se cobra siempre, también si la red la deshace. El saldo en dólares se ve redondeado para abajo.
    const costo = this.gasEnDolares ? (this.gasDe(t) * this.base + 10n ** 12n - 1n) / 10n ** 12n : 0n;
    this.saldo -= costo;
    const r = this.aplicar(t);
    return {
      ...r,
      deshacer: () => {
        r.deshacer();
        this.saldo += costo;
      },
    };
  }

  private aplicar(t: SobreLeido): { bueno: boolean; registros: Registro[]; deshacer: () => void } {
    const w = (i: number) => t.datos.slice(4 + 32 * i, 36 + 32 * i);
    const n = (i: number) => BigInt(aHex(w(i)));
    if (t.a === this.red.dolar) {
      const antes = this.permitido;
      this.permitido = n(1);
      return { bueno: true, registros: [], deshacer: () => void (this.permitido = antes) };
    }
    const monto = n(0);
    if (this.deshace > 0 || this.permitido < monto || this.saldo < monto) {
      if (this.deshace > 0) this.deshace--;
      return { bueno: false, registros: [], deshacer: () => undefined };
    }
    this.permitido -= monto;
    this.saldo -= monto;
    const aviso = t.datos.slice(4 + 32 * 9, 4 + 32 * 9 + Number(n(8)));
    const data = juntar(w(0), w(2), w(1), contrato(this.llegada.acunador), w(4), w(5), palabra(224), palabra(aviso.length), aviso, new Uint8Array((32 - (aviso.length % 32)) % 32));
    return {
      bueno: true,
      registros: [{ address: this.red.dolar, topics: [MOVIO, aHex(palabraDe(t.firmante)), aHex(palabraDe(this.red.acunador))], data: aHex(palabra(monto)) }, { address: this.red.mensajero, topics: [QUEMA, aHex(w(3)), aHex(palabraDe(t.firmante)), aHex(w(6))], data: aHex(data) }],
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
      saldo: () => this.pregunta("origen.saldo", () => ({ menor: this.saldo, firme: this.saldo })),
      permitido: () => this.pregunta("origen.permitido", () => this.permitido),
      fondos: () => this.pregunta("origen.fondos", () => this.fondos),
      nonce: () => this.pregunta("origen.nonce", () => ({ pendiente: this.nonceUsado + this.esperanDeAfuera, firme: this.nonceUsado })),
      contestan: () => this.pregunta("origen.contestan", () => ({ contestan: this.servidores.origen, de: 3 })),
      precio: () => this.pregunta("origen.precio", () => ({ base: this.base, propina: this.propina })),
      simular: (l) =>
        this.pregunta("origen.simular", () => {
          const monto = BigInt(`0x${l.datos.slice(10, 74)}`);
          return l.a === this.red.mensajero && (this.permitido < monto || this.saldo < monto) ? null : this.gasDe(l);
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
        this.pregunta("origen.recibos", (): Array<Recibo | null> => {
          const x = this.cadena.find((e) => e.t.numero === numero);
          const robo = this.robos.find((e) => e.numero === numero);
          const r = robo ? { bueno: true, bloque: robo.bloque, costo: 0n, registros: robo.registros } : x ? { bueno: x.bueno, bloque: x.bloque, costo: this.gasDe(x.t) * this.base, registros: x.registros } : null;
          return Array<Recibo | null>(this.servidores.origen).fill(r);
        }),
      bloqueFinal: () => this.pregunta("origen.bloqueFinal", () => this.altura - this.finalizaALos),
      ultimoBloque: () => this.pregunta("origen.ultimoBloque", () => this.altura),
      salidas: (desde) => this.pregunta("origen.salidas", () => ({ hasta: this.altura, falta: false, salidas: this.salidas().filter((s) => s.bloque >= desde) })),
      nuncaEntra: (numeros, nonce, cuenta) => this.pregunta("origen.nuncaEntra", () => (cuenta === this.puente.origen.cuenta ? this.nonceUsado : (this.lugaresDeAntes.get(cuenta) ?? 0)) > nonce && !this.cadena.some((x) => numeros.includes(x.t.numero))),
    };
  }

  /**
   * La misma red vista por varios servidores, como en la vida real. `cambiar` recibe qué servidor es (desde 0), la pregunta
   * y lo que contestaría uno sano, y devuelve lo que contesta ese. Si lanza, está caído.
   */
  usarServidores(cambiar: (servidor: number, metodo: string, verdad: unknown, parametros: unknown[]) => unknown = (_, __, v) => v): void {
    const red = this.origen();
    const hex = (n: bigint | number) => `0x${n.toString(16)}`;
    const bloque = (n: number) => ({ number: hex(n), timestamp: hex(Math.floor(this.ahora / 1000)), baseFeePerGas: hex(this.base) });
    const sano = async (metodo: string, p: unknown[]): Promise<unknown> => {
      const llamada = p[0] as { to: string; data: string };
      switch (metodo) {
        case "eth_chainId":
          return hex(this.red.cadena);
        case "eth_call":
          return hex(llamada.data.startsWith("0x70a08231") ? (await red.saldo()).menor : await red.permitido());
        case "eth_getBalance":
          return hex(await red.fondos());
        case "eth_getTransactionCount":
          return hex((await red.nonce())[p[1] === "pending" ? "pendiente" : "firme"]);
        case "eth_blockNumber":
          return hex(this.altura);
        case "eth_getLogs": {
          const f = p[0] as { fromBlock: string; toBlock: string };
          return [...this.cadena.map((x) => ({ numero: x.t.numero, bloque: x.bloque, registros: x.registros })), ...this.robos]
            .filter((x) => x.bloque >= Number(f.fromBlock) && x.bloque <= Number(f.toBlock))
            .flatMap((x) => x.registros.filter((r) => salioDe(r, this.red.dolar, CUENTA_DE_PASO) !== null).map((r) => ({ ...r, transactionHash: x.numero, blockNumber: hex(x.bloque) })));
        }
        case "eth_maxPriorityFeePerGas":
          return hex(this.propina);
        case "eth_getBlockByNumber":
          return bloque(p[0] === "finalized" ? await red.bloqueFinal() : this.altura);
        case "eth_estimateGas": {
          const gas = await red.simular({ a: llamada.to, datos: llamada.data });
          return gas === null ? { error: { code: 3, message: "execution reverted" } } : hex(gas);
        }
        case "eth_sendRawTransaction": {
          const cruda = p[0] as string;
          const r = await red.mandar({ numero: "", cruda });
          const texto = { "ya-estaba": "already known", "nonce-usado": "nonce too low", barata: "replacement transaction underpriced" }[r as string];
          return texto ? { error: { code: -32000, message: texto } } : leerSobre(cruda).numero;
        }
        case "eth_getTransactionReceipt": {
          const r = (await red.recibos(p[0] as string))[0];
          return r ? { status: hex(r.bueno ? 1 : 0), transactionHash: p[0], blockNumber: hex(r.bloque), gasUsed: hex(r.costo / this.base), effectiveGasPrice: hex(this.base), logs: r.registros } : null;
        }
        default:
          throw new Error(`mundo-falso: ${metodo}`);
      }
    };
    this.porServidores = new OrigenPorRpc(
      this.red,
      CUENTA_DE_PASO,
      async (url, init) => {
        const { method, params } = JSON.parse(String(init?.body)) as { method: string; params: unknown[] };
        const r = cambiar(this.red.rpc.indexOf(url), method, await sano(method, params), params);
        return Response.json(r && typeof r === "object" && "error" in r ? { jsonrpc: "2.0", id: 1, ...r } : { jsonrpc: "2.0", id: 1, result: r });
      },
      () => this.ahora,
    );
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
          return { como: "listo", mensaje, comprobante: this.comprobanteQueDa, llegada: this.usados.get(nonceDelMensaje(mensaje)) ?? null };
        }),
    };
  }

  private leerLlegada(sobre: string): { tx: Transaction; numero: string; mensaje: string; firmado: boolean } {
    const tx = TransactionBuilder.fromXDR(sobre, this.llegada.frase) as Transaction;
    const op = tx.operations[0] as unknown as { func: { value: { args: Array<{ value: { value?: Uint8Array } | Uint8Array }> } } };
    const dato = (i: number): string => {
      const arg = op.func.value.args[i]?.value as { value?: Uint8Array } | Uint8Array;
      return aHex(Uint8Array.from(arg instanceof Uint8Array ? arg : (arg.value as Uint8Array)));
    };
    return { tx, numero: aHex(tx.hash()).slice(2), mensaje: dato(0), firmado: dato(1) === this.comprobanteBueno };
  }

  private entregar(numero: string, mensaje: string, deOtro: boolean): boolean {
    const nonce = nonceDelMensaje(mensaje);
    if (this.usados.has(nonce) || this.estadoDelDestino !== "lista" || this.enPausa) return false;
    const b = deHex(mensaje);
    this.usados.set(nonce, numero);
    this.entregas.push({ numero, a: String(cuentaDelAviso(b.slice(376))), monto: BigInt(aHex(b.slice(216, 248))) * 10n, deOtro, cuando: this.ahora });
    return true;
  }

  private entrarEnStellar(sobre: string): void {
    const { tx, numero, mensaje, firmado } = this.leerLlegada(sobre);
    this.filaStellar.delete(numero);
    if (Number(tx.timeBounds?.maxTime) < Math.floor(this.ahora / 1000) || BigInt(tx.sequence) !== this.secuencia + 1n) return;
    this.secuencia++;
    if (this.fallanAlEntrar > 0) {
      this.fallanAlEntrar--;
      this.falladasEnStellar.add(numero);
      return;
    }
    if (!firmado || !this.entregar(numero, mensaje, false)) this.falladasEnStellar.add(numero);
  }

  /** Otro manda la llegada: cualquiera puede, el reenviador es público. `cual`: la de qué quema, la última si no se dice. */
  llegaPorOtro(cual = this.quemas.length - 1): void {
    const x = this.quemas[cual] as EnBloque;
    if (!this.entregar("cc".repeat(32), this.mensajeDe(x), true)) throw new Error("mundo-falso: no se pudo entregar");
  }

  private stellar(): Stellar {
    return {
      contestan: () => this.pregunta("stellar.contestan", () => ({ contestan: this.servidores.stellar, de: 2 })),
      pagadora: () => this.pregunta("stellar.pagadora", () => ({ libre: this.libre, secuencia: this.secuencia.toString() })),
      libre: () => this.pregunta("stellar.libre", () => this.libre),
      destino: (monto) => this.pregunta("stellar.destino", () => (this.estadoDelDestino === "lista" && monto > this.lugarEnElDestino ? "sin-lugar" : this.estadoDelDestino)),
      usado: (nonce) => this.pregunta("stellar.usado", () => this.usados.has(nonce)),
      enPausa: () => this.pregunta("stellar.enPausa", () => this.enPausa),
      simular: (sobre) =>
        this.pregunta("stellar.simular", (): LlegadaSimulada => {
          const { mensaje, firmado } = this.leerLlegada(sobre);
          if (this.usados.has(nonceDelMensaje(mensaje))) return { como: "usado" };
          if (!firmado || this.enPausa || this.estadoDelDestino !== "lista") return { como: "no-pasa" };
          return { como: "pasa", datos: new SorobanDataBuilder().setResourceFee(String(this.minimo)).build().toXDR("base64"), minimo: this.minimo };
        }),
      mandar: (sobre) =>
        this.pregunta("stellar.mandar", () => {
          const { numero } = this.leerLlegada(sobre);
          this.mandadasAStellar.add(numero);
          if (!this.entregas.some((e) => e.numero === numero) && !this.falladasEnStellar.has(numero)) this.filaStellar.set(numero, sobre);
        }),
      // Un servidor solo. Con `mentira` una prueba puede contestar lo de varios, en una lista.
      ver: async (numero) => {
        const v = await this.pregunta<LlegadaVista | LlegadaVista[]>("stellar.ver", (): LlegadaVista => {
          const e = this.entregas.find((x) => x.numero === numero && this.ahora - (x.cuando ?? this.ahora) < this.guardaMs);
          if (e) return { como: "entro", monto: e.a === this.puente.origen.destino ? e.monto : null, costo: this.minimo };
          return this.falladasEnStellar.has(numero) ? { como: "fallo", costo: 1_000 } : { como: "no-esta", hora: Math.floor(this.ahora / 1000) };
        });
        return Array.isArray(v) ? v : [v];
      },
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
        const p = await (this.entera ? m.vuelta() : m.paso());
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

/**
 * Los mundos de afuera, vistos por la máquina: la red de origen, Circle y Stellar. Cada uno es una interfaz chica, así las
 * pruebas usan uno de mentira que se puede romper a gusto. Los de verdad están en `origen.ts`, `circle.ts` y `stellar.ts`.
 *
 * Todos lanzan `SinRespuesta` cuando no se pudo saber. No saber nunca es lo mismo que un no.
 */
import type { Registro } from "./mensaje";

export class SinRespuesta extends Error {
  constructor(readonly palabra: string) {
    super(palabra);
    this.name = "SinRespuesta";
  }
}

/** El recibo de una transacción que entró en un bloque. */
export interface Recibo {
  /** Si hizo lo que tenía que hacer. En falso, la red la deshizo entera y solo cobró la comisión. */
  bueno: boolean;
  bloque: number;
  /** Lo que costó, en la unidad más chica de la moneda de la red. */
  costo: bigint;
  registros: Registro[];
}

/** Dólares que salieron de la cuenta de paso, según el aviso que deja el contrato del dólar en la red. */
export interface Salida {
  numero: string;
  bloque: number;
  /** Quién los recibió, en minúsculas. */
  a: string;
  monto: bigint;
  /** Cuántos servidores la muestran. */
  dicen: number;
}

/**
 * Qué pasó al mandar. `entro` y `ya-estaba`: la red la tiene. `nonce-usado`: ese lugar de la cuenta ya se gastó, quizás con
 * ella misma. `barata`: pide más comisión. `sin-fondos`: la cuenta no puede pagarla. `rechazada`: otra cosa.
 */
export type Mandado = "entro" | "ya-estaba" | "nonce-usado" | "barata" | "sin-fondos" | "rechazada";

export interface Origen {
  /**
   * Los dólares de la cuenta de paso. `menor`: el más bajo que dice un servidor, con el que se decide cuánto sale. `firme`:
   * lo que ve más de la mitad, con lo que se mira si falta dinero.
   */
  saldo(): Promise<{ menor: bigint; firme: bigint }>;
  /** Cuánto puede tomar hoy el mensajero de Circle, según más de la mitad. */
  permitido(): Promise<bigint>;
  /** Con qué pagar comisiones, en la unidad más chica de la moneda de la red, según más de la mitad. */
  fondos(): Promise<bigint>;
  /** Cuántas transacciones de la cuenta entraron y cuántas contando las que esperan: el mayor. `firme`: lo que ve más de la mitad. */
  nonce(): Promise<{ usado: number; pendiente: number; firme: number }>;
  /** La base que ve más de la mitad, y la menor de las propinas que sugieren. */
  precio(): Promise<{ base: bigint; propina: bigint }>;
  /** El gas que pediría la llamada, según más de la mitad, o null si alguno dice que fallaría. */
  simular(llamada: { a: string; datos: string }): Promise<bigint | null>;
  mandar(f: { numero: string; cruda: string }): Promise<Mandado>;
  /** Lo que dice cada servidor que contestó: el recibo, o null si no lo tiene. */
  recibos(numero: string): Promise<Array<Recibo | null>>;
  /** El último bloque que ya no se puede deshacer. El menor de los servidores que están al día. */
  bloqueFinal(): Promise<number>;
  /** El último bloque de la red al que llegó más de la mitad. */
  ultimoBloque(): Promise<number>;
  /**
   * Los dólares que salieron de la cuenta desde un bloque, según todos los servidores juntos. `hasta`: el último bloque que
   * miró más de la mitad. `falta`: la red va más adelante y hay que seguir en la vuelta que viene.
   */
  salidas(desde: number): Promise<{ hasta: number; falta: boolean; salidas: Salida[] }>;
  /**
   * Si es seguro que ninguna de esas transacciones va a entrar: más de la mitad de los servidores de la red ve ese lugar de la
   * cuenta ya usado en un bloque que no se deshace, y ninguno tiene el recibo de ninguna. En la duda, falso.
   */
  nuncaEntra(numeros: string[], nonce: number): Promise<boolean>;
}

export type Comprobante =
  /** Circle todavía no la vio. */
  | { como: "nada" }
  | { como: "pendiente" }
  /** Hay que dejar de preguntar por unos minutos. */
  | { como: "frenado" }
  | { como: "listo"; mensaje: string; comprobante: string; /** La transacción de Stellar que ya lo usó, si Circle la vio. */ llegada: string | null };

export interface Circle {
  comprobante(numero: string): Promise<Comprobante>;
}

/** Cómo está la cuenta que recibe. Solo con `lista` se firma un pase. */
export type Destino = "lista" | "sin-cuenta" | "sin-linea" | "sin-autorizar" | "sin-lugar";

export type LlegadaSimulada = { como: "pasa"; datos: string; minimo: number } | { como: "usado" } | { como: "no-pasa" };

export type LlegadaVista =
  /** `monto` es lo que recibió la cuenta de destino, en la unidad de Stellar, o null si la red no dio con qué leerlo. */
  | { como: "entro"; monto: bigint | null; costo: number }
  | { como: "fallo"; costo: number }
  /** No está. `hora` es la del último bloque que vio el servidor, en segundos. */
  | { como: "no-esta"; hora: number };

export interface Stellar {
  /** La cuenta que paga la llegada: lo que tiene para gastar en stroops y su última secuencia. Null si no existe. */
  pagadora(): Promise<{ libre: bigint; secuencia: string } | null>;
  /** Si la cuenta de destino puede recibir `monto`, en la unidad de Stellar. */
  destino(monto: bigint): Promise<Destino>;
  /** Si el comprobante con ese número ya se usó. Solo si lo dicen todos los servidores que contestan. */
  usado(nonce: string): Promise<boolean>;
  /** Si Circle frenó alguno de sus tres contratos en Stellar. */
  enPausa(): Promise<boolean>;
  simular(sobre: string): Promise<LlegadaSimulada>;
  mandar(sobre: string): Promise<void>;
  /** Lo que dice cada servidor que contestó. */
  ver(numero: string): Promise<LlegadaVista[]>;
}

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

/**
 * Qué pasó al mandar. `entro` y `ya-estaba`: la red la tiene. `nonce-usado`: ese lugar de la cuenta ya se gastó, quizás con
 * ella misma. `barata`: pide más comisión. `sin-fondos`: la cuenta no puede pagarla. `rechazada`: otra cosa.
 */
export type Mandado = "entro" | "ya-estaba" | "nonce-usado" | "barata" | "sin-fondos" | "rechazada";

export interface Origen {
  /** Los dólares de la cuenta de paso. Si los servidores no coinciden, el menor. */
  saldo(): Promise<bigint>;
  /** Cuánto puede tomar hoy el mensajero de Circle. El menor. */
  permitido(): Promise<bigint>;
  /** Con qué pagar comisiones, en la unidad más chica de la moneda de la red. El menor. */
  fondos(): Promise<bigint>;
  /** Cuántas transacciones de la cuenta entraron y cuántas contando las que esperan. El mayor. */
  nonce(): Promise<{ usado: number; pendiente: number }>;
  precio(): Promise<{ base: bigint; propina: bigint }>;
  /** El gas que pediría la llamada, o null si la red dice que fallaría. */
  simular(llamada: { a: string; datos: string }): Promise<bigint | null>;
  mandar(f: { numero: string; cruda: string }): Promise<Mandado>;
  /** Los recibos que muestran los servidores. Vacío: contestaron y ninguno lo tiene. */
  recibos(numero: string): Promise<Recibo[]>;
  /** El último bloque que ya no se puede deshacer. El menor. */
  bloqueFinal(): Promise<number>;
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
  /** Si el comprobante con ese número ya se usó. */
  usado(nonce: string): Promise<boolean>;
  simular(sobre: string): Promise<LlegadaSimulada>;
  mandar(sobre: string): Promise<void>;
  ver(numero: string): Promise<LlegadaVista>;
}

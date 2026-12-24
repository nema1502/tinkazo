import { CENTAVO, DOLAR, totalACargar } from "./comision-cuenta";
import type { LecturaDeComision } from "./comision-red";

/**
 * En qué estado está el cobro de una campaña, visto desde el panel de quien organiza. Es una función pura: recibe lo que se
 * pudo ver (la red, la marca de un pago en el aire, la cuenta y el saldo, si el servicio atiende) y dice qué se le muestra.
 * Un estado, un título, una línea y un botón: el dibujo vive en `src/ui/campana-sala.ts`.
 */

/** Si el servicio de comisiones atiende esta forma de pago ahora: sí, no, sin respuesta, o todavía sin preguntar. */
export type PorteroDeComision = "atiende" | "no" | "sin-respuesta" | null;

export type EstadoDeComision =
  /** Todavía no se miró nada. */
  | { tipo: "mirando" }
  /** Ya llegó: se sigue como hoy. */
  | { tipo: "pagada" }
  /** No se pudo ver la red: no se ofrece pagar ni abrir. */
  | { tipo: "sin-mirar" }
  /** Hay un pago en el aire que quizás salió: no se ofrece pagar de nuevo. */
  | { tipo: "duda" }
  | { tipo: "pagando" }
  /** La cuenta no tiene todavía los premios más lo que se cobra (y el envío de los premios, si lo hay). `cargar` es el total y `falta` lo que le falta. */
  | { tipo: "falta-cargar"; cargar: bigint; saldo: bigint; falta: bigint; sale: bigint; monto: bigint }
  /** Todo listo: `sale` es lo que de verdad sale de la cuenta con este pago, y `saldo` lo que tiene, para decírselo. */
  | { tipo: "lista"; sale: bigint; saldo: bigint }
  /**
   * Se paga desde otra billetera: `monto` es lo que se pide. Con `entrar`, el camino principal es entrar con Google. Con
   * `sinMargen`, es lo que falta de un evento que se agrandó o de premios que subieron después de pagar, con tantos premios
   * que un segundo pago con la cuenta no deja envíos para mandarlos todos el mismo día: un borrador no puede pagar desde otra
   * billetera, así que el panel lo dice y manda a cambiar el tamaño o los premios en lugar de pedir un pago que no tiene a dónde ir.
   * Con `restoChico`, es un resto por pagar de menos de 1 dólar, que no se puede pagar con la cuenta, y un borrador no puede pagarlo
   * desde otra billetera: el panel lo dice y manda a cambiar el tamaño o los premios.
   */
  | { tipo: "otra-billetera"; monto: bigint; entrar: boolean; sinMargen?: true; restoChico?: true }
  /** La campaña pide sellar con otra cuenta que la de esta sesión. */
  | { tipo: "otra-cuenta" }
  /**
   * Un borrador con una cuenta que entró con correo: la sala solo activa campañas de cuentas que entraron con Google, así que
   * no se ofrece cargar ni pagar. Lo pagado desde esta cuenta no activaría nada.
   */
  | { tipo: "solo-google" }
  /** El servicio no atiende ahora y no se arregla solo: queda el pago desde otra billetera. */
  | { tipo: "ahora-no"; monto: bigint };

export interface EntradaDeComision {
  /** Lo que dijo la red, o `null` si todavía no se miró. */
  red: LecturaDeComision | null;
  /** El pago ya salió desde esta compu y se vio entrar (guardado). */
  pagadaAca: boolean;
  /** Se está mandando un pago ahora. */
  pagando: boolean;
  /** Hay un pago en el aire que puede entrar todavía. */
  marcaViva: boolean;
  /**
   * Con qué se entra: una cuenta de Google que vota por contenido, una cuenta del mismo proveedor que entró con correo, u otra
   * cosa (o nada). La de correo paga con un toque solo un archivo ya firmado: un borrador lo activa la sala, y pide Google.
   */
  billetera: "google" | "correo" | "otra";
  /** La campaña es un borrador que activa la sala: solo con una cuenta que entró con Google. */
  soloGoogle?: boolean;
  /** La campaña pide una cuenta organizadora y la sesión es otra. */
  cuentaEquivocada: boolean;
  /** Si hay una forma de cambiar de cuenta o entrar. */
  puedeEntrar: boolean;
  saldo: bigint | "sin-red" | null;
  /** Los premios sumados (redondeados al centavo). */
  premios: bigint;
  /**
   * Lo que suma mandar los premios, en una campaña de personas con premios en dólares: quien organiza le manda su premio a cada
   * persona que gana y cada envío tiene su costo. Tiene que estar en la cuenta además de los premios y del servicio. Sin esto, o
   * en cero, no se pide nada más que lo de siempre.
   */
  envios?: bigint;
  /**
   * Cuántos premios se mandan después, uno por envío, en una campaña de personas con dólares que paga el evento. Solo con esto se
   * mira si un segundo pago con la cuenta (la diferencia al agrandar) deja lugar para mandarlos todos el mismo día. Sin esto, todo
   * como siempre.
   */
  cuantosEnvios?: number;
  comision: bigint;
  /** Lo que tiene que llegar a la cuenta de Tinkazo para dar por pagado: la comisión menos el costo del retiro. */
  umbral: bigint;
  costo: bigint;
  /** Solo mientras cambia el costo: el de ahora, con que sale el pago, si `costo` es el de antes. */
  costoDeAhora?: bigint;
  portero: PorteroDeComision;
  /** Cuántos intentos seguidos no salieron: con dos, ya no se invita a pagar con la cuenta. */
  rechazos: number;
}

/** Cuántos intentos seguidos que no salen se aguantan antes de dejar solo el pago desde otra billetera. */
export const RECHAZOS_QUE_SE_AGUANTAN = 2;

/** Los envíos que el servicio de comisiones acepta por cuenta y por día: el pago con la cuenta gasta uno, y cada premio otro. */
export const ENVIOS_POR_DIA = 10;

/**
 * Lo que sale de la cuenta con un pago nuevo. Sin nada llegado, la comisión entera. Con una parte ya llegada, lo que falta
 * más el costo del retiro, y solo si con eso llega 1 dólar o más (el retiro no arma un pago de menos): si no, `null`. Mientras cambia
 * el costo, lo que llega se cuenta con el de ahora, que es con el que sale el pago.
 */
export function loQueSale(e: Pick<EntradaDeComision, "comision" | "umbral" | "costo" | "costoDeAhora">, llegado: bigint): bigint | null {
  if (llegado <= 0n) return e.comision;
  const sale = e.umbral - llegado + e.costo;
  return sale - (e.costoDeAhora ?? e.costo) >= DOLAR ? sale : null;
}

/** El orden importa: lo que ya pasó le gana a lo que se puede hacer. */
export function estadoDeComision(e: EntradaDeComision): EstadoDeComision {
  if (e.red?.tipo === "pagada" || e.pagadaAca) return { tipo: "pagada" };
  if (e.pagando) return { tipo: "pagando" };
  if (e.marcaViva) return { tipo: "duda" };
  if (e.red === null) return { tipo: "mirando" };
  if (e.red.tipo === "sin-consulta") return { tipo: "sin-mirar" };
  const llegado = e.red.suma;
  // Lo que se le pide a otra billetera: la comisión entera menos lo que ya llegó.
  const monto = e.comision > llegado ? e.comision - llegado : e.comision;
  if (e.cuentaEquivocada) return { tipo: "otra-cuenta" };
  // Una cuenta de correo nunca llega a cargar ni a pagar un borrador: la sala no lo activaría y el pago quedaría sin campaña.
  // Con un archivo ya firmado no hay sala que pida Google, y paga con un toque como antes.
  if (e.billetera === "correo" && e.soloGoogle === true) return { tipo: "solo-google" };
  if (e.billetera === "otra") return { tipo: "otra-billetera", monto, entrar: e.puedeEntrar };
  const sale = loQueSale(e, llegado);
  // Un resto de menos de 1 dólar no se puede pagar con la cuenta: queda el pago desde otra billetera, y un borrador lo dice aparte.
  if (sale === null) return { tipo: "otra-billetera", monto, entrar: false, restoChico: true };
  // Un segundo pago con la cuenta gasta otro envío del día: con los dos pagos y un envío por premio, tiene que quedar uno de margen
  // para un intento que falle. Si no queda (8 premios), la diferencia se paga desde otra billetera, que no gasta envíos.
  if (llegado > 0n && e.cuantosEnvios !== undefined && 2 + e.cuantosEnvios >= ENVIOS_POR_DIA) {
    return { tipo: "otra-billetera", monto, entrar: false, sinMargen: true };
  }
  if (e.portero === null) return { tipo: "mirando" };
  if (e.portero === "sin-respuesta") return { tipo: "sin-mirar" };
  if (e.portero === "no" || e.rechazos >= RECHAZOS_QUE_SE_AGUANTAN) return { tipo: "ahora-no", monto };
  if (e.saldo === null) return { tipo: "mirando" };
  if (e.saldo === "sin-red") return { tipo: "sin-mirar" };
  // Con el envío de los premios, lo que hay que tener es más: el pago del servicio no lo toca y queda para mandar cada premio.
  const cargar = totalACargar([e.premios], sale) + (e.envios ?? 0n);
  // Lo que falta se dice al centavo y hacia arriba: un saldo con fracción de centavo diría Cargá 0 más, y cargar lo que dice
  // tiene que alcanzar siempre.
  const falta = ((cargar - e.saldo + CENTAVO - 1n) / CENTAVO) * CENTAVO;
  if (e.saldo < cargar) return { tipo: "falta-cargar", cargar, saldo: e.saldo, falta, sale, monto };
  return { tipo: "lista", sale, saldo: e.saldo };
}

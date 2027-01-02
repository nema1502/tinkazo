/**
 * Qué campaña arma la página: de cuentas (la de siempre), de personas con el premio en mano o de personas con el premio en
 * dólares. No hay ningún control a la vista: deciden los interruptores del sitio, lo que pide la dirección de la página y, por
 * encima de todo, el archivo que se abrió. Todo es puro.
 */

import type { CobroDelEvento } from "../cobro-evento";
import type { FormularioDeCampana } from "./estado";

/**
 * Los tres modos. En cuentas, cada persona que se anota recibe su cuenta y el premio le llega ahí. En personas con el premio en
 * mano, la gente se anota con Google, el premio va escrito y se entrega en el evento. En personas con dólares, la gente se anota
 * con Google y quien organiza le manda el premio a cada persona que gana.
 */
export type ModoDelArmado = "cuentas" | "personas-en-mano" | "personas-dolares";

/** Lo que piden los interruptores del sitio y la dirección de la página. */
export interface PedidoDeModo {
  /** El modo de una campaña nueva, sin archivo abierto. */
  nueva: ModoDelArmado;
  /**
   * Qué pasa con un archivo de personas que trae montos y ningún premio escrito: con `true` se arma como personas con dólares, y
   * con `false` pide el premio escrito, como siempre.
   */
  archivoConDolares: boolean;
}

/**
 * Lo más que pueden ganar en una campaña de personas con dólares. Cada premio es un envío desde la cuenta de quien organiza, y el
 * servicio que los lleva acepta 10 envíos por cuenta y por día: el pago del servicio de la campaña es uno, y queda uno de margen
 * para un intento que falle.
 */
export const GANAN_MAXIMO_CON_ENVIO = 8;

/**
 * El pedido según los dos interruptores y el parámetro `identidad` de la dirección. Sin anotarse sin billetera, siempre cuentas.
 * Con él y sin las campañas con Google, cuentas, o premio en mano si la dirección pide `persona`. Con los dos, personas con
 * dólares, salvo que la dirección pida `persona` (premio en mano). Solo ese valor exacto cuenta. `cuenta` ya no arma una campaña
 * de cuentas: tendría premios en dólares, y la sala ya no la activa sola. Con los dos interruptores, una campaña nueva nunca es de
 * cuentas.
 */
export function pedidoDeModo(o: { sinBilletera: boolean; conGoogle: boolean; identidad: string | null }): PedidoDeModo {
  if (!o.sinBilletera) return { nueva: "cuentas", archivoConDolares: false };
  if (!o.conGoogle) return { nueva: o.identidad === "persona" ? "personas-en-mano" : "cuentas", archivoConDolares: false };
  const nueva: ModoDelArmado = o.identidad === "persona" ? "personas-en-mano" : "personas-dolares";
  return { nueva, archivoConDolares: true };
}

/** Las dos direcciones de esta misma página para pasar de un modo al otro. */
export interface PasarDeModo {
  /** Al modo de premio en mano: con `identidad=persona`. */
  aEnMano: string;
  /** Al modo por defecto del sitio: sin `identidad` (un `cuenta` de antes no se conserva). */
  aDolares: string;
}

/** La página del armador. */
const DIRECCION_DEL_ARMADOR = "/crear-campana.html";

/**
 * Las dos direcciones del armador con lo demás de la consulta igual (`consulta` es la consulta de la dirección de esta página,
 * con o sin el signo de pregunta): una con `identidad=persona` y otra sin `identidad`. Pura.
 */
export function direccionesDeModo(consulta: string): PasarDeModo {
  const sin = new URLSearchParams(consulta);
  sin.delete("identidad");
  const con = new URLSearchParams(sin);
  con.set("identidad", "persona");
  const escrita = (p: URLSearchParams): string => (p.toString() === "" ? DIRECCION_DEL_ARMADOR : `${DIRECCION_DEL_ARMADOR}?${p.toString()}`);
  return { aEnMano: escrita(con), aDolares: escrita(sin) };
}

/**
 * Lo que el armador recibe del cobro, según el entorno del build y la dirección: lo que se cobra (`eventoDelBuild`) y, con anotarse sin
 * billetera y fuera de la demostración, las dos direcciones para pasar de modo. Sin el cobro no va ninguna de las dos claves y la página es la de siempre. Fuera de la red principal tampoco: el panel
 * cobra el evento solo en ella, y el armador no promete un tamaño, un precio ni un Activar que después nadie cobra.
 */
export function depsDelEvento(
  cobro: CobroDelEvento | null,
  o: { consulta: string; sinBilletera: boolean; demo: boolean; red?: string },
): { evento?: CobroDelEvento; pasarDeModo?: PasarDeModo } {
  if (cobro === null || o.red !== "mainnet") return {};
  const enlaces = o.sinBilletera && !o.demo;
  return { evento: cobro, ...(enlaces ? { pasarDeModo: direccionesDeModo(o.consulta) } : {}) };
}

/**
 * El modo de lo que se está armando. Un archivo abierto manda sobre todo: sin la identidad de personas es de cuentas, con su
 * premio escrito es en mano, y con montos es de personas con dólares si el pedido lo deja y, si no, pide el premio escrito. Sin
 * archivo abierto vale lo pedido, salvo en la demostración: su muestra tiene premios en dólares, así que se arma como una de verdad
 * con dólares, pida lo que pida la dirección, y donde esas campañas no se arman es de cuentas.
 */
export function modoDelFormulario(f: Pick<FormularioDeCampana, "conservado">, pedido: PedidoDeModo, demo: boolean): ModoDelArmado {
  const abierto = f.conservado;
  if (!abierto && demo) return pedido.archivoConDolares ? "personas-dolares" : "cuentas";
  if (!abierto) return pedido.nueva;
  if (abierto.identidad !== "persona") return "cuentas";
  if (abierto.premioEnMano !== undefined) return "personas-en-mano";
  return pedido.archivoConDolares ? "personas-dolares" : "personas-en-mano";
}

/**
 * Lo pedido después de abrir un archivo, que manda sobre la dirección: con el premio escrito es en mano, y con montos es en dólares.
 * También uno a medio armar, que se bajó antes de terminar. Uno de cuentas, o sin premio todavía, deja lo que pedía la dirección.
 */
export function pedidoConArchivo(f: Pick<FormularioDeCampana, "conservado" | "premioEnMano" | "monto">, pedido: PedidoDeModo): PedidoDeModo {
  if (!pedido.archivoConDolares) return pedido;
  let modo = modoDelFormulario(f, pedido, false);
  if (!f.conservado && f.premioEnMano?.trim()) modo = "personas-en-mano";
  else if (!f.conservado && f.premioEnMano === undefined && f.monto !== null) modo = "personas-dolares";
  return modo === "cuentas" || modo === pedido.nueva ? pedido : { ...pedido, nueva: modo };
}

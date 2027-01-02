/**
 * Lo que `src/ingreso/entrada.ts` le ofrece a la página para entrar con la huella, sin exportarlo: lo que ese archivo exporta viaja aunque no
 * se use, y con la bandera apagada no tiene que viajar nada. Lo pone él al bajar.
 */
import type { PuenteDelSitio } from "../ingreso/entrada";
import type { CartelDeLaHuella, EntroConHuella } from "./pedir";

/**
 * El `acepto` de una sesión que abrió la huella: ahí no hubo ninguna línea de los términos a la vista, así que sale junto a la tecla. Es 0 a
 * propósito: un sitio sin esta bandera no la toma por una sesión bien hecha (`esSesionPropia`), la olvida y muestra Entrar. Si la tomara, sin
 * las guardas de este paquete, daría por aceptados los términos y diría que los dólares de la persona son de otra, porque no trae su correo.
 */
export const SIN_ACEPTAR = 0;

export const deLaEntrada: {
  /** La página toma la sesión que abrió la huella. */
  entrar?: (p: PuenteDelSitio, e: EntroConHuella) => void;
  /** Quien entró con la huella no trae su correo: lo confirma con Google, en una ventana que dice para qué. Devuelve si confirmó. */
  confirmar?: (para: "dolares" | "comprar") => Promise<boolean>;
  /** La huella no abrió, con la ventana de entrar ya abierta: lo dice ahí. */
  decir?: (cartel: CartelDeLaHuella) => void;
  /** La portada pidió la huella en esta carga, y la herramienta todavía no tomó lo que contestó: puede haber algo para decir. */
  pidioLaPortada?: boolean;
} = {};

/**
 * Antes de abrir la cuenta de dólares: con el correo se sabe cuál es la de la persona, y quien entró con la huella no lo trae. Lo confirma
 * con Google, y la ventana dice `para` qué. Devuelve si se puede seguir. La pide la persona con un toque: quien llama ya miró que no sea el
 * momento del sorteo (`enPlenoMomento`).
 */
export async function conSuCorreo(s: { address: string; mail?: string } | null, para: "dolares" | "comprar"): Promise<boolean> {
  return !s || !!s.mail || !s.address.startsWith("tk:") || (await deLaEntrada.confirmar?.(para)) === true;
}

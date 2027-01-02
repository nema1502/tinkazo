/**
 * Lo que `src/ingreso/entrada.ts` le ofrece a la página para entrar con la huella, sin exportarlo: lo que ese archivo exporta viaja aunque no
 * se use, y con la bandera apagada no tiene que viajar nada. Lo pone él al bajar.
 */
import type { PuenteDelSitio } from "../ingreso/entrada";
import type { EntroConHuella } from "./pedir";

export const deLaEntrada: {
  /** La página toma la sesión que abrió la huella. */
  entrar?: (p: PuenteDelSitio, e: EntroConHuella) => void;
  /** Quien entró con la huella no trae su correo: lo confirma con Google, en una ventana que dice para qué. Devuelve si confirmó. */
  confirmar?: (para: "dolares" | "comprar") => Promise<boolean>;
} = {};

/**
 * Antes de abrir la cuenta de dólares: con el correo se sabe cuál es la de la persona, y quien entró con la huella no lo trae. Lo confirma
 * con Google, y la ventana dice `para` qué. Devuelve si se puede seguir.
 */
export async function conSuCorreo(s: { address: string; mail?: string } | null, para: "dolares" | "comprar"): Promise<boolean> {
  return !s || !!s.mail || !s.address.startsWith("tk:") || (await deLaEntrada.confirmar?.(para)) === true;
}

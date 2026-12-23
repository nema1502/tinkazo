/**
 * La línea de cuando el servicio de cuentas frena el ingreso por límite, con la cuenta que baja. Se baja con `import()`
 * recién cuando pasa: casi nadie lo ve, y la página del celular no carga nada de esto.
 *
 * Es un diccionario propio: no pasa por el armado del sitio, que mete en el HTML solo las claves que nombran los archivos de
 * la página.
 */

import type { Lang } from "../idioma";
import { sustituir } from "./sustituir";

export const TEXTOS_LIMITE: { es: Record<string, string>; en: Record<string, string> } = {
  es: {
    lmEspera: "Hay mucha gente entrando. Probá en {n} segundos.",
    lmEspera1: "Hay mucha gente entrando. Probá en 1 segundo.",
    lmOtraPestana: "En otra pestaña hay un sorteo o un pago sin terminar. Probá de nuevo cuando termine, o en unos 15 minutos si es una lista sellada que nadie sorteó.",
  },
  en: {
    lmEspera: "Lots of people are signing in. Try again in {n} seconds.",
    lmEspera1: "Lots of people are signing in. Try again in 1 second.",
    lmOtraPestana: "Another tab has an unfinished draw or payment. Try again when it ends, or in about 15 minutes if it is a sealed list nobody drew.",
  },
};

/**
 * La línea del límite con lo que falta, en el idioma de la persona. `otraPestana`: no es el límite sino otra pestaña de este navegador
 * que tiene un sorteo o un pago sin terminar con la cuenta de quien salió (#655). Esa no dice los segundos: el botón vuelve en 15, pero
 * lo que hay que esperar es que la otra termine (#718).
 */
export function textoDeLimite(idioma: Lang, segundos: number, otraPestana = false): string {
  const textos = TEXTOS_LIMITE[idioma];
  if (otraPestana) return textos.lmOtraPestana ?? "";
  return segundos <= 1 ? textos.lmEspera1 ?? "" : sustituir(textos.lmEspera ?? "", { n: String(segundos) });
}

/**
 * La entrada que esperó a otra pestaña (#655, `sesion.ts`) usa la misma cuenta que baja que el límite, que vive en la página del
 * celular: la página no sabe por qué espera, y sumarle un motivo pesaría en la entrada. Lo anota la entrada justo antes de fallar, y la
 * primera cuenta que baja después se queda con ese fin: esa, y la misma pintada de nuevo, dicen que espera a otra pestaña. Un límite
 * de verdad llega recién después, con el botón ya prendido otra vez, y su fin es otro.
 */
let esperaPorOtraPestana = false;
let hastaDeLaOtraPestana: number | null = null;

export function esperarAOtraPestana(): void {
  esperaPorOtraPestana = true;
}

/** Lo que la cuenta que baja necesita de la pantalla de Entrar. */
export interface PiezasDelLimite {
  /** La línea de error: se muestra mientras dura el límite y se esconde al liberarse, salvo la de otra pestaña, que sigue hasta el toque. */
  error: HTMLElement;
  /** El botón de Entrar: apagado mientras dura, y se prende solo al liberarse. Abrir Google sigue pidiendo un toque. */
  entrar: HTMLButtonElement;
  ahora: () => number;
  idioma: () => Lang;
  /** Programa algo con un temporizador que la pantalla apaga al pintarse de nuevo. */
  programar: (f: () => void, ms: number) => number;
}

/**
 * Dice cuánto falta, cada segundo, hasta `hasta` (hora del reloj de la página). La línea se anuncia una sola vez para el
 * lector de pantalla: los números que bajan no se leen cada segundo.
 */
export function contarElLimite(p: PiezasDelLimite, hasta: number): void {
  if (esperaPorOtraPestana) {
    esperaPorOtraPestana = false;
    hastaDeLaOtraPestana = hasta;
  }
  // La página calcula el fin dos veces (al fallar y al pintarse de nuevo): puede diferir en milisegundos.
  const deLaOtraPestana = hastaDeLaOtraPestana !== null && Math.abs(hasta - hastaDeLaOtraPestana) < 1000;
  const faltan = Math.ceil((hasta - p.ahora()) / 1000);
  if (faltan <= 0) {
    // La de la otra pestaña queda a la vista hasta que toquen el botón: lo que hay que esperar puede durar más que la cuenta.
    if (deLaOtraPestana) p.error.textContent = textoDeLimite(p.idioma(), 0, true);
    p.error.hidden = !deLaOtraPestana;
    p.error.removeAttribute("role");
    p.entrar.disabled = false;
    return;
  }
  p.entrar.disabled = true;
  if (p.error.hidden) p.error.setAttribute("role", "status");
  p.error.textContent = textoDeLimite(p.idioma(), faltan, deLaOtraPestana);
  p.error.hidden = false;
  p.programar(() => {
    p.error.removeAttribute("role");
    contarElLimite(p, hasta);
  }, 1000);
}

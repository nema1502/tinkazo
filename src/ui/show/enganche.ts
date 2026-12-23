/**
 * Lo que `draw.ts` le pide a la pantalla nueva del show (#773), sin bajarla: con la bandera apagada esto es lo único que viaja, y
 * todo sigue como siempre. La pantalla baja aparte con la página quieta (`precargarElShow`) y se anota acá.
 */

import { conMundo } from "../../games/cara";
import { sorteoEnMarcha } from "../sorteo-en-marcha";

/** Un show que empieza: qué se juega y entre quiénes. Los nombres, como los lee la sala. */
export interface ShowQueEmpieza {
  readonly nombres: readonly string[];
  /** Quiénes ganan este show, por su puesto en `nombres`. No se muestran hasta el golpe. */
  readonly ganadores: readonly number[];
  /** El premio sellado, con los de cada lugar. */
  readonly premio: string;
  /** El lugar de este show, si van de a uno. */
  readonly lugar?: number;
  /** El lugar (desde cero) de cada uno de `ganadores`, si en este show salen juntos varios premios. */
  readonly lugares?: readonly number[];
  /** Los lugares que ya se vieron. */
  readonly vistos: readonly number[];
  /** Cuántos lugares tiene el sorteo. */
  readonly total: number;
  readonly turnos: boolean;
  readonly stand: boolean;
  /** Al terminar no hay resultado (Ver de nuevo, el celular de quien mira): la escena no guarda el lugar de un QR que no llega. */
  readonly sinResultado?: boolean;
}

/** El resultado, para quedarse en la escena. */
export interface ResultadoParaVer {
  readonly enlace: Promise<string>;
  /** Con el enlace corto en el QR. */
  readonly corto: boolean;
  /** Lo que sigue en la página: queda con el foco al cerrar. */
  readonly volverA: HTMLButtonElement;
  /** Los lugares que la sala ya vio, contando desde cero, y el que acaba de ver. */
  readonly vistos: readonly number[];
  readonly recien: number;
  /** No está, para el lugar `k`. Sin función, no se ofrece. */
  readonly noEsta: ((k: number) => void) | null;
  /** Los lugares que salieron juntos en el último juego, si antes ya se habían visto otros: primero ellos, y después todos. */
  readonly juntos?: readonly number[];
  /** Saca en un solo juego los premios que faltan, si son dos o más. */
  readonly losQueFaltan?: (() => void) | null;
  /** Se pidió ver a todos juntos, con quienes ya habían ganado antes de un reemplazo. */
  readonly verATodos?: boolean;
}

export interface PantallaDelShow {
  /** `premios`: el de cada quien, si en ese juego salen varios. */
  tarjeta(el: HTMLElement, premio: string, premios?: readonly string[]): void;
  empieza(s: ShowQueEmpieza): void;
  /** El show terminó. Si nadie pide el resultado enseguida, la escena se cierra. */
  termina(): void;
  /** Deja el resultado en la escena. `false` si no lo puede mostrar: va el de siempre. */
  resultado(s: ShowQueEmpieza, r: ResultadoParaVer): boolean;
  /** Alguien no estaba y su premio se sortea de nuevo. Con `null`, empieza otro sorteo. */
  noEstaba(quien: { nombre: string; premio: string } | null): void;
  /** El resultado de un Amigo secreto: la lista de personas con su enlace, sin decir a quién le toca quién. */
  amigo(volverA: HTMLButtonElement): boolean;
}

let puesta: PantallaDelShow | null = null;
/** La pantalla nueva, o `null` si no va o todavía no bajó. */
export const pantallaDelShow = (): PantallaDelShow | null => (conMundo() ? puesta : null);
/** Lo que oye la pantalla del mundo: la escena terminó de bajar, y hay que contarle lo que ya había salido. */
export const ESCENA_LISTA = "tinkazo:escena-lista";
export function ponerPantallaDelShow(p: PantallaDelShow | null): void {
  puesta = p;
  if (p) document.dispatchEvent(new Event(ESCENA_LISTA));
}

/** Cada cuánto se vuelve a mirar si el sorteo en marcha terminó, y cuánto se espera para volver a bajarla si falló. */
const MIRAR_MS = 400;
const OTRA_VEZ_MS = [4_000, 20_000] as const;

let faltanPremios = (): boolean => false;
/** `draw.ts` dice si el resultado a la vista tiene premios por mostrar: el show que sigue es del mismo sorteo. */
export function contarPremiosPorVer(pregunta: () => boolean): void {
  faltanPremios = pregunta;
}

/**
 * Del toque de Sortear al último premio de ese sorteo: ahí no se baja ni se anota nada, y termina con la cara con que empezó. El
 * estadio abierto cuenta aparte: la escena fija (`?pose=`) no pasa por el sorteo.
 */
const enPlenoSorteo = (): boolean =>
  sorteoEnMarcha() || document.body.hasAttribute("data-show") || document.querySelector(".game-card") !== null || document.getElementById("stadium")?.style.display === "block" || faltanPremios();

async function conCalma(): Promise<void> {
  while (enPlenoSorteo()) await new Promise((listo) => setTimeout(listo, MIRAR_MS));
}

async function bajar(vez = 0): Promise<void> {
  await conCalma();
  try {
    const m = await import("./show");
    // Pudo empezar un sorteo mientras bajaba: se anota cuando termina.
    await conCalma();
    if (conMundo() && !puesta) await m.montarElShow();
  } catch (e) {
    // Quien la espera (la demo) sigue ya con la de siempre: los otros intentos van aparte.
    const falta = OTRA_VEZ_MS[vez];
    if (falta === undefined) console.warn("[show] queda la pantalla de siempre", e);
    else setTimeout(() => void bajar(vez + 1), falta);
  }
}

let pedida: Promise<void> | null = null, yaContesto = false;

/** La baja con la página quieta, nunca después del toque. Sin la bandera no hace nada. */
export function precargarElShow(): Promise<void> {
  if (!conMundo()) return Promise.resolve();
  // Si la de antes terminó sin ella, quien la pide de nuevo no se queda esperando los otros intentos.
  if (!pedida || (yaContesto && !puesta)) {
    yaContesto = false;
    pedida = bajar().finally(() => (yaContesto = true));
  }
  return pedida;
}

/** Lo que una demo espera por la pantalla nueva: con el wifi trabado arranca igual, con la de siempre. */
export const ESPERA_DE_LA_DEMO_MS = 1_500;

/** La espera hasta `ms` y sigue. Si llega después, queda para el sorteo siguiente. */
export async function esperarElShow(ms = ESPERA_DE_LA_DEMO_MS): Promise<void> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([precargarElShow(), new Promise<void>((listo) => (reloj = setTimeout(listo, ms)))]);
  clearTimeout(reloj);
}

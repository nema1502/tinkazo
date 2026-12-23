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
}

export interface PantallaDelShow {
  /** Entre quiénes va a ser el show que viene. Devuelve con qué saber si ya están sus muñecos, o si acá no van. */
  gente(nombres: readonly string[]): () => boolean;
  tarjeta(el: HTMLElement, premio: string): void;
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

/** La lista del show que viene, si ya se sabe. */
let entran: readonly string[] | null = null;
let puesta: PantallaDelShow | null = null;
/** La pantalla nueva, o `null` si no va o todavía no bajó. */
export const pantallaDelShow = (): PantallaDelShow | null => (conMundo() ? puesta : null);
export function ponerPantallaDelShow(p: PantallaDelShow | null): void {
  puesta = p;
  if (entran) p?.gente(entran);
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
 * estadio abierto cuenta aparte: la escena fija (`?pose=`) no pasa por el sorteo. Con `premios` en falso, solo mientras hay un juego.
 */
export const enPlenoSorteo = (premios = true): boolean =>
  sorteoEnMarcha() || document.body.hasAttribute("data-show") || document.querySelector(".game-card") !== null || document.getElementById("stadium")?.style.display === "block" || (premios && faltanPremios());

async function conCalma(): Promise<void> {
  while (enPlenoSorteo()) await new Promise((listo) => setTimeout(listo, MIRAR_MS));
}

async function bajar(vez = 0): Promise<void> {
  await conCalma();
  try {
    const m = await import("./show");
    // Pudo empezar un sorteo mientras bajaba: se anota cuando termina.
    await conCalma();
    m.montarElShow();
  } catch (e) {
    // Quien la espera (la demo) sigue ya con la de siempre: los otros intentos van aparte.
    const falta = OTRA_VEZ_MS[vez];
    if (falta === undefined) console.warn("[show] queda la pantalla de siempre", e);
    else setTimeout(() => void bajar(vez + 1), falta);
  }
}

let pedida: Promise<void> | null = null;

/** La baja con la página quieta, nunca después del toque. Sin la bandera no hace nada. */
export function precargarElShow(): Promise<void> {
  if (!conMundo()) return Promise.resolve();
  pedida ??= bajar();
  return pedida;
}

/**
 * Ya se sabe entre quiénes va a ser el próximo show. **Todo camino que llega a un juego pasa por acá apenas lo sabe**: la lista que se
 * sella o se retoma, el ejemplo, y el celular de quien mira. Así el juego, la espera y quien gana salen con los muñecos, que durante
 * el juego no se pueden dibujar. Son los de toda la lista, en su orden. Sin la bandera no hace nada.
 */
export function vieneUnShow(nombres: readonly string[]): void {
  if (!conMundo()) return;
  entran = nombres;
  void precargarElShow();
  puesta?.gente(nombres);
}

/** Lo que el ejemplo espera por los muñecos antes de empezar: si tardan más, arranca igual. */
export const ESPERA_DE_LA_GENTE_MS = 6_000;

/** El ejemplo y la escena fija empiezan solos, sin nadie que arme la lista mientras se dibujan: los espera hasta `ms` y sigue. */
export async function esperarALaGente(nombres: readonly string[], ms = ESPERA_DE_LA_GENTE_MS): Promise<void> {
  vieneUnShow(nombres);
  const estan = pantallaDelShow()?.gente(nombres), CADA_MS = 50;
  // Se cuentan las vueltas y no la hora: los auditores paran el reloj de la página.
  for (let van = 0; estan && !estan() && van < ms; van += CADA_MS) await new Promise((listo) => setTimeout(listo, CADA_MS));
}

/** Lo que una demo espera por la pantalla nueva: con el wifi trabado arranca igual, con la de siempre. */
export const ESPERA_DE_LA_DEMO_MS = 1_500;

/** La espera hasta `ms` y sigue. Si llega después, queda para el sorteo siguiente. */
export async function esperarElShow(ms = ESPERA_DE_LA_DEMO_MS): Promise<void> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([precargarElShow(), new Promise<void>((listo) => (reloj = setTimeout(listo, ms)))]);
  clearTimeout(reloj);
}

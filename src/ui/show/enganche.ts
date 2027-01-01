/**
 * Lo que `draw.ts` le pide a la pantalla nueva del show (#773), sin bajarla: con la bandera apagada esto es lo único que viaja, y
 * todo sigue como siempre. La pantalla baja aparte con la página quieta (`precargarElShow`) y se anota acá.
 */

import { conTodosSusEstilos } from "../../carga-con-salida";
import { conMundo } from "../../games/cara";
import type { Logo } from "../../logo";
import { enPlenoSorteo } from "./en-pleno-sorteo";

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
  /** Con el resultado, cada quien va a llevar su No está: la lista le guarda el lugar desde el golpe. */
  readonly conNoEsta?: boolean;
  /** Quienes quedaron de suplentes, por su puesto en `nombres`. El final los nombra debajo de quienes ganaron. */
  readonly suplentes?: readonly number[];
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
  /** Con varios premios No está es una marca, que se pone y se saca con un toque (`../quien-no-esta.ts`). Con uno solo pregunta y llama a `noEsta`. */
  readonly seMarca?: boolean;
  /** Los lugares que salieron juntos en el último juego, si antes ya se habían visto otros: primero ellos, y después todos. */
  readonly juntos?: readonly number[];
  /** Saca en un solo juego los premios que faltan, si son dos o más. */
  readonly losQueFaltan?: (() => void) | null;
  /** Se pidió ver a todos juntos, con quienes ya habían ganado antes de un reemplazo. */
  readonly verATodos?: boolean;
}

export interface PantallaDelShow {
  /** Entre quiénes va a ser el show que viene. Devuelve con qué saber si ya están sus muñecos, o si acá no van. */
  gente(nombres: readonly string[]): () => boolean;
  /** `premios`: el de cada quien, si en ese juego salen varios. */
  tarjeta(el: HTMLElement, premio: string, premios?: readonly string[]): void;
  empieza(s: ShowQueEmpieza): void;
  /** El show terminó. Si nadie pide el resultado enseguida, la escena se cierra. */
  termina(): void;
  /** Deja el resultado en la escena. `false` si no lo puede mostrar: va el de siempre. */
  resultado(s: ShowQueEmpieza, r: ResultadoParaVer): boolean;
  /**
   * Alguien no estaba y su premio se sortea de nuevo: `nombres`, uno por premio, en su orden, y `lugares`, los de esos premios, si se saben.
   * Con `null`, empieza otro sorteo.
   */
  noEstaba(quienes: { nombres: readonly string[]; premio: string; lugares?: readonly number[] | undefined } | null): void;
  /** El resultado de un Amigo secreto: la lista de personas con su enlace, sin decir a quién le toca quién. */
  amigo(volverA: HTMLButtonElement): boolean;
  /** La marca de quien pone los premios, en grande atrás de quienes ganan (`pancarta.ts`), o ninguna. `oscuro`, el que hizo para lo oscuro. */
  marca?(logo: Logo | null, oscuro: Logo | null): void;
  /** Si para ver a todos juntos falta algo por bajar, lo baja (`varios.ts`). Termina también si no llegó. */
  loQueFalta?(): Promise<void>;
}

/** La lista del show que viene, si ya se sabe. */
let entran: readonly string[] | null = null;
let puesta: PantallaDelShow | null = null;
/** La pantalla nueva, o `null` si no va o todavía no bajó. */
export const pantallaDelShow = (): PantallaDelShow | null => (conMundo() ? puesta : null);
/** Lo que oye la pantalla del mundo: la escena terminó de bajar, y hay que contarle lo que ya había salido. */
export const ESCENA_LISTA = "tinkazo:escena-lista";
export function ponerPantallaDelShow(p: PantallaDelShow | null): void {
  puesta = p;
  if (entran) p?.gente(entran);
  if (p) document.dispatchEvent(new Event(ESCENA_LISTA));
}

let quienMira: (lugar?: number) => string | null = () => null;
/** El celular de cada persona dice de quién es: si gana, la escena se lo dice a ella. `lugar`: el de ese show, contando desde uno, si es de uno solo. En la pantalla de la sala no es de nadie. */
export function decirQuienMira(quien: (lugar?: number) => string | null): void {
  quienMira = quien;
}
export const esQuienMira = (persona: string, lugar?: number): boolean => quienMira(lugar) === persona;

/** Cada cuánto se vuelve a mirar si el sorteo en marcha terminó, y cuánto se espera para volver a bajarla si falló. */
const MIRAR_MS = 400;
const OTRA_VEZ_MS = [4_000, 20_000] as const;

/** Ahora no se baja ni se anota nada del show: hay un sorteo a la vista. */
export const hayQueEsperar = (): boolean => enPlenoSorteo();

async function conCalma(): Promise<void> {
  while (hayQueEsperar()) await new Promise((listo) => setTimeout(listo, MIRAR_MS));
}

async function bajar(vez = 0): Promise<void> {
  await conCalma();
  try {
    const m = await conTodosSusEstilos(import("./show"));
    // Pudo empezar un sorteo mientras bajaba: se anota cuando termina.
    await conCalma();
    if (conMundo() && !puesta) await m.montarElShow();
  } catch (e) {
    // Quien la espera (la demo) sigue ya con la de siempre: los otros intentos van aparte.
    const falta = OTRA_VEZ_MS[vez];
    if (falta === undefined) {
      console.warn("[show] queda la pantalla de siempre", e);
      // El que la vuelva a pedir (volvió internet, otro sorteo) empieza de cero.
      pedida = null;
    } else setTimeout(() => void bajar(vez + 1), falta);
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

/**
 * Lo que el ejemplo y la escena fija esperan por los muñecos antes de empezar: si tardan más, arrancan igual. Si a uno solo le falta el
 * suyo, el juego entero va con contornos iguales en lugar de caras, y con segundo y medio pasaba en cinco de los ocho ejemplos de la
 * portada. Mientras tanto la lista se ve y la tecla dice que se prepara.
 */
export const ESPERA_DE_LA_GENTE_MS = 12_000;

/** El ejemplo y la escena fija empiezan solos, sin nadie que arme la lista mientras se dibujan: los espera hasta `ms` y sigue. */
export async function esperarALaGente(nombres: readonly string[], ms = ESPERA_DE_LA_GENTE_MS): Promise<void> {
  vieneUnShow(nombres);
  const estan = pantallaDelShow()?.gente(nombres), CADA_MS = 50;
  // Se cuentan las vueltas y no la hora: los auditores paran el reloj de la página.
  for (let van = 0; estan && !estan() && van < ms; van += CADA_MS) await new Promise((listo) => setTimeout(listo, CADA_MS));
}

/** Lo que un ejemplo espera por la pantalla nueva: con internet lento, antes salía la tarjeta con la cara de siempre. Con el wifi trabado arranca igual. */
export const ESPERA_DE_LA_DEMO_MS = 10_000;

/** Espera algo hasta `ms` de reloj y sigue, también si la página va trabada. */
export async function aLoSumo(que: Promise<void>, ms = ESPERA_DE_LA_DEMO_MS): Promise<void> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([que, new Promise<void>((listo) => (reloj = setTimeout(listo, ms)))]);
  clearTimeout(reloj);
}

/** La espera hasta `ms` y sigue. Si llega después, queda para el sorteo siguiente. */
export const esperarElShow = (ms = ESPERA_DE_LA_DEMO_MS): Promise<void> => aLoSumo(precargarElShow(), ms);

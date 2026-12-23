/**
 * Lo que la página le pide a la cara nueva de las ventanas (#773) sin bajarla: con las banderas apagadas esto es lo único que viaja,
 * nadie pone nada y las ventanas y las tarjetas de Mis sorteos (`../history.ts`) son las de siempre, letra por letra.
 */
import type { Clave } from "../../personajes/clave";

/**
 * Baja lo que viste las ventanas: ya, si la persona llegó directo a la herramienta, o cuando la portada queda en calma, así no le saca
 * lugar a lo que se está dibujando. Si no llega no pasa nada: las ventanas son las de siempre.
 */
export function cuandoVanLasVentanas(bajar: () => Promise<unknown>, yaEntra: boolean): void {
  oirLosToques();
  let fue = false;
  const va = (): void => {
    if (fue) return;
    fue = true;
    bajar().catch((e: unknown) => console.warn("[ventanas] quedan las de siempre", e));
  };
  if (yaEntra) return va();
  // Quien ya está tocando la página puede estar abriendo Entrar: con el dedo apoyado empieza a bajar, sin esperar a la calma.
  document.addEventListener("pointerdown", va, { capture: true, once: true, passive: true });
  if (typeof requestIdleCallback === "function") requestIdleCallback(va, { timeout: 1500 });
  else setTimeout(va, 400);
}

let toque: Element | null = null;
let oyendo = false;

/**
 * Lo último que se tocó en la página, sin contar lo de adentro de una ventana. Se anota desde el arranque: lo que viste las ventanas puede
 * llegar cuando Entrar ya está abierta, y ahí también tiene que saberse si la persona venía de tocar Sortear.
 */
export const ultimoToque = (): Element | null => toque;

export function oirLosToques(): void {
  if (oyendo) return;
  oyendo = true;
  document.addEventListener("click", (e) => {
    if (e.target instanceof Element && !e.target.closest(".modal-back, .cuenta-lista")) toque = e.target;
  }, true);
}

export interface SorteoParaDibujar {
  premio: string;
  /** Quienes ganaron, si se saben y se pueden mostrar. Vacío en un sorteo sin hacer, en Turnos y en Amigo secreto. */
  ganaron: readonly string[];
  /** Quiénes son en su lista, si está en este aparato: el mismo personaje que se vio en el juego. */
  suGente?: SuGente | null;
}

/**
 * Los `cuantos` primeros que ganaron (`../como-se-leyo.ts`): su dibujo, o el número que va en el `data-falta` de su lugar hasta que se
 * sepa quiénes son. Hace falta la lista entera y puede haber doscientos sorteos, así que cada una se arma recién con su tarjeta por verse.
 */
export type SuGente = (cuantos: number, dibujar: (claves: readonly (Clave | null)[]) => string) => string | number;

/** Lo que hace falta de un sorteo guardado para saber quién es cada uno de los que ganaron. */
export interface FilaConSuGente { listHash: string; names?: readonly string[]; winners?: readonly string[]; winnerSpots?: readonly number[] }

export interface CaraDeMisSorteos {
  /** El dibujo de una tarjeta: quien ganó con su premio, o el premio solo. */
  dibujar(s: SorteoParaDibujar): string;
  /** Con la lista ya pintada: lo que pide terminar algo, primero. */
  ordenar(lista: HTMLElement): void;
  /** Quiénes son en su lista, o `null` si no está en este aparato. */
  suGenteDe(fila: FilaConSuGente): SuGente | null;
  /** Con las tarjetas ya escritas: a las que les falta su gente les llega cuando están por verse. */
  ponerLaGente(lista: HTMLElement): void;
}

let cara: CaraDeMisSorteos | null = null;
let repintar: () => void = () => undefined;

export const caraDeMisSorteos = (): CaraDeMisSorteos | null => cara;

/** `cuando`: en qué momento se vuelve a pintar la lista que ya está a la vista. Si no se dice, en el acto. */
export function ponerLaCaraDeMisSorteos(nueva: CaraDeMisSorteos | null, cuando: (pintar: () => void) => void = (pintar) => pintar()): void {
  cara = nueva;
  cuando(() => repintar());
}

/** Mis sorteos dice cómo volver a pintarse si la cara llega después que la lista. */
export function alLlegarLaCara(f: () => void): void {
  repintar = f;
}

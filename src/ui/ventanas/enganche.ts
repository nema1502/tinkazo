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
/** La página anterior se recargó para abrir Entrar, y la persona venía de tocar Sortear. */
let deLaPaginaAnterior = false;
const MARCA_DE_LA_TECLA = "tinkazo.entrar.de-la-tecla";
const LA_TECLA = "#tecla, #btn-freeze, #siguiente";

/**
 * Si la persona venía de tocar Sortear cuando se abrió Entrar: ahí sigue lo suyo, sin saludo. Vale lo último que tocó en la página, sin
 * contar lo de adentro de una ventana, ni un aviso, ni el error del sello con sus botones, que son parte del mismo camino. Se anota desde el arranque: lo que viste las ventanas
 * puede llegar cuando Entrar ya está abierta.
 */
export const vieneDeLaTecla = (): boolean => (toque ? toque.closest(LA_TECLA) !== null : deLaPaginaAnterior);

/** Antes de recargar la página para abrir Entrar: la nueva empieza sin ningún toque, y tiene que saber de dónde venía. */
export function recordarSiVieneDeLaTecla(): void {
  if (!vieneDeLaTecla()) return;
  try {
    sessionStorage.setItem(MARCA_DE_LA_TECLA, "1");
  } catch {
    /* sin almacenamiento, saluda */
  }
}

export function oirLosToques(): void {
  if (oyendo) return;
  oyendo = true;
  try {
    deLaPaginaAnterior = sessionStorage.getItem(MARCA_DE_LA_TECLA) === "1";
    sessionStorage.removeItem(MARCA_DE_LA_TECLA);
  } catch {
    /* sin almacenamiento, saluda */
  }
  document.addEventListener("click", (e) => {
    if (e.target instanceof Element && !e.target.closest(".modal-back, .ent-velo, .cuenta-lista, .wallet-notice, #seal-status")) toque = e.target;
  }, true);
}

export interface SorteoParaDibujar {
  /** Lo que se lleva cada uno de `ganaron`, en su mismo orden. Sin esto, `premio` es de todos. */
  premios?: readonly string[];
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

export interface CaraDeMisSorteos {
  /** El dibujo de una tarjeta: quien ganó con su premio, o el premio solo. */
  dibujar(s: SorteoParaDibujar): string;
  /** Con la lista ya pintada: lo que pide terminar algo, primero. */
  ordenar(lista: HTMLElement): void;
}

let cara: CaraDeMisSorteos | null = null;
let repintar: () => void = () => undefined;

export const caraDeMisSorteos = (): CaraDeMisSorteos | null => cara;

/** Si la lista ya está a la vista, se vuelve a pintar en el acto. */
export function ponerLaCaraDeMisSorteos(nueva: CaraDeMisSorteos | null): void {
  cara = nueva;
  repintar();
}

/** Mis sorteos dice cómo volver a pintarse si la cara llega después que la lista. */
export function alLlegarLaCara(f: () => void): void {
  repintar = f;
}

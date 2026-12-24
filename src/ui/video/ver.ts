/**
 * El botón Ver el video (#748), donde haya algo que compartir: el resultado, Mis sorteos, la página del evento y la de comprobar.
 *
 * Pesa poco y baja aparte (`puerta.ts`): sabe si el aparato puede armar un video y si ese sorteo lo tiene. La pantalla que lo arma y el
 * motor bajan después, cuando alguien toca.
 */

import "./ver.css";
import { esLineaDePersona } from "../../campana/forma-persona";
import { ES_CUENTA } from "../../equipos/modelo";
import { isSecretSanta } from "../../modos/amigo";
import { isTurnOrder } from "../../modos/turnos";
import { esSinSello } from "../../protocol/proof";
import { caminoDelVideo } from "../../video/codificar";
import { MEDIDAS_DEL_VIDEO } from "../../video/tipos";
import { abrirEnElToque, seGrabaEnVivo } from "./sonido-del-toque";
import { tv } from "./textos";

let puede: Promise<boolean> | null = null;
/** Si este aparato puede armar un video. Donde no, no aparece ningún botón: queda la foto. */
export const sePuede = (): Promise<boolean> => (puede ??= caminoDelVideo(MEDIDAS_DEL_VIDEO.vertical).then((c) => {
  seGrabaEnVivo(c === "grabador");
  return c !== null;
}, () => false));

/** Lo que hace falta de un sorteo para saber si tiene video. */
export interface SorteoParaVer {
  readonly names: readonly string[];
  readonly ganadores: readonly string[];
  readonly prize?: string | undefined;
  readonly sinSello?: unknown;
  readonly net?: unknown;
  readonly contract?: unknown;
  readonly id?: unknown;
}

/** Los turnos, el Amigo secreto, uno sin sello y una lista con cuentas o códigos en lugar de nombres no tienen video. */
export function tieneVideo(s: SorteoParaVer): boolean {
  const { names, ganadores, prize = "" } = s, total = ganadores.length;
  return total > 0 && ganadores.every((g) => names.includes(g)) && !esSinSello(s) && !isTurnOrder(names.length, total, prize) && !isSecretSanta(names.length, total, prize) && !names.some((n) => ES_CUENTA.test(n) || esLineaDePersona(n));
}

/** Lo que dice el botón, con su dibujo. El sonido se abre adentro del toque. */
export function vestirElBoton(b: HTMLButtonElement): HTMLButtonElement {
  b.type = "button";
  b.dataset.verVideo = "";
  b.textContent = tv("verVideo");
  b.addEventListener("click", abrirEnElToque);
  return b;
}

/** Los sorteos que manda un botón de compartir, o null si ese no va. */
export type SorteosDe = (compartir: HTMLButtonElement) => readonly SorteoParaVer[] | null | Promise<readonly SorteoParaVer[] | null>;

/**
 * Pone Ver el video después de cada botón de compartir cuyos sorteos lo tengan. Lleva los mismos datos que el de al lado, así lo atiende
 * quien atiende a ese, que sabe por `data-ver-video` que hay que abrir directo en el video.
 */
export function ponerAlLado(caja: ParentNode, selector: string, sorteosDe: SorteosDe): void {
  for (const compartir of caja.querySelectorAll<HTMLButtonElement>(selector)) {
    if (compartir.disabled || "verVideo" in compartir.dataset) continue;
    const poner = (sorteos: readonly SorteoParaVer[] | null): void => {
      const sigue = compartir.nextElementSibling;
      if (!sorteos?.length || !sorteos.every(tieneVideo) || (sigue instanceof HTMLElement && "verVideo" in sigue.dataset)) return;
      const b = compartir.cloneNode(false) as HTMLButtonElement;
      b.removeAttribute("id");
      delete b.dataset.principal;
      delete b.dataset.i;
      // Nunca compite con Compartir: donde ese es la tecla, este es el botón de al lado.
      if (b.classList.contains("s-tecla")) b.classList.replace("s-tecla", "s-boton");
      b.classList.remove("primary");
      b.classList.add("ghost", "vd-ver");
      compartir.after(vestirElBoton(b));
    };
    const sorteos = sorteosDe(compartir);
    if (sorteos instanceof Promise) void sorteos.then(poner, () => undefined);
    else poner(sorteos);
  }
}

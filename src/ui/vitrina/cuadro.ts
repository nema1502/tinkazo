import type { Game } from "../../state";
import type { Zona } from "../../games/largadas/tipos";
import { monitorGrande, pantallaFina, parada, pide } from "../mundo/piezas";
import { enNavidad } from "./en-vivo";
import { EN_ALTA, EN_CORTA, PARADO } from "./formas";

/**
 * El cuadro del juego detrás de la herramienta en un celular parado. La foto que espera al 3D y el 3D se arman en la misma caja, con las
 * figuras en el mismo lugar de ella: así, cuando él llega, la escena es la misma en cualquier celular. La caja cubre el lugar y sube lo que
 * haga falta para que las figuras queden justo debajo de los botones del juego, que les tapaban la cara. Lo que sobra se corta.
 *
 * Hay tres formas, y tres fotos de cada juego: la alta, la de un celular con las barras del navegador a la vista, y la de uno bajo, donde
 * entre los botones y los premios queda muy poco. Si cambian, se sacan otra vez con `scripts/capturas-largada.mjs`.
 */
export interface Forma {
  /** Lo que lleva el nombre de su foto. */
  readonly foto: "" | "-baja" | "-corta";
  /** Su alto. Las tres tienen el mismo ancho, `ANCHO`. */
  readonly h: number;
  /** Dónde van las figuras: debajo de los botones y arriba de los premios. Quedan centradas, a `x0` de cada lado. */
  readonly x0: number;
  readonly y0: number;
  readonly y1: number;
}
export const ANCHO = 390;
export const ALTA: Forma = { foto: "", h: 608, x0: 12, y0: 304, y1: 534 }, BAJA: Forma = { foto: "-baja", h: 479, x0: 26, y0: 283, y1: 426 }, CORTA: Forma = { foto: "-corta", h: 500, x0: 120, y0: 342, y1: 408 };

/** Qué parte del alto de la pantalla es el lugar del juego (`.mu-capas`, en `../mundo/mundo.css`). */
export const LUGAR = 0.72;

/** Desde dónde el lugar ya no se ve: ahí termina de fundirse, en esa misma hoja. */
const FUNDIDO = 0.71;
/** En un celular bajo, cuánto hay del borde de arriba de los premios al de abajo de la pantalla. */
const DE_LOS_PREMIOS = 235;

/**
 * La forma que tiene el cuadro ahora, según `formas.ts`. En una tableta, en la compu y con el celular acostado no hay. La decide solo
 * `ponerEnSuCuadro`: la caja, la foto y las figuras hablan siempre de la misma.
 */
let forma: Forma | null = null;

/**
 * El final del nombre de la foto nítida de un juego en esta pantalla (`src/sitio/mundos/`): ancha en la compu y con el celular acostado, y en una
 * tableta o un televisor parados, parada y al doble. En un celular parado de pantalla fina es la de este cuadro, y la ruleta tiene además la suya
 * con los adornos de Navidad. La de la carrera es siempre la de la portada, que ya bajó: sus adornos llegan con el 3D. La casi cuadrada, estirada, se ve borrosa: queda para un celular común, salvo en la carrera y el
 * Toborochi, que tienen su alta y su grande.
 */
export function suFoto(juego: Game): string {
  const enDosFormas = juego === "race" || juego === "toborochi";
  if (!parada()) return enDosFormas && monitorGrande() ? "-grande" : "-ancho";
  if (!pantallaFina() && !monitorGrande()) return enDosFormas ? "-alto" : "";
  return forma ? `-largada${forma.foto}${juego === "wheel" && enNavidad() ? "-navidad" : ""}` : "-nitida";
}

/**
 * Se giró el celular o cambió su alto: la foto que está puesta pasa a ser la de la forma de ahora. Entra recién cuando ya bajó, así no parpadea.
 * La del otro tema, que no se ve, la baja el navegador si hace falta.
 */
export function ponerSuFoto(capa: HTMLElement, foto: (tema: string) => string): void {
  capa.querySelectorAll<HTMLImageElement>(".vit-marco img").forEach((img, i) => {
    const de = foto(i ? "-light" : "");
    if ((img.dataset.va ??= img.getAttribute("src") ?? "") === de) return;
    img.dataset.va = de;
    if (img.loading === "lazy") return void (img.src = de);
    const nueva = new Image();
    nueva.addEventListener("load", () => {
      if (img.dataset.va === de) img.src = de;
    }, { once: true });
    nueva.src = de;
  });
}

/** Hasta dónde bajan los botones del juego desde arriba. Sin ellos a la vista (Amigo invisible), donde estaban. */
let botones = 273;
/** En la forma del cuadro, desde dónde quedan debajo de los botones. */
let libre = 0;

/**
 * Le da al lugar de los juegos la caja de su foto, centrada y con las figuras seis puntos debajo de los botones. Lo justo para cubrir el lugar, y
 * crece solo si los botones bajaron, o en la forma corta para usar lo que haya hasta los premios. Nunca tanto como para sacar a alguien por los
 * costados ni para dejar los pies donde el lugar ya se fundió. En las demás pantallas queda como dice su hoja. Se llama cada vez que los
 * botones se pudieron mover.
 */
export function ponerEnSuCuadro(capas: HTMLElement): void {
  const b = document.querySelector(".mu-abajo")?.getBoundingClientRect();
  forma = pide(PARADO) ? (pide(EN_CORTA) ? CORTA : pide(EN_ALTA) ? ALTA : BAJA) : null;
  // El fondo no se corre con la hoja, y los botones sí.
  if (b?.height) botones = b.bottom + (capas.closest(".mu-hoja")?.scrollTop ?? 0);
  // En la corta los premios van a la derecha: en el medio, el lugar para sumar uno tapaba a quienes juegan.
  capas.closest(".mu-hoja")?.toggleAttribute("data-corta", forma === CORTA);
  if (!forma) return void (capas.style.cssText = "");
  const { h, x0, y0, y1 } = forma, desde = botones + 6, llena = Math.max(innerWidth / ANCHO, (innerHeight * LUGAR) / h);
  const crece = forma === CORTA ? Math.min(1.35, (innerHeight - DE_LOS_PREMIOS - desde) / (y1 - y0)) : Math.min(desde / y0, innerWidth / (ANCHO - 2 * x0), (innerHeight * 0.66) / y1);
  const de = Math.max(llena, crece), w = Math.round(ANCHO * de), arriba = Math.min(0, Math.max(desde - y0 * de, innerHeight * FUNDIDO - h * de));
  libre = (desde - arriba) / de;
  capas.style.cssText = `left:${Math.round((innerWidth - w) / 2)}px;top:${Math.round(arriba)}px;width:${w}px;height:${Math.round(h * de)}px;--sube:${-Math.round(arriba)}px`;
}

/**
 * Dónde van las figuras en un lugar de `w` por `h`. En la compu y con el celular acostado, a lo ancho y grande, detrás de todo. En un celular
 * parado, donde están en su foto, y si un aviso bajó los botones más de lo que la caja puede seguirlos, más chicas y debajo de ellos. En una
 * tableta parada, debajo de los botones.
 */
export function figurasEn(w: number, h: number): Zona {
  if (innerWidth >= 1100 || w > h) return { x0: w * 0.07, y0: h * 0.2, x1: w * 0.93, y1: h * 0.8 };
  const de = w / ANCHO;
  if (!forma) return { x0: 10, y0: Math.max(h * 0.36, botones + 6), x1: w - 10, y1: h * 0.8 };
  const { x0, y0, y1 } = forma;
  // Un punto de más es el redondeo de la caja.
  return { x0: x0 * de, y0: (libre > y0 + 1 ? Math.min(libre, y1 - (y1 - y0) * 0.6) : y0) * de, x1: w - x0 * de, y1: y1 * de };
}

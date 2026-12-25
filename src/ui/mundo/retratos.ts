import { enLoMinimo, vanLosRetratos } from "../../games/tres/gente/aparato";
import type { Pose } from "../../games/tres/gente/gente";
import type { Clave } from "../../personajes/clave";
import { crearMemoria } from "../../personajes/memoria";
import { alDejarlos, cuandoSePuede, hayRetratos, pedirRetratos, retratoDeLaLista, seDejaron } from "../../personajes/retrato";
import { SOMBRA } from "../../personajes/sombra";
import { figuraSvg } from "../../personajes/svg";
import { enPlenoSorteo } from "../show/en-pleno-sorteo";
import { TONOS_DE_LA_FILA } from "../../personajes/tonos";
import { sorteoEnMarcha } from "../sorteo-en-marcha";
import { animar, dibujar, nodo, quieto } from "./piezas";

/**
 * La gente de la herramienta con la cara de su muñeco (#773): cada lugar muestra una sombra lisa y, cuando el retrato de esa persona está
 * hecho, su muñeco entra con un fundido corto. El cuadrado es el mismo, así que nada se mueve, y nadie sale primero dibujado de otra manera.
 *
 * Sin 3D, o con la conexión lenta mientras el juego no bajó, va la figura en color.
 */

/** El aire de quien está atrás: de qué color y cuánto lo tapa, de 0 a 1. */
export type Aire = readonly [color: string, cuanto: number];

/** Se está sellando, o el sorteo ya va y todavía no hay juego. */
const empezo = (): boolean => sorteoEnMarcha() || document.body.hasAttribute("data-mundo-sella");
/** Quien ganó está en la pantalla: la escena de la cara nueva o la de siempre. */
const seAnuncia = (): boolean => document.querySelector(".sg, .pantalla") !== null;
/** Del toque de Sortear al final del anuncio, con los premios que falten: los cuadros son suyos. */
const hayJuego = (): boolean => empezo() || enPlenoSorteo() || seAnuncia();
/** Hay un juego y todavía no dijo quién ganó: ahí no se dibuja ni lo que alguien espera. */
const seJuega = (): boolean => empezo() || (enPlenoSorteo(false) && !seAnuncia());

/** La página que muestra gente dice cuándo se puede. */
export function prepararRetratos(): void {
  cuandoSePuede(() => !hayJuego(), vanLosRetratos, seJuega, enLoMinimo);
  alDejarlos(() => document.querySelectorAll(".mu-retrato").forEach((r) => r.parentElement && aSuFigura(r.parentElement)));
}

/** Copia el retrato en un lienzo de la página, a la medida en que se ve. */
export function copiar(r: HTMLCanvasElement, lado: number, aire?: Aire): HTMLCanvasElement {
  const c = nodo("canvas", "fig mu-retrato"), p = c.getContext("2d"), px = Math.min(r.width, Math.max(24, Math.round(lado * Math.min(3, window.devicePixelRatio || 1))));
  c.width = c.height = px;
  c.setAttribute("aria-hidden", "true");
  if (!p) return c;
  p.imageSmoothingQuality = "high";
  p.drawImage(r, 0, 0, px, px);
  if (aire && aire[1] > 0) {
    // Quien está atrás asoma por encima de los de adelante: su borde de abajo se funde, así no se ve dónde termina.
    const pie = p.createLinearGradient(0, px * 0.74, 0, px * 0.97);
    pie.addColorStop(0, "rgb(0 0 0 / 0)");
    pie.addColorStop(1, "#000");
    p.globalCompositeOperation = "destination-out";
    p.fillStyle = pie;
    p.fillRect(0, 0, px, px);
    p.globalCompositeOperation = "source-atop";
    p.globalAlpha = aire[1];
    p.fillStyle = aire[0];
    p.fillRect(0, 0, px, px);
  }
  return c;
}

/** El lado de los de la lista (`LADO`). Con cientos de personas los hay más chicos, para los juegos. */
const NITIDO = 128;

export interface EnSuLugar {
  /** El lado del cuadrado en la página, en píxeles. */
  readonly lado: number;
  readonly aire?: Aire;
}
/** Quién está en cada lugar de la página, y cómo se ve ahí. */
const lugares = new WeakMap<HTMLElement, EnSuLugar & { readonly clave: Clave | null }>();

/** Ese lugar se corrió, o le cambió la luz: el retrato que está por llegar sale como se ve ahora. */
export function mudar(caja: HTMLElement, o: EnSuLugar): void {
  const q = lugares.get(caja);
  if (q) lugares.set(caja, { ...o, clave: q.clave });
}

/** El lienzo del retrato de alguien se suelta: queda su sombra, o su figura si los retratos ya no van. Si estaba por llegar, ya no se cuelga ahí: lo pide de nuevo quien vuelva a mostrar ese lugar. */
export function aSuFigura(caja: HTMLElement): void {
  const q = lugares.get(caja);
  if (q && esRetrato(caja)) sinRetrato(caja, q.clave, q.aire);
  lugares.delete(caja);
}

/** ¿Ya se ve el retrato en ese lugar? */
export const esRetrato = (caja: Element | null): boolean => caja?.querySelector(".mu-retrato") != null;

/** Pone a alguien con su figura y nada más, aunque su retrato esté hecho o en camino: donde no entran los de todos, nadie va distinto. */
export function ponerFigura(caja: HTMLElement, clave: Clave | null): void {
  lugares.delete(caja);
  dibujar(caja, clave === null ? SOMBRA : figuraSvg(clave, "chico"));
}

/** Cada cuánto se vuelve a pedir un muñeco que no llegó, en ms, y cuántas veces. */
const OTRA_VEZ_MS = 5000, INSISTE = 15;
/** Su muñeco puede llegar: ahora, o en un rato si lo que falló fue de un momento. */
export const puedeLlegar = (): boolean => hayRetratos() || (vanLosRetratos() && !seDejaron());

/** Su sombra mientras su muñeco puede llegar. Donde no van, su figura en color. */
function sinRetrato(caja: HTMLElement, clave: Clave | null, aire?: Aire, van = puedeLlegar()): void {
  dibujar(caja, clave === null || van ? SOMBRA : figuraSvg(clave, "chico", undefined, aire && TONOS_DE_LA_FILA));
}

/** Pone a alguien en `caja`: su retrato, o su sombra mientras el retrato no está. Sin `pide`, no se pide nada. */
export function ponerPersona(caja: HTMLElement, clave: Clave | null, o: EnSuLugar, pide = true): void {
  const r = retratoDeLaLista(clave);
  lugares.set(caja, { ...o, clave });
  if (r) caja.replaceChildren(copiar(r, o.lado, o.aire));
  else sinRetrato(caja, clave, o.aire);
  // El chico ya es su muñeco: se ve mientras llega el nítido.
  if (r && r.width >= Math.min(NITIDO, o.lado * (window.devicePixelRatio || 1))) return;
  if (!pide || clave === null || !puedeLlegar()) return;
  const pedir = (quedan: number): void => void pedirRetratos([clave]).then(([hecho]) => {
    // Mientras tanto ese lugar pudo pasar a ser de otra persona, o ya tenerlo.
    const ahora = lugares.get(caja);
    if (ahora?.clave !== clave || (esRetrato(caja) && !r)) return;
    if (!hecho) {
      if (r) return;
      // Si fue de un momento sigue su sombra y se lo pide de nuevo. Si al final acá no se pudo, su figura.
      const sigue = quedan > 0 && puedeLlegar();
      sinRetrato(caja, clave, ahora.aire, sigue);
      if (sigue) setTimeout(() => lugares.get(caja)?.clave === clave && pedir(quedan - 1), OTRA_VEZ_MS);
      return;
    }
    const vieja = caja.firstElementChild, nueva = copiar(hecho, ahora.lado, ahora.aire);
    if (!vieja || quieto()) return caja.replaceChildren(nueva);
    // Una encima de la otra mientras dura el fundido: el lugar es el mismo y nada se corre.
    caja.append(nueva);
    caja.classList.add("mu-cambia");
    fundir(vieja, nueva, () => {
      caja.classList.remove("mu-cambia");
      if (nueva.parentElement === caja) caja.replaceChildren(nueva);
    });
  });
  pedir(INSISTE);
}

function fundir(vieja: Element, nueva: Element, despues: () => void): void {
  void animar(vieja, [{ opacity: 1 }, { opacity: 0 }], 220, { fill: "both" });
  void animar(nueva, [{ opacity: 0 }, { opacity: 1 }], 220).then(despues);
}

/** Los de cuerpo entero son pocos y grandes: van aparte, para no sacar de la memoria a los de la lista. */
const ENTEROS = /* @__PURE__ */ crearMemoria<HTMLCanvasElement | null>(12 * 1024 * 1024);
/** Dónde va en el cuadrado de la figura: quien gana deja a un costado el lugar de lo que levanta (`EN_ALTO`), y saludando lo llena. */
const EN_EL_CUADRO: Readonly<Partial<Record<Pose, string>>> = { gana: "position:absolute;left:-1.3%;bottom:-2%;width:84%;height:auto", saluda: "position:absolute;left:0;bottom:-3%;width:100%;height:auto" };

export interface DeCuerpoEntero {
  readonly pose: "gana" | "saluda";
  /** El lado del cuadrado en la página, en píxeles. */
  readonly lado: number;
  /** En dorado: solo quien ganó, con el resultado a la vista. */
  readonly oro?: boolean;
  /** A qué segundo de su pose se lo retrata. A quien saluda, con los ojos abiertos (`personajes/despierta.ts`). */
  readonly hora?: number;
  /** Alguien lo está mirando un momento: no espera turno. */
  readonly ya?: boolean;
  /** Acaba de ganar, y su lugar se ve cuando se cierre el anuncio: se hace con la fiesta ya andada, o apenas se cierra. */
  readonly recien?: boolean;
}
/** A los cuántos ms del anuncio quien ganó ya baila, con su premio y su nombre leídos. En lo más justo se espera a que se cierre. */
const YA_FESTEJO_MS = 5000;
const trasElAnuncio = (hace: () => void, hasta = enLoMinimo() ? Infinity : performance.now() + YA_FESTEJO_MS): void =>
  void (seAnuncia() && performance.now() < hasta ? setTimeout(() => trasElAnuncio(hace, hasta), 300) : hace());

/**
 * Pone a alguien de cuerpo entero en `caja`, en el lugar de la figura que haya. Mientras su muñeco viene, de esa figura se ve la sombra, y
 * si al final acá no se pudo, vuelve. Lo demás que haya ahí, como el premio, no se toca.
 */
export function ponerEntero(caja: HTMLElement, clave: Clave | null, { pose, lado, oro = false, hora = 0.7, ya = false, recien = false }: DeCuerpoEntero): void {
  const figura = caja.querySelector<SVGElement>(":scope > .fig");
  if (clave === null || !puedeLlegar()) return;
  // Pocos tamaños, así el mismo sirve en la fila y en su ventana.
  const pide = lado * Math.min(2, window.devicePixelRatio || 1), mide = [160, 256, 384].find((m) => m >= pide) ?? 512, llave = [pose, oro, mide, clave].join("|");
  const poner = (r: HTMLCanvasElement, deUna: boolean): void => {
    const nueva = copiar(r, mide);
    nueva.style.cssText = EN_EL_CUADRO[pose] ?? "";
    if (figura) figura.replaceWith(nueva);
    else caja.prepend(nueva);
    if (!deUna && !quieto()) void animar(nueva, [{ opacity: 0 }, { opacity: 1 }], 260);
  };
  const hecho = ENTEROS.pedir(llave, () => null, () => Infinity);
  if (hecho) return poner(hecho, true);
  if (figura) figura.style.filter = "brightness(0) opacity(.22)";
  const pedir = async (sinTurno: boolean): Promise<HTMLCanvasElement | null> => (await pedirRetratos([clave], { vista: "entero", pose, hora, oro, lado: mide, ya: sinTurno }))[0] ?? null;
  const llega = (r: HTMLCanvasElement | null, quedan = INSISTE): void => {
    if (r) ENTEROS.pedir(llave, () => r, () => mide * mide * 4);
    // Mientras tanto ese lugar pudo cambiar.
    if (figura ? figura.parentElement !== caja : caja.querySelector(":scope > .fig")) return;
    if (r) poner(r, false);
    // Si fue de un momento, sigue su sombra y se lo pide de nuevo.
    else if (quedan > 0 && caja.isConnected && puedeLlegar()) setTimeout(() => void pedir(ya).then((otro) => llega(otro, quedan - 1)), OTRA_VEZ_MS);
    else if (figura) figura.style.filter = "";
  };
  if (!recien) return void pedir(ya).then((r) => llega(r));
  // Si justo empezó otro juego, espera su turno.
  trasElAnuncio(() => void pedir(true).then((r) => r ?? (hayRetratos() ? pedir(false) : null)).then((r) => llega(r)));
}

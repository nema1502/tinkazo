import { sinGrabar } from "../ensayo-modo";
import { conMundo } from "../games/cara";
import { app, type Frozen } from "../state";
import { premiosDistintos } from "./orden-de-premios";

/**
 * Cómo salen los premios (#809): todos en un juego, o un juego para cada uno. Siempre hay algo elegido: el mismo premio para varios
 * sale en un solo juego, y premios distintos van de a uno. Lo que la persona elige a mano manda, y vuelve con la lista al recargar.
 * Es de esa lista: al sellarla se gasta, y el sorteo que sigue empieza con lo que viene elegido.
 *
 * Es presentación, como el juego: no entra en lo que se sella y no cambia quién gana. Se decide al sellar (`Frozen.enUnJuego`) y
 * desde ahí no se mueve, porque con eso arrancan los celulares que miran. Queda anotado en este navegador, así un sorteo retomado
 * después de recargar sale como lo esperan esos celulares. En otro aparato no hay nada anotado: ahí sale como venía elegido para esos
 * premios, que es lo que esos celulares esperan salvo que se haya tocado la otra.
 *
 * Se elige en la pantalla del mundo. Sin ella no hay dónde, y los premios van de a uno, como siempre.
 */
export type ComoSalen = "juntos" | "deAUno";

const ELEGIDO = "tinkazo.como-salen";
const SELLADOS = "tinkazo.en-un-juego";
/** Cuántos sorteos sellados se recuerdan: alcanza para los que quedaron a medias. */
const RECORDAR = 40;

/**
 * Desde cuándo se elige cómo salen los premios, en segundos: las 20:30 del 23 de diciembre de 2026 en Bolivia, cuando se publica el sitio que
 * lo trae. Una lista sellada antes, sin nada anotado, la siguen celulares que esperan los premios de a uno. Una sellada después, los que su
 * enlace mandó a verlos como venían elegidos, también si se retoma en otro aparato un rato más tarde. Es una hora escrita y no la del armado:
 * si el sitio se vuelve a armar esa noche, un sorteo sellado en el medio se tiene que retomar igual.
 */
export const SE_ELIGE_DESDE_S = Date.UTC(2026, 11, 24, 0, 30) / 1000;

let elegido: ComoSalen | null | undefined;
/** Los sorteos retomados que se sellaron antes, sin nada anotado. */
const deAntes = new WeakSet<Frozen>();

const esModo = (v: unknown): v is ComoSalen => v === "juntos" || v === "deAUno";

function loElegido(): ComoSalen | null {
  if (elegido !== undefined) return elegido;
  elegido = null;
  try {
    const v = sinGrabar() ? null : sessionStorage.getItem(ELEGIDO);
    if (esModo(v)) elegido = v;
  } catch {
    /* sin almacenamiento, dura lo que la página */
  }
  return elegido;
}

/** Lo que viene elegido para esos premios, escritos como se van a sellar. */
export const comoVienen = (premio: string): ComoSalen => (premiosDistintos(premio) ? "deAUno" : "juntos");

/** Cómo salen los premios que se están armando. */
export const comoSalen = (premio: string): ComoSalen => loElegido() ?? comoVienen(premio);

/** Un toque en la ventana de los premios. */
export function elegirComoSalen(c: ComoSalen): void {
  elegido = c;
  try {
    if (!sinGrabar()) sessionStorage.setItem(ELEGIDO, c);
  } catch {
    /* ídem */
  }
  // La vitrina de juegos dice la frase del juego con uno o con varios ganadores.
  document.dispatchEvent(new Event("tinkazo:como-salen"));
}

/** Empieza otro sorteo: vuelve a mandar lo que viene elegido. */
export function olvidarComoSalen(): void {
  elegido = null;
  try {
    if (!sinGrabar()) sessionStorage.removeItem(ELEGIDO);
  } catch {
    /* ídem */
  }
}

/** ¿Van todos en un juego? Con la lista sellada, lo que se decidió al sellar. Antes, lo que se sellaría. */
export const salenJuntos = (premio: string): boolean => (app.frozen ? app.frozen.enUnJuego === true : conMundo() && comoSalen(premio) === "juntos");

const clave = (f: Pick<Frozen, "listHash" | "round">): string => `${f.listHash}:${f.round}`;
/** Los sellados en este navegador, con si van todos en un juego. */
type Anotado = readonly [clave: string, enUnJuego: boolean];
function anotados(): Anotado[] {
  try {
    const l = JSON.parse(localStorage.getItem(SELLADOS) ?? "[]") as unknown;
    return Array.isArray(l) ? l.filter((x): x is Anotado => Array.isArray(x) && typeof x[0] === "string" && typeof x[1] === "boolean") : [];
  } catch {
    return [];
  }
}

/**
 * La lista se acaba de sellar: queda decidido. `pueden` es si sus premios podían ir de a uno (`puedenIrDeAUno`): los que no, salen
 * como siempre y sin nada decidido, porque no había qué elegir. Un sorteo retomado ya lo trae si quedó anotado (`retomarComoSalen`).
 */
export function decidirComoSalen(f: Frozen, pueden: boolean): void {
  if (f.enUnJuego !== undefined) return;
  if (pueden) f.enUnJuego = conMundo() && !deAntes.has(f) && comoSalen(f.prize) === "juntos";
  if (sinGrabar()) return;
  olvidarComoSalen();
  if (f.enUnJuego !== undefined) anotarComoSalen(f, f.enUnJuego);
}

/** Queda anotado en este navegador si los premios de ese sorteo van todos en un juego. */
export function anotarComoSalen(f: Pick<Frozen, "listHash" | "round">, enUnJuego: boolean): void {
  try {
    localStorage.setItem(SELLADOS, JSON.stringify([...anotados().filter(([k]) => k !== clave(f)), [clave(f), enUnJuego]].slice(-RECORDAR)));
  } catch {
    /* sin almacenamiento, un sorteo retomado sale como venía elegido */
  }
}

/**
 * Un sorteo retomado sale como se decidió al sellarlo. Sin nada anotado (se retoma en otro aparato) lo decide `decidirComoSalen` con
 * lo que viene elegido para esos premios, y no con lo que se tocó para la lista que se estaba armando acá. Uno sellado antes de que se
 * pudiera elegir va de a uno, como lo esperan los celulares que ya lo miran.
 */
export function retomarComoSalen(f: Frozen): void {
  olvidarComoSalen();
  const suyo = anotados().find(([k]) => k === clave(f));
  if (suyo) f.enUnJuego = suyo[1];
  else if (f.ts < SE_ELIGE_DESDE_S) deAntes.add(f);
}

/** El sello se suelta para cambiar la misma lista: lo que se había elegido a mano vuelve con ella. Con un premio o en un orden no había qué elegir. */
export function reponerComoSalen(f: Frozen): void {
  if (f.enUnJuego === undefined || !conMundo()) return;
  const era: ComoSalen = f.enUnJuego ? "juntos" : "deAUno";
  if (era !== comoVienen(f.prize)) elegirComoSalen(era);
}

/** Lo elegido volvió a la pestaña con su lista: se lee de nuevo. */
export function olvidarComoSalenLeido(): void {
  elegido = undefined;
}

/** Para las pruebas: como una página recién abierta. */
export function comoSalenDeCero(): void {
  elegido = undefined;
}

/**
 * Los muñecos del video, hechos antes del primer cuadro: la cara de cada quien para su ventanilla y para el rótulo de su nombre, la gente
 * del público con los brazos a tres alturas, y quien ganó bailando. Son los mismos de los juegos y de la foto.
 *
 * Van todos o ninguno. Si falta uno, o el aparato no puede, cada escena usa la figura de siempre. Se arma con el sorteo terminado.
 */

import { vanLosRetratos } from "../games/tres/gente/aparato";
import type { Pose } from "../games/tres/gente/gente";
import type { Clave } from "../personajes/clave";
import { LADO, pedirRetratos, TODOS } from "../personajes/retrato";
import type { Tonos } from "../personajes/tonos";
import type { Pincel } from "./tipos";

/** A quién hace falta dibujar: su clave, o nada si no tiene un nombre que mostrar. */
type Quien = Clave | null;

export interface Munecos {
  /** La cabeza y los hombros, en un cuadrado. */
  cara(k: Quien): HTMLCanvasElement | null;
  /** De pies a cabeza en el público, con los brazos a esa altura, perdido en ese aire. */
  delPublico(k: Quien, brazos: number, aire: Tonos["aire"]): HTMLCanvasElement | null;
  /** Quien ganó, en el momento `fase` de su baile, de 0 a 1. */
  gana(k: Quien, fase: number): HTMLCanvasElement | null;
}

/** Lo que mide un muñeco de cuerpo entero, en sus unidades: el cuadrado de su dibujo, dónde pisa y a qué altura le quedan las manos. */
export const CUERPO = { cuadro: 72, pisa: 2, manos: 62 } as const;
/** Cuántos del público se ven, como mucho: tres filas. */
const PUBLICO = 48;
const LADO_DEL_PUBLICO = 160;
/** Lo que hace cada uno según la altura de los brazos. */
const BRAZOS: readonly (readonly [pose: Pose, hora: number])[] = [["quieto", 0.4], ["aplaude", 0.5], ["alienta", 0.9]];
/** Los cuadros del baile de quien ganó, y lo que dura una vuelta (`poses.ts`). */
const CUADROS = 8, VUELTA = (2 * Math.PI) / 3;

/** De a cuántos se piden: entre un grupo y otro se avisa cuánto va y se mira si alguien tocó Cancelar. */
const DE_A = 12;

export interface AlHacerlos {
  /** Sin mirar si el aparato puede. */
  readonly siempre?: boolean;
  /** Para dejarlos a la mitad: falla con el motivo de la señal. */
  readonly senal?: AbortSignal;
  /** De 0 a 1, para mostrar cuánto va. */
  alAvanzar?(k: number): void;
}

export async function munecosDe(caras: readonly Quien[], ganan: readonly number[], { siempre = false, senal, alAvanzar }: AlHacerlos = {}): Promise<Munecos | null> {
  if (!siempre && !vanLosRetratos()) return null;
  const unicos = [...new Set(caras)].filter((k): k is Clave => k !== null), publico = unicos.slice(0, PUBLICO + ganan.length), ganadores = [...new Set(ganan.map((i) => caras[i] ?? null))].filter((k): k is Clave => k !== null);
  // Con más gente de la que entra, las caras son las figuras de todos: que nadie tenga la suya distinta por su lugar en la lista.
  const conCara = unicos.length <= TODOS ? unicos : [], total = CUADROS * ganadores.length + BRAZOS.length * publico.length + conCara.length, hechos = new Map<string, HTMLCanvasElement>();
  let listos = 0;
  const hacer = async (que: string, quienes: readonly Clave[], op: Parameters<typeof pedirRetratos>[1]): Promise<boolean> => {
    for (let desde = 0; desde < quienes.length; desde += DE_A) {
      const van = quienes.slice(desde, desde + DE_A), r = await pedirRetratos(van, { ...op, ya: true });
      senal?.throwIfAborted();
      if (!r.every(Boolean)) return false;
      r.forEach((c, i) => c && hechos.set(que + van[i], c));
      alAvanzar?.((listos += van.length) / total);
    }
    return true;
  };
  // Quien ganó primero: si el aparato no puede, se sabe enseguida.
  for (let i = 0; i < CUADROS; i++) if (!(await hacer(`gana${i}`, ganadores, { vista: "entero", pose: "gana", hora: (i / CUADROS) * VUELTA, oro: true, lado: ganadores.length > 1 ? 256 : 448 }))) return null;
  for (const [i, [pose, hora]] of BRAZOS.entries()) if (!(await hacer(`publico${i}`, publico, { vista: "entero", pose, hora, lado: LADO_DEL_PUBLICO }))) return null;
  if (!(await hacer("cara", conCara, { lado: LADO }))) return null;

  const conAire = (llave: string, aire: Tonos["aire"]): HTMLCanvasElement | null => {
    const r = hechos.get(llave);
    if (!r || !aire) return r ?? null;
    const suya = `${llave}|${aire.join("|")}`, hay = hechos.get(suya);
    if (hay) return hay;
    const c = document.createElement("canvas"), p = ((c.width = c.height = r.width), c.getContext("2d"));
    if (p) {
      p.drawImage(r, 0, 0);
      p.globalCompositeOperation = "source-atop";
      p.globalAlpha = +aire[1];
      p.fillStyle = aire[0];
      p.fillRect(0, 0, c.width, c.width);
    }
    hechos.set(suya, c);
    return c;
  };
  return {
    cara: (k) => hechos.get(`cara${k}`) ?? null,
    delPublico: (k, brazos, aire) => conAire(`publico${Math.round(brazos * 2)}${k}`, aire),
    gana: (k, fase) => hechos.get(`gana${Math.floor((((fase % 1) + 1) % 1) * CUADROS)}${k}`) ?? null,
  };
}

/** Pinta un retrato en un cuadrado de `lado` píxeles, suave: los cuadritos del resto del video van con los bordes duros. */
export function ponerMuneco(c: Pincel, r: HTMLCanvasElement, x: number, y: number, lado: number): void {
  const antes = c.imageSmoothingEnabled;
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = "high";
  c.drawImage(r, x, y, lado, lado);
  c.imageSmoothingEnabled = antes;
}

/** Lo mismo, de cuerpo entero: pisa en `piso`, centrado en `x`, y cada unidad suya mide `u` píxeles. */
export function pararMuneco(c: Pincel, r: HTMLCanvasElement, x: number, piso: number, u: number): void {
  const lado = CUERPO.cuadro * u;
  ponerMuneco(c, r, x - lado / 2, piso - lado + CUERPO.pisa * u, lado);
}

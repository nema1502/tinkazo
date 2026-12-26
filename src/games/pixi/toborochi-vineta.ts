import { lugarDeVineta, type LugarDeVineta } from "../vineta/lugar";
import { repartir, type Paso, type Ritmo, type Vineta } from "../vineta/reglas";
import { cajasDelContador, type Geo } from "./toborochi-arbol";
import type { Datos } from "./toborochi-plan";

/**
 * La viñeta de quien queda colgando de un hilo (`src/games/vineta/`): a quién y cuándo lo sorteó el plan entre todas las que siguen en el árbol, y acá solo
 * se cuenta. Casi siempre trepa y se queda. Si el viento se la lleva enseguida, el hecho es ese. En segundos de reloj. Puro.
 */

/** Cuánto después de colgar todavía es lo mismo que le pasa: si se suelta en ese rato, no aguantó. */
const ENSEGUIDA = 0.7;

export function vinetasDelToborochi(d: Pick<Datos, "hilos" | "tCae" | "tOla0" | "tQuedan0">, ritmo: Ritmo, estira: number): Vineta[] {
  const pasos = d.hilos.map((h): Paso => {
    const cae = d.tCae[h.quien] ?? Infinity, seFue = cae >= h.t0 && cae <= h.t1 + ENSEGUIDA;
    return { t: seFue ? cae : h.t1, quien: h.quien, clase: seFue ? "sale" : "aguanta", motivo: "hilo" };
  });
  return repartir({ pasos, ritmo, estira, desde: d.tOla0, final: d.tQuedan0 });
}

/** Lo que ocupa cada flor con la persona adentro y su nombre, contra su radio, y el aire de abajo de la pantalla en una ancha. */
const FLOR = { lado: 1.5, arriba: 1.5, abajo: 2 } as const, PIE = 14;
/**
 * Dónde va: abajo a la derecha, afuera de las flores del árbol y del contador. Mientras tanto la caja del relator se guarda, así que en una pantalla
 * ancha llega hasta abajo. En un celular parado va en el lugar del relator.
 */
export function lugarEnElToborochi(g: Geo, p: { w: number; h: number; k: number; top: number; bottom: number; retrato: boolean }, n: number, anchoContador: number, letra: number): LugarDeVineta | null {
  return lugarDeVineta({
    juego: "toborochi", w: p.w, h: p.h, retrato: p.retrato, top: p.top, piso: p.retrato ? p.bottom : p.h - PIE * p.k, letra,
    gente: g.sitios.map((s) => ({ x0: s.x - FLOR.lado * g.r, x1: s.x + FLOR.lado * g.r, y0: s.y - FLOR.arriba * g.r, y1: s.y + FLOR.abajo * g.r })),
    contador: cajasDelContador(p, n, anchoContador).map((q) => ({ x0: q.x, y0: q.y, x1: q.x + q.w, y1: q.y + q.h })),
  });
}

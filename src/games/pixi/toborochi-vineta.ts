import { lugarDeVineta, type Caja, type LugarDeVineta } from "../vineta/lugar";
import { repartir, type Paso, type Ritmo, type Vineta } from "../vineta/reglas";
import { cajasDelContador, enElPiso, nombresALosPies, puntoDe, type Geo } from "./toborochi-arbol";
import { lugaresEnLaRonda } from "./toborochi-bajada";
import type { Datos } from "./toborochi-plan";

/**
 * La viñeta de quien queda colgando de un hilo (`src/games/vineta/`): a quién y cuándo lo sorteó el plan entre todas las que siguen en el árbol, y acá solo
 * se cuenta. Casi siempre trepa y se queda. Si el viento se la lleva enseguida, el hecho es ese. Abre a la misma hora en los dos casos. En segundos de
 * reloj. Puro.
 */

/** Cuánto después de colgar todavía es lo mismo que le pasa: si se suelta en ese rato, no aguantó. */
const ENSEGUIDA = 0.7;

export function vinetasDelToborochi(d: Pick<Datos, "hilos" | "tCae" | "tOla0" | "tQuedan0">, ritmo: Ritmo, estira: number): Vineta[] {
  const pasos = d.hilos.map((h): Paso => {
    const cae = d.tCae[h.quien] ?? Infinity, seFue = cae >= h.t0 && cae <= h.t1 + ENSEGUIDA;
    return { t: seFue ? cae : h.t1, quien: h.quien, clase: seFue ? "sale" : "aguanta", motivo: "hilo", causa: h.t1 };
  });
  return repartir({ pasos, ritmo, estira, desde: d.tOla0, final: d.tQuedan0 });
}

/** Lo que ocupa cada flor con la persona adentro y su nombre, contra su radio, y el aire de abajo de la pantalla en una ancha. */
const FLOR = { lado: 1.5, arriba: 1.5, abajo: 2 } as const, PIE = 14;
/** Lo que ocupa alguien parado en el pasto, desde sus pies y contra su radio: con su flor de sombrero. Y su nombre, en letras: el medio ancho y el alto. */
const PARADO = { lado: 0.9, arriba: 2.9, abajo: 0.2 } as const, NOMBRE = { medio: 4.6, alto: 1.9 } as const;

/**
 * Dónde van a estar parados quienes ya bajaron antes de que se vaya la última viñeta (`hasta`, en segundos del plan). `suNombre`: con el lugar de su
 * nombre, que va arriba o a los pies.
 */
export function cajasDeLaRonda(d: Datos, g: Geo, hasta: number, letra: number, suNombre: boolean): Caja[] {
  const ronda = lugaresEnLaRonda(d, g), pies = nombresALosPies(ronda), r = g.r * enElPiso(g, ronda.filter(Boolean).length);
  return ronda.flatMap((l, i) => {
    if (!l || (d.tCae[i] as number) > hasta) return [];
    const medio = Math.max(PARADO.lado * r, suNombre ? NOMBRE.medio * letra : 0), nombre = suNombre ? NOMBRE.alto * letra : 0;
    return [{ x0: l.x - medio, x1: l.x + medio, y0: l.y - PARADO.arriba * r - (pies[i] ? 0 : nombre), y1: l.y + PARADO.abajo * r + (pies[i] ? nombre : 0) }];
  });
}

/**
 * Dónde va: a la derecha, afuera de las flores del árbol, de quienes ya bajaron al pasto y del contador. Abajo si todavía no hay nadie ahí, y si no,
 * a la altura que quede libre. Mientras tanto la caja del relator se guarda, así que en una pantalla ancha llega hasta abajo. En un celular parado va en
 * el lugar del relator. Si con los nombres del pasto no entra en ningún lado, los nombres le dejan lugar: a las personas no las tapa nunca.
 */
export function lugarEnElToborochi(d: Datos, cuando: { desde: number; hasta: number }, g: Geo, p: { w: number; h: number; k: number; top: number; bottom: number; retrato: boolean }, anchoContador: number, letra: number): LugarDeVineta | null {
  const flores = d.lugar.flatMap((l, i) => ((d.tCae[i] as number) <= cuando.desde ? [] : [puntoDe(g, l)])).map((s) => ({ x0: s.x - FLOR.lado * g.r, x1: s.x + FLOR.lado * g.r, y0: s.y - FLOR.arriba * g.r, y1: s.y + FLOR.abajo * g.r }));
  const con = (suNombre: boolean): LugarDeVineta | null => lugarDeVineta({
    juego: "toborochi", w: p.w, h: p.h, retrato: p.retrato, top: p.top, piso: p.retrato ? p.bottom : p.h - PIE * p.k, letra,
    gente: [...flores, ...cajasDeLaRonda(d, g, cuando.hasta, letra, suNombre)],
    contador: cajasDelContador(p, d.n, anchoContador).map((q) => ({ x0: q.x, y0: q.y, x1: q.x + q.w, y1: q.y + q.h })),
  });
  return con(true) ?? con(false);
}

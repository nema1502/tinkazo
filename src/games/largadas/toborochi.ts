import { clave as claveDe, type Clave } from "../../personajes/clave";
import { disposicion, geoDe, puntoDe, ramitaDe, type Disposicion, type Geo } from "../pixi/toborochi-arbol";
import { personas, prepararPersonas } from "../pixi/toborochi-personas";
import { hash } from "../tres/ids";
import { montaje } from "../tres/toborochi-3d";
import { entradaVacia, type EntradaToborochi } from "../tres/toborochi-3d-mapa";
import { moldearDeAPoco, tomarMoldes } from "../tres/toborochi-3d-moldes";
import { cuantas, type ArmarLargada, type GenteLista, type Zona } from "./tipos";

/**
 * La largada del Toborochi: el árbol en flor, cada persona sentada en la suya, el colibrí en su rama y los frutos cerrados, con
 * una brisa que se lleva unos pétalos. Ninguna flor se suelta: en el juego, la que baja sale del sorteo.
 */

export const TOPE_FLORES = 40;
/** Con la lista vacía, el árbol florece igual. */
const FLORES_SIN_LISTA = 14;
/** La gente de muestra de cuando no hay lista. */
const MUESTRA = ["Ana", "Beto", "Nora", "Luis", "Rosa", "Hugo", "Elena", "Tito", "Marta", "Saúl", "Inés", "Raúl", "Lola", "Iván"];
/** Cada cuánto pasa la brisa, en segundos. */
const BRISA_S = 7;

/** La brisa a la hora `t`: por dónde va (de -0,3 a 1,3) y qué ráfaga es. Siempre suave. */
export const brisa = (t: number): { frente: number; ola: number; fuerza: number } => ({ frente: -0.3 + 1.6 * ((t % BRISA_S) / BRISA_S), ola: Math.floor(t / BRISA_S), fuerza: 0.16 });

/** Dónde está la flor `i` a la hora `t`: en su lugar de la copa, con un vaivén de menos de un quinto de su tamaño. */
export function flor(g: Geo, d: Disposicion, i: number, t: number): { x: number; y: number; rot: number } {
  const l = d.lugares[i]!;
  const p = puntoDe(g, l);
  const r = t * (1 + 0.4 * hash(i, 51)) + 6.28 * hash(i, 52);
  return { x: p.x + Math.sin(r) * g.r * 0.14, y: p.y + Math.cos(r * 0.8) * g.r * 0.05, rot: 0.06 * Math.sin(r * 1.2) };
}

const deLaLista = (nombres: readonly string[] | undefined): readonly string[] => (nombres && nombres.length >= 2 ? nombres : MUESTRA);
/** Las de la copa, vestidas como en el juego: la ropa sale de la lista entera, también con más gente que flores. */
const deLaCopa = (todas: readonly Clave[], n: number): Clave[] => Array.from({ length: n }, (_, i) => todas[i] ?? (claveDe(`persona ${i + 1}`) as Clave));

export const preparar = (nombres: readonly string[], sigue: () => boolean): Promise<GenteLista> => new Promise((listo) => {
  prepararPersonas(deLaLista(nombres), (todas) => {
    const claves = deLaCopa(todas, cuantas(nombres.length, TOPE_FLORES, FLORES_SIN_LISTA)), moldes = tomarMoldes();
    // En la caja la calidad es siempre la media (`caja.ts`).
    moldearDeAPoco(moldes, claves, "media", sigue, () => listo({ viste: claves.join("|"), soltar: () => moldes.soltar() }));
  });
});

export const largada: ArmarLargada = (o) => {
  const n = cuantas(o.personas, TOPE_FLORES, FLORES_SIN_LISTA);
  const vista = montaje(o.caja.canvas, { tema: o.tema, auditar: false, caja: o.caja });
  if (!vista) return null;
  const d = disposicion(n), claves = deLaCopa(personas(deLaLista(o.nombres)), n);
  let e: EntradaToborochi | null = null;
  let clave = "";
  const armar = (w: number, h: number, zona: Zona): EntradaToborochi => {
    // El árbol se planta en la zona libre, con el suelo un poco más abajo: el pie de la carta tapa el pasto y no las flores.
    const g = geoDe({ w, h, k: h / 720, top: zona.y0 + h * 0.016, bottom: zona.y1 + (h - zona.y1) * 0.55 }, n);
    const nueva = entradaVacia(n, g, claves), rama = ramitaDe(g);
    nueva.cam.y = h / 2;
    nueva.cam.x = w / 2;
    Object.assign(nueva.colibri, { visible: true, x: rama.x, y: rama.y, mira: -1, posado: 1, escala: rama.s, aleteo: 0, prof: 1 });
    d.lugares.forEach((l, i) => {
      const ang = d.ramaAng[l.rama] as number, lar = d.ramaLargo[l.rama] as number;
      const dir = { u: Math.sin(ang), v: Math.cos(ang) };
      const tp = Math.max(0.1, Math.min(lar, l.u * dir.u + (l.v + 0.04) * dir.v));
      const pr = puntoDe(g, { u: dir.u * tp, v: dir.v * tp - 0.04 });
      Object.assign(nueva.flores[i]!, { escala: 1, u: l.u, v: l.v, rx: pr.x, ry: pr.y });
    });
    for (let r = 0; r < d.ramas; r++) {
      const q = puntoDe(g, { u: Math.sin(d.ramaAng[r]!) * d.ramaLargo[r]!, v: Math.cos(d.ramaAng[r]!) * d.ramaLargo[r]! - 0.04 });
      nueva.ramas.push({ x1: q.x, y1: q.y, alfa: 1 });
    }
    return nueva;
  };
  return {
    figuras: n,
    cuadro(t, w, h, zona) {
      const nueva = [w, h, zona.y0, zona.y1].map(Math.round).join("|");
      if (!e || nueva !== clave) {
        clave = nueva;
        e = armar(w, h, zona);
      }
      for (let i = 0; i < n; i++) {
        const p = flor(e.geo, d, i, t);
        Object.assign(e.flores[i]!, p, { ox: p.x, oy: p.y });
      }
      const b = brisa(t);
      e.viento = b.fuerza;
      e.frente = b.frente;
      e.olaJ = b.ola;
      e.t = t + 10;
      vista.frame(e);
    },
    cabeza: (i) => vista.pantallaDe(i),
    soltar: () => vista.destruir(),
  };
};

import { Container, Graphics } from "pixi.js";
import { motionReduced } from "../../state";
import { hash } from "../tres/ids";
import type { Fondo2D } from "./carrera-edicion";
import { LUZ_SALAR } from "./carrera-salar";

/**
 * El Salar de noche sin el 3D: la Vía Láctea y las estrellas arriba, las mismas en el agua, y la luna con su camino de luz. Va encima del cielo y del
 * suelo de la carrera y debajo de todo lo demás. Se dibuja una vez por pantalla: en cada cuadro solo cambia cuánto se ve cada estrella y dónde queda
 * el camino de la luna, que sigue a la cámara.
 */
const CIELO = 110, AGUA = 80, GRUPOS = 5, NUBES = 46, TRAMOS = 13;

export function crearSalar2D(capas: { cielo: Container; mundo: Container; suelo: Container }): Fondo2D {
  const quieto = motionReduced(), arriba = new Container(), abajo = new Container(), via = new Graphics(), camino = new Graphics();
  // Las estrellas titilan de a grupos: cinco dibujos y no uno por estrella.
  const deArriba = Array.from({ length: GRUPOS }, () => new Graphics()), deAbajo = Array.from({ length: GRUPOS }, () => new Graphics());
  arriba.addChild(via, ...deArriba);
  abajo.addChild(camino, ...deAbajo);
  capas.cielo.addChildAt(arriba, 1);
  capas.mundo.addChildAt(abajo, capas.mundo.getChildIndex(capas.suelo) + 1);
  const color = (i: number): number => (hash(i, 503) > 0.75 ? 0xffe2b8 : 0xdbe6ff);
  let ancho = 0;
  return {
    armar({ w, h, u, metaX, pie }) {
      ancho = w;
      for (const g of [...deArriba, ...deAbajo, via, camino]) g.clear();
      // La Vía Láctea: manchas que se enciman a lo largo de una diagonal, violetas en las orillas y tibias en el medio.
      for (let i = 0; i < NUBES; i++) {
        const k = hash(i, 520), lejos = (hash(i, 521) - 0.5) * 2, r = (0.05 + 0.07 * hash(i, 522)) * h * (1 - 0.5 * Math.abs(lejos));
        via.ellipse((0.02 + 0.72 * k) * w, (0.4 - 0.42 * k + 0.09 * lejos) * h, r * 2.1, r).fill({ color: Math.abs(lejos) > 0.45 ? 0x7a5fd0 : 0xd9a8c8, alpha: 0.05 });
      }
      for (let i = 0; i < CIELO; i++) {
        const r = (0.8 + 2 * hash(i, 500) ** 3) * u;
        deArriba[i % GRUPOS]!.circle(hash(i, 501) * w, hash(i, 502) ** 1.2 * h * 0.6, r).fill({ color: color(i), alpha: 0.55 + 0.45 * hash(i, 504) });
      }
      // El resplandor de la luna.
      for (const [r, alpha] of [[190, 0.05], [130, 0.07], [84, 0.1]] as const) via.circle(LUZ_SALAR.sol.x * w, LUZ_SALAR.sol.y * h, r * u).fill({ color: 0xaebcff, alpha });
      // En el agua las estrellas van con el mundo: por ahí se ve lo rápido que se corre.
      const largo = Math.max(w, metaX + w), veces = Math.min(900, Math.round((AGUA * largo) / w));
      for (let i = 0; i < veces; i++) {
        const r = (0.9 + 1.8 * hash(i, 510) ** 3) * u;
        deAbajo[i % GRUPOS]!.ellipse(hash(i, 511) * (largo + w) - w / 2, pie + hash(i, 512) * h, r * 1.9, r * 0.8).fill({ color: color(i), alpha: 0.35 + 0.4 * hash(i, 513) });
      }
      // El camino de la luna: rayas que se abren hacia acá.
      for (let i = 0; i < TRAMOS; i++) {
        const k = (i + 0.5) / TRAMOS, largoDe = (30 + 120 * k) * u * (0.7 + 0.6 * hash(i, 530));
        camino.ellipse((hash(i, 531) - 0.5) * 34 * u * (0.4 + k), pie + k * 0.72 * h, largoDe, (2 + 5 * k) * u).fill({ color: 0xc9d6ff, alpha: 0.16 - 0.08 * k });
      }
    },
    cuadro(t) {
      for (const lista of [deArriba, deAbajo]) lista.forEach((g, k) => void (g.alpha = quieto ? 0.9 : 0.72 + 0.28 * Math.sin(t * (0.7 + 0.17 * k) + k * 1.9)));
      camino.x = abajo.toLocal({ x: LUZ_SALAR.sol.x * ancho, y: 0 }).x;
    },
    apagar() {
      arriba.visible = abajo.visible = false;
    },
    prender() {
      arriba.visible = abajo.visible = true;
    },
  };
}

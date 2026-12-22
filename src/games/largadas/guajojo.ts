import { montaje } from "../tres/guajojo-3d";
import { entradaVacia } from "../tres/guajojo-3d-mapa";
import { geoDe, proyectar } from "../pixi/guajojo-plan";
import { hash } from "../tres/ids";
import { camaraFija, type Mira } from "./encuadre";
import { cuantas, type ArmarLargada, type Zona } from "./tipos";

/** La largada del Guajojó: el ave mira desde su rama y parpadea, y todos esperan al pie del sendero, con su farolito. */

export const TOPE_GUAJOJO = 12;

/** Dónde espera la persona `i` de `n` en el sendero: en una fila, o en dos si son más de cinco, con la de atrás en los huecos. */
export function lugarEnElSendero(i: number, n: number): { x: number; z: number } {
  const adelante = n > 5 ? Math.ceil(n / 2) : n;
  const atras = i >= adelante;
  const enFila = atras ? n - adelante : adelante;
  const k = atras ? i - adelante : i;
  const paso = (adelante <= 3 ? 1.02 : 1.36) / Math.max(2, adelante - 1);
  return { x: (k - (enFila - 1) / 2) * paso, z: atras ? 0.3 : 0.06 };
}

/** Lo que puede subir una cabeza cuando la persona respira, contra su alto: el nombre se apoya arriba de eso. */
export const RESPIRA = 0.04;

/** Cuánto abre los ojos el ave: abiertos, con un parpadeo lento cada cuatro segundos. */
export function ojosDelAve(t: number): number {
  const u = t % 4.3;
  return u < 0.34 ? 0.9 * (1 - Math.sin((Math.PI * u) / 0.34)) : 0.9;
}

export const largada: ArmarLargada = (o) => {
  const n = cuantas(o.personas, TOPE_GUAJOJO);
  const vista = montaje(o.caja.canvas, { tema: o.tema, auditar: false, caja: o.caja });
  if (!vista) return null;
  const e = entradaVacia(n, true, Array.from({ length: n }, (_, i) => o.colores[i % o.colores.length] ?? 0xe93d9c));
  const poner = (t: number, w: number, h: number, m: Mira): void => {
    e.geo = geoDe({ w, h, k: 1, top: 0, bottom: h });
    for (let i = 0; i < n; i++) {
      const p = e.gente[i]!;
      const l = lugarEnElSendero(i, n);
      const r = t * (1.4 + 0.6 * hash(i, 61)) + 6.28 * hash(i, 62);
      p.x = l.x;
      p.z = l.z;
      // Respira hacia arriba: para abajo los zapatos se metían en el sendero.
      p.torsoDy = -0.008 * (1 + Math.sin(r));
      p.torsoRot = 0.035 * Math.sin(r * 0.6);
      p.brazoI = 0.08 * Math.sin(r * 0.8);
      p.brazoD = 0.1 * Math.sin(r * 0.8 + 1);
    }
    e.ojos = ojosDelAve(t);
    // La mirada pasea de lado a lado sin quedarse en nadie.
    e.pupila = 0.7 * Math.sin(t * 0.8);
    Object.assign(e, { t: t + 10, w, h });
    Object.assign(e.cam, { x: w / 2 + m.x, y: h / 2 + m.y, zoom: m.zoom });
    vista.frame(e);
  };
  // La cuenta del sendero es la de la pantalla: del ave, arriba, a los pies de quienes esperan adelante.
  const camara = camaraFija({ zoom: 1, x: 0, y: 0 }, (m, w, h): Zona => {
    const g = geoDe({ w, h, k: 1, top: 0, bottom: h });
    const pie = proyectar(g, 0.72, 0.06), palo = proyectar(g, 0, 1.06);
    const enX = (x: number): number => w / 2 + (x - w / 2 - m.x) * m.zoom, enY = (y: number): number => h / 2 + (y - h / 2 - m.y) * m.zoom;
    return { x0: enX(2 * g.cx - pie.x), y0: enY(palo.y - g.alto * 0.36), x1: enX(pie.x), y1: enY(pie.y) };
  });
  return {
    figuras: n,
    cuadro: (t, w, h, zona) => poner(t, w, h, camara(w, h, zona)),
    cabeza: (i) => {
      const p = vista.pantallaDe(i);
      return p && { ...p, y: p.y - p.alto * RESPIRA };
    },
    lugar: (i) => vista.pantallaDe(i),
    soltar: () => vista.destruir(),
  };
};

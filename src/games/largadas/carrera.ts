import { crearVista3D } from "../llamas/carrera-3d";
import { LLAMA_ALTO } from "../llamas/carrera-forma";
import { ZC, escala3D, type Corredora3D, type Entrada3D, type Geometria3D, type Pose3D } from "../llamas/carrera-3d-mapa";
import { luzDe } from "../llamas/carrera-luz";
import { hash } from "../tres/ids";
import { camaraFija, union, type Mira } from "./encuadre";
import { cuantas, type ArmarLargada, type Zona } from "./tipos";

/**
 * La largada de la carrera de llamas: todas paradas detrás de la línea, una por carril, vistas de frente y de costado, como en
 * la grilla de salida de un videojuego. Respiran, mueven las orejas y la cola, y cada tanto una da un saltito en su lugar.
 */

/** Los pelajes del show (`PELAJES`, `llamas/llama.ts`): ese archivo trae PixiJS, así que van copiados y una prueba los compara. */
export const PELAJES_DE_LA_LARGADA = [0xf3ead8, 0xa0683a, 0xe4c99a, 0x5b3a29, 0xc2bab0, 0x8a5a3c, 0xefe3cc, 0x6e4a36] as const;

/** Cuántas llamas entran: hasta ocho en una fila, y con más, dos filas. */
export const TOPE_LLAMAS = 12;
const enLaPrimera = (n: number): number => (n <= 8 ? n : Math.ceil(n / 2));
/** Lo que separa dos carriles y dos filas, en píxeles del dibujo: una llama mide unos 45 de ancho y 100 de largo. */
export const CARRIL = 62;
/** Con cuatro o menos van más abiertas: así cada nombre entra arriba de su llama. */
export const carrilDe = (n: number): number => (n <= 3 ? 104 : n === 4 ? 84 : CARRIL);
export const FILA = 190;
/** Dónde pisa el frente: el hocico queda detrás de la línea de salida. */
export const FRENTE = -70;

/** El lugar de salida de la llama `i` de `n`: fijo, es el mismo en todos los cuadros. En la pantalla quedan en el orden de la lista. */
export function lugarDeSalida(i: number, n: number): { x: number; y: number } {
  const primera = enLaPrimera(n);
  const atras = i >= primera;
  const enFila = atras ? n - primera : primera;
  const k = atras ? i - primera : i;
  return { x: FRENTE - (atras ? FILA : 0), y: ((enFila - 1) / 2 - k) * carrilDe(n) + (atras ? CARRIL / 2 : 0) };
}

/** Lo más alto que salta una llama en su lugar, en píxeles del dibujo. */
export const SALTO = 15;
/** Cómo está la llama `i` a la hora `t`: su saltito, y la fase que mueve el cuello, las orejas y la cola. Nunca avanza. */
export function reposo(i: number, t: number): { salto: number; fase: number } {
  const ciclo = 5 + 4 * hash(i, 71);
  const u = ((t / ciclo + hash(i, 72)) % 1) * ciclo;
  // Un saltito de medio segundo, y a veces dos seguidos.
  const doble = hash(i, 73) > 0.5;
  const v = u < 0.45 ? u / 0.45 : doble && u < 0.9 ? (u - 0.45) / 0.45 : -1;
  return { salto: v < 0 ? 0 : SALTO * Math.sin(Math.PI * v), fase: -0.45 + 0.16 * Math.sin(t * (1.5 + 0.7 * hash(i, 74)) + 6.28 * hash(i, 75)) };
}

const FOV = (30 * Math.PI) / 180;
const ELEVACION = 0.2;
const AZIMUT = 1.02;

/** La cámara fija: de frente y de costado, con la mira en el centro del grupo. */
function poseDe(m: Mira, h: number): Pose3D {
  const s = escala3D(1);
  const dist = ((h / m.zoom) * s) / (2 * Math.tan(FOV / 2));
  const ce = Math.cos(ELEVACION), se = Math.sin(ELEVACION), ca = Math.cos(AZIMUT), sa = Math.sin(AZIMUT);
  // La derecha y el arriba de la cámara: el corrimiento de la mira se hace en su plano.
  const x = m.x * s, y = m.y * s;
  const mira: Pose3D["mira"] = [FRENTE * s + ca * x + se * sa * y, 66 * s - ce * y, -sa * x + se * ca * y];
  return { pos: [mira[0] + dist * sa * ce, mira[1] + dist * se, mira[2] + dist * ca * ce], mira, fov: FOV, giro: 0 };
}

/** La pista de la largada: el corral atrás, la recta adelante, los carriles y las banderitas del borde. */
function pista(tema: "claro" | "oscuro", n: number): Geometria3D {
  const luz = luzDe(tema);
  const filas = enLaPrimera(n);
  const medio = ((filas - 1) / 2) * carrilDe(n) + CARRIL * 1.1;
  return {
    w: 1280, h: 720, u: 1, F0: FRENTE, Xs: 0, metaX: 3000, gateX: -900, y0: -medio, y1: medio, carY0: -medio, carY1: medio, carN: filas,
    zonas: [
      { desde: -1e9, hasta: 0, tipo: "corral", color: luz.terreno.corral, acento: luz.acento.corral },
      { desde: 0, hasta: 1e9, tipo: "recta", color: luz.terreno.recta, acento: luz.acento.recta },
    ],
    pasoPostes: 150, conPorton: false, conPortonesRecta: false, tAbre: Infinity, corral: 620, rotuloMeta: "", rotuloSalida: "", vallas: [], rocas: [],
  };
}

export const largada: ArmarLargada = (o) => {
  const n = cuantas(o.personas, TOPE_LLAMAS);
  const vista = crearVista3D({
    navidad: o.navidad ?? false,
    lienzoPixi: o.caja.canvas,
    geometria: () => pista(o.tema, n),
    colores: (persona) => ({ pelaje: PELAJES_DE_LA_LARGADA[persona % PELAJES_DE_LA_LARGADA.length] ?? 0xf3ead8, manta: o.colores[persona % o.colores.length] ?? 0xe93d9c }),
    auditar: false,
    tema: o.tema,
    caja: o.caja,
  });
  const gente: Corredora3D[] = Array.from({ length: n }, (_, persona) => ({ persona, ...lugarDeSalida(persona, n), salto: 0, esc: 1, velocidad: 0, momento: null, fase: 0 }));
  const e: Entrada3D = { t: 0, w: 0, h: 0, u: 1, cam: { x: 0, y: 0, zoom: 1, rot: 0 }, pose: null, gente, borla: null, campeona: -1, corona: -1, efectos: [], horas: [], piedrita: null };
  const poner = (t: number, w: number, h: number, m: Mira, quietas = false): void => {
    for (const c of gente) {
      const r = reposo(c.persona, t);
      c.salto = quietas ? 0 : r.salto;
      c.fase = r.fase;
    }
    Object.assign(e, { t, w, h, pose: poseDe(m, h) });
    vista.frame(e);
  };
  /** La llama en la pantalla: de la cabeza a los pies, y su ancho visto de frente. */
  const cajaDe = (i: number): Zona | null => {
    const p = vista.pantallaDe(i);
    return p ? { x0: p.x - p.alto * 0.34, y0: p.y - p.alto * 0.16, x1: p.x + p.alto * 0.34, y1: p.y + p.alto * 1.04 } : null;
  };
  const camara = camaraFija({ zoom: 1, x: 0, y: 0 }, (m, w, h) => {
    poner(0, w, h, m, true);
    return union(gente.map((c) => cajaDe(c.persona)));
  });
  return {
    figuras: n,
    cuadro: (t, w, h, zona) => poner(t, w, h, camara(w, h, zona)),
    // El nombre se apoya donde llega la cabeza en lo más alto del saltito, salte o no en este cuadro: así nunca se le mete debajo.
    cabeza: (i) => {
      const p = vista.pantallaDe(i);
      return p && { ...p, y: p.y - (p.alto * (SALTO - (gente[i]?.salto ?? 0))) / ALTO_LLAMA };
    },
    lugar: (i) => vista.pantallaDe(i),
    soltar: () => vista.destruir(),
  };
};

/** Cuánto ocupa a lo ancho una llama en el piso, en píxeles del dibujo (el cuerpo por el tamaño del 3D): para la prueba de que no se tocan. */
export const ANCHO_LLAMA = (2 * 12.5 * 1.45) / ZC;
export const ALTO_LLAMA = LLAMA_ALTO * 1.45;

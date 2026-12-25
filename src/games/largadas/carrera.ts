import { crearVista3D } from "../llamas/carrera-3d";
import { prepararLargada } from "../llamas/carrera-3d-antes";
import { LLAMA_ALTO } from "../llamas/carrera-forma";
import { ZC, escala3D, type Corredora3D, type Entrada3D, type Geometria3D, type Pose3D, type Quienes3D } from "../llamas/carrera-3d-mapa";
import type { Edicion } from "../llamas/carrera-edicion";
import { luzDe, type LuzCarrera } from "../llamas/carrera-luz";
import { QUIETA } from "../llamas/llama-marcha";
import type { Vestuario } from "../tres/gente/a-medida";
import { hash } from "../tres/ids";
import type { Pantalla3D } from "../tres/tipos";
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

/**
 * El lugar de salida de la llama `i` de `n`: fijo, es el mismo en todos los cuadros. En la pantalla quedan en el orden de la lista.
 * Con dos filas, la cámara de costado ya deja cada cabeza de atrás entre dos de adelante: van por los mismos carriles.
 */
export function lugarDeSalida(i: number, n: number): { x: number; y: number } {
  const primera = enLaPrimera(n);
  const atras = i >= primera;
  const k = atras ? i - primera : i;
  return { x: FRENTE - (atras ? FILA : 0), y: ((primera - 1) / 2 - k) * carrilDe(n) };
}

/** Quiénes montan mientras la lista está vacía. */
const DE_EJEMPLO = ["Ana", "Beto", "Nora", "Tito", "Rosa", "Hugo"] as const;

/** Lo más alto que salta una llama en su lugar, en píxeles del dibujo. */
export const SALTO = 15;
/** Lo que la cabeza sube además por el envión del cuerpo, que se empina en el aire (`brinco`, `llamas/llama-marcha.ts`), en los mismos píxeles. */
export const ENVION = 2.5;
/** Lo que el gorro de Navidad pasa por arriba de las orejas, contra el alto de la llama (`formaDelGorro`, `llamas/carrera-3d.ts`). */
export const GORRO = 0.12;
/** El saltito de la llama `i` a la hora `t`: cuánto sube y, mientras está en el aire, cuánto lleva (de 0 a 1). Nunca avanza. */
export function reposo(i: number, t: number): { salto: number; brinca: number | null } {
  const ciclo = 5 + 4 * hash(i, 71);
  const u = ((t / ciclo + hash(i, 72)) % 1) * ciclo;
  // Un saltito de medio segundo, y a veces dos seguidos.
  const doble = hash(i, 73) > 0.5;
  const v = u < 0.45 ? u / 0.45 : doble && u < 0.9 ? (u - 0.45) / 0.45 : -1;
  return v < 0 ? { salto: 0, brinca: null } : { salto: SALTO * Math.sin(Math.PI * v), brinca: v };
}

const FOV = (30 * Math.PI) / 180;
const ELEVACION = 0.2;
/** Con dos filas se mira de un poco más arriba: así la de adelante no le tapa la cara a la de atrás. */
const ELEVACION_DOS_FILAS = 0.36;
const AZIMUT_ANCHA = 1.02, AZIMUT_PARADA = 0.66;

/** La cámara fija: de frente y de costado, con la mira en el centro del grupo. */
function poseDe(m: Mira, w: number, h: number, elevacion: number): Pose3D {
  // En una caja parada se mira más de costado y más de arriba: la fila va en diagonal y las llamas entran más grandes.
  const parada = h > w * 1.15, AZIMUT = parada ? AZIMUT_PARADA : AZIMUT_ANCHA;
  if (parada) elevacion += 0.12;
  const s = escala3D(1);
  const dist = ((h / m.zoom) * s) / (2 * Math.tan(FOV / 2));
  const ce = Math.cos(elevacion), se = Math.sin(elevacion), ca = Math.cos(AZIMUT), sa = Math.sin(AZIMUT);
  // La derecha y el arriba de la cámara: el corrimiento de la mira se hace en su plano.
  const x = m.x * s, y = m.y * s;
  const mira: Pose3D["mira"] = [FRENTE * s + ca * x + se * sa * y, 66 * s - ce * y, -sa * x + se * ca * y];
  return { pos: [mira[0] + dist * sa * ce, mira[1] + dist * se, mira[2] + dist * ca * ce], mira, fov: FOV, giro: 0 };
}

/** La meta queda atrás de la cámara: no se ve, y ahí se termina el campo. */
const META = 1500;

/** La pista de la largada: el corral atrás, la recta adelante, los carriles y las banderitas del borde. */
function pista(luz: LuzCarrera, n: number): Geometria3D {
  const filas = enLaPrimera(n);
  const medio = ((filas - 1) / 2) * carrilDe(n) + CARRIL * 1.1;
  return {
    w: 1280, h: 720, u: 1, F0: FRENTE, Xs: 0, metaX: META, gateX: -900, y0: -medio, y1: medio, carY0: -medio, carY1: medio, carN: filas,
    bordeCorral: { arriba: -medio - 14, abajo: medio + 8 }, bordeMeta: { arriba: -medio - 14, abajo: medio + 8 }, bordePista: { arriba: -medio - 14, abajo: medio + 8 },
    altoLlama: ALTO_LLAMA,
    zonas: [
      { desde: -1e9, hasta: 0, tipo: "corral", color: luz.terreno.corral, acento: luz.acento.corral },
      { desde: 0, hasta: 1e9, tipo: "recta", color: luz.terreno.recta, acento: luz.acento.recta },
    ],
    pasoPostes: 150, conPorton: false, conPortonesRecta: false, tAbre: Infinity, corral: 620, rotuloMeta: "", rotuloSalida: "", vallas: [], rocas: [],
  };
}

/** Quiénes montan: los de la lista, o gente de ejemplo. */
const montan = (nombres: readonly string[], n: number): string[] => Array.from({ length: n }, (_, i) => (nombres.length < 2 ? undefined : nombres[i]) ?? DE_EJEMPLO[i % DE_EJEMPLO.length] ?? "");

export const antes = (nombres: readonly string[], vestuario?: Vestuario): Promise<void> => prepararLargada(montan(nombres, cuantas(nombres.length, TOPE_LLAMAS)), vestuario);

/** La largada, en su lugar de siempre o vestida con una edición (`salar.ts`): otra luz, otro piso y otra ropa, con cada llama en el mismo lugar. */
export const largadaDe = (edicion?: Edicion): ArmarLargada => (o) => {
  const n = cuantas(o.personas, TOPE_LLAMAS), navidad = !edicion && (o.navidad ?? false);
  const quienes = (nombres: readonly string[]): Quienes3D => ({ nombres: montan(nombres, n), grupos: [Array.from({ length: n }, (_, i) => i)] });
  const vista = crearVista3D({
    navidad,
    edicion,
    lienzoPixi: o.caja.canvas,
    geometria: () => pista(edicion?.luz ?? luzDe(o.tema), n),
    colores: (persona) => ({ pelaje: PELAJES_DE_LA_LARGADA[persona % PELAJES_DE_LA_LARGADA.length] ?? 0xf3ead8, manta: o.colores[persona % o.colores.length] ?? 0xe93d9c }),
    auditar: false,
    // Con la lista vacía, la misma largada con gente de ejemplo, sin nombres.
    quienes: quienes(o.nombres ?? []),
    tema: o.tema,
    caja: o.caja,
    chica: true,
  });
  const gente: Corredora3D[] = Array.from({ length: n }, (_, persona) => ({ persona, ...lugarDeSalida(persona, n), salto: 0, esc: 1, velocidad: 0, momento: null, andar: QUIETA, semilla: hash(persona, 76) }));
  const e: Entrada3D = { t: 0, w: 0, h: 0, u: 1, cam: { x: 0, y: 0, zoom: 1, rot: 0 }, pose: null, gente, borla: null, campeona: -1, corona: -1, efectos: [], horas: [], piedrita: null };
  const poner = (t: number, w: number, h: number, m: Mira, quietas = false): void => {
    for (const c of gente) {
      const r = reposo(c.persona, t);
      c.salto = quietas ? 0 : r.salto;
      c.momento = quietas || r.brinca === null ? null : { kind: "brinco", p: r.brinca };
    }
    Object.assign(e, { t, w, h, pose: poseDe(m, w, h, enLaPrimera(n) < n ? ELEVACION_DOS_FILAS : ELEVACION) });
    vista.frame(e);
  };
  /** La llama en la pantalla desde lo más alto que se ve de ella: las orejas, o la punta del gorro. */
  const gorro = navidad ? GORRO : 0;
  const puntaDe = (i: number): Pantalla3D | null => {
    const p = vista.pantallaDe(i);
    return p && { ...p, y: p.y - p.alto * gorro };
  };
  /** Lo que ocupa en la pantalla, con el lugar de su saltito arriba, y su ancho visto de frente. */
  const arriba = Math.max(0.16, gorro + (SALTO + ENVION) / ALTO_LLAMA);
  const cajaDe = (i: number): Zona | null => {
    const p = vista.pantallaDe(i);
    return p ? { x0: p.x - p.alto * 0.34, y0: p.y - p.alto * arriba, x1: p.x + p.alto * 0.34, y1: p.y + p.alto * 1.04 } : null;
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
      const p = puntaDe(i);
      return p && { ...p, y: p.y - (p.alto * (SALTO + ENVION - (gente[i]?.salto ?? 0))) / ALTO_LLAMA };
    },
    lugar: puntaDe,
    gente: (nombres) => {
      if (nombres.length >= 2) vista.montar?.(quienes(nombres));
    },
    enCalma: (t) => gente.every((c) => reposo(c.persona, t).brinca === null),
    soltar: () => vista.destruir(),
  };
};

export const largada: ArmarLargada = largadaDe();

/** Cuánto ocupa a lo ancho una llama en el piso, en píxeles del dibujo (el cuerpo por el tamaño del 3D): para la prueba de que no se tocan. */
export const ANCHO_LLAMA = (2 * 12.5 * 1.45) / ZC;
export const ALTO_LLAMA = LLAMA_ALTO * 1.45;

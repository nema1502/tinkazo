/**
 * Los ocho lugares del viaje en micro (#773), en maqueta de vinilo. Cada uno son dos planos que corren a distinta velocidad, en una tira de
 * 320 por 120 que se repite, y algo suyo que se mueve: las parabas de Santa Cruz, el teleférico de La Paz, los flamencos de Uyuni, las
 * huellas de Sucre, el tren de Cusco, los veleros de Cartagena, el faro de Montevideo y el papel picado de Acolman.
 *
 * Las maquetas están en `src/games/tres/lugares/` y acá se muestran sus imágenes (`scripts/lugares-a-imagen.mjs`). Mientras la de un lugar no
 * llegó, o si no llega, se ven su cielo y la silueta lisa de sus dos planos.
 *
 * Son lugares y nunca países. Nada es religioso ni ceremonial, y ningún cerro es uno que se reconozca. No hay personas: en Tinkazo cada muñeco
 * es alguien de la lista. No va nada de lo que es de quien gana: ni papelitos que caen ni un amarillo que mande.
 *
 * El micro va adelante y tapa la parte de abajo: lo que cuenta de cada lugar está de la fila 68 para arriba. Las siete primeras pueden quedar
 * fuera de la pantalla: ahí no va nada que importe.
 */

import { HOJAS, type EnLaHoja, type Hoja } from "./hojas";
import { HUELLAS } from "./huellas";
import type { LugarId } from "./ruta";

/** La tira que se repite. */
export const ANCHO = 320;
export const ALTO = 120;
/** Las filas que entran siempre en la pantalla, contando desde la calle: las de más arriba se pueden cortar. */
export const A_LA_VISTA = 113;
/** Desde dónde sale lo que cruza, a la izquierda de la pantalla: más que el ancho de lo más largo. Es el mismo número de `micro.css`. */
export const SALE = -132;
/** Cuántas veces va la tira en un plano. Corre una entera, así que el resto tiene que tapar la pantalla: en una muy ancha y baja, más de una. */
export const COPIAS = 3;

/** Algo que se mueve. Va en una caja aparte: sobre un plano, y corre con él, o en el aire. */
export interface Vivo {
  readonly capa: "lejos" | "medio" | "aire";
  /** Lo que cruza en bandada va así: la primera en 0 y las demás más atrás, en negativo. Van todas a la par. */
  readonly x: number;
  readonly y: number;
  /** Cuál es, en la hoja del lugar. Sin nombre es una luz, y mide `ancho` por `alto`. */
  readonly cosa?: string;
  readonly ancho?: number;
  readonly alto?: number;
  /** Cómo se mueve, con las clases de `micro.css`. */
  readonly clase: string;
  /** Lo que dura su vuelta, en segundos. */
  readonly dura: number;
  /** Cuánto lleva andado de esa vuelta cuando se llega al lugar. */
  readonly va?: number;
}

export interface Lugar {
  readonly nombre: string;
  /** De arriba abajo: en qué parte del alto va cada color. */
  readonly cielo: readonly (readonly [number, string])[];
  /** Los dos colores de la calle y el de su raya. */
  readonly calle: readonly [arriba: string, abajo: string, raya: string];
  /** La columna que tiene que quedar a la vista, en cada plano. */
  readonly foco: number;
  readonly focoLejos: number;
  /** El suelo es agua quieta: el micro se refleja y no hay rayas. */
  readonly espejo?: boolean;
  /** Es de día: los faros casi no alumbran. */
  readonly dia?: boolean;
  vivos(): Vivo[];
}

/** A qué altura va el cable del teleférico, desde lo de arriba de la cabina que cuelga de él. */
export const CABLE = 1.4;

export const LUGAR: Readonly<Record<LugarId, Lugar>> = {
  santacruz: {
    nombre: "Santa Cruz",
    cielo: [[0, "#4a2a86"], [30, "#a83d86"], [52, "#ee6272"], [70, "#ff9a5e"], [86, "#ffc68a"], [100, "#ffdcae"]],
    calle: ["#8a5548", "#5c3535", "#ffc79a"],
    foco: 96,
    focoLejos: 200,
    vivos: () => [
      { capa: "aire", x: 0, y: 18, cosa: "paraba", clase: "aletea cruza", dura: 6.4, va: 1.6 },
      { capa: "aire", x: -34, y: 33, cosa: "paraba", clase: "aletea cruza", dura: 6.4, va: 1.6 },
    ],
  },
  lapaz: {
    nombre: "La Paz",
    cielo: [[0, "#1a1558"], [26, "#43309c"], [46, "#8a5fd0"], [66, "#e890c4"], [100, "#ffb9b0"]],
    calle: ["#4c3a66", "#2f2347", "#b3a4d6"],
    foco: 150,
    focoLejos: 160,
    vivos: () => [
      { capa: "aire", x: 0, y: 8.4, cosa: "roja", clase: "cable vuelve", dura: 15, va: 4 },
      { capa: "aire", x: 0, y: 8.4, cosa: "roja", clase: "cable vuelve", dura: 15, va: 11.5 },
      { capa: "aire", x: 0, y: 25.4, cosa: "verde", clase: "cable cruza", dura: 13, va: 5 },
      { capa: "aire", x: 0, y: 25.4, cosa: "verde", clase: "cable cruza", dura: 13, va: 11.5 },
    ],
  },
  uyuni: {
    nombre: "Uyuni",
    cielo: [[0, "#2a62c4"], [28, "#5ea6e6"], [52, "#a9dcf6"], [66, "#ffeadb"], [100, "#ffeadb"]],
    calle: ["#d5e3f0", "#7fb4e2", "#ffffff"],
    foco: 150,
    focoLejos: 150,
    espejo: true,
    dia: true,
    // La bandada va en punta: ninguno pasa por encima de otro, tampoco quietos.
    vivos: () => ([[0, 21], [-42, 8], [-42, 34]] as const).map(([x, y]) => ({ capa: "aire", x, y, cosa: "flamenco", clase: "aletea cruza", dura: 9, va: 3 })),
  },
  sucre: {
    nombre: "Sucre",
    cielo: [[0, "#3f8fdc"], [34, "#86c8f0"], [62, "#cfeaf2"], [82, "#ffe9c8"], [100, "#ffdcae"]],
    calle: ["#a8785c", "#6f4c42", "#ffe0b8"],
    foco: 212,
    focoLejos: 80,
    dia: true,
    vivos: () => HUELLAS.filter((h) => h.tres).map(({ x, y, n }) => ({ capa: "medio", x: x - 8, y: y - 8, cosa: "pisada", clase: "prende", dura: 4.8, va: 4.8 - n * 0.6 })),
  },
  cusco: {
    nombre: "Cusco",
    cielo: [[0, "#3a2c86"], [20, "#8a4aa4"], [36, "#e0708e"], [50, "#ffa67c"], [64, "#ffd09a"], [100, "#ffd9a8"]],
    calle: ["#74617c", "#4a3c57", "#d0bdd2"],
    foco: 120,
    focoLejos: 160,
    vivos: () => [{ capa: "aire", x: 0, y: 22, cosa: "tren", clase: "cruza", dura: 9, va: 2 }],
  },
  cartagena: {
    nombre: "Cartagena",
    cielo: [[0, "#1f78bc"], [24, "#48b8d0"], [40, "#a6e2d2"], [50, "#ffe6ba"], [58, "#ffcf9a"], [100, "#ffcf9a"]],
    calle: ["#7a6a7c", "#4c4460", "#9fe0d6"],
    foco: 186,
    focoLejos: 170,
    dia: true,
    vivos: () => [
      { capa: "lejos", x: 116, y: 23, cosa: "blanco", clase: "flota", dura: 3.4 },
      { capa: "lejos", x: 204, y: 27, cosa: "rosado", clase: "flota", dura: 4, va: 1.5 },
      { capa: "aire", x: 0, y: 14, cosa: "gaviota", clase: "aletea cruza", dura: 8, va: 2.4 },
      { capa: "aire", x: -24, y: 22, cosa: "gaviota", clase: "aletea cruza", dura: 8, va: 2.4 },
    ],
  },
  montevideo: {
    nombre: "Montevideo",
    cielo: [[0, "#1c2464"], [26, "#4850b4"], [42, "#9a78d0"], [55, "#f29ab0"], [66, "#ffc8a8"], [100, "#ffc8a8"]],
    calle: ["#5c5282", "#3a3358", "#d3c8f2"],
    foco: 172,
    focoLejos: 45,
    vivos: () => [
      { capa: "medio", x: 177, y: 4, ancho: 96, alto: 40, clase: "haz derecha", dura: 4.4 },
      { capa: "medio", x: 71, y: 4, ancho: 96, alto: 40, clase: "haz", dura: 4.4, va: 2.2 },
      { capa: "aire", x: 0, y: 40, cosa: "gaviota", clase: "aletea cruza", dura: 9, va: 3 },
    ],
  },
  acolman: {
    nombre: "Acolman",
    cielo: [[0, "#5a2c96"], [24, "#c04a9c"], [42, "#ff7c88"], [58, "#ffb07c"], [72, "#ffd8a4"], [100, "#ffe0b0"]],
    calle: ["#8f5a68", "#5c394e", "#ffd6b4"],
    foco: 86,
    focoLejos: 200,
    vivos: () => [
      { capa: "medio", x: 17, y: 14, cosa: "papel", clase: "flamea", dura: 2.6 },
      { capa: "medio", x: 149, y: 14, cosa: "otro", clase: "flamea", dura: 3, va: 1.2 },
      { capa: "medio", x: 38, y: 21, cosa: "rosada", clase: "mece", dura: 2.8 },
      { capa: "medio", x: 94, y: 22, cosa: "violeta", clase: "mece", dura: 3.2, va: 1.1 },
      { capa: "medio", x: 194, y: 23, cosa: "verde", clase: "mece", dura: 3, va: 0.6 },
    ],
  },
};

/** Lo que mide la bandada de lo que cruza un lugar, de la primera a la última: con eso todas salen y vuelven a entrar sin que se vea. */
export const filaDe = (vivos: readonly Vivo[]): number => Math.max(0, ...vivos.filter((v) => v.capa === "aire").map((v) => -v.x));
/** Dónde está cada cosa en la imagen de un lugar. */
export const hojaDe = (id: LugarId): Hoja => HOJAS[id];
/** La silueta de un plano: su color en cuatro alturas parejas, de arriba abajo, y su trazo. */
export function siluetaDe(id: LugarId, cual: "lejos" | "medio"): { colores: string[]; trazo: string } {
  const [colores = "", trazo = ""] = HOJAS[id][cual][2].split("|");
  return { colores: colores.split(" "), trazo };
}
/** Un celular, parado o acostado, es chico de los dos lados. Una compu con la pantalla agrandada tiene chico solo el corto, y no lo es. */
const CORTO = 600, LARGO = 1000;
export const esCelular = (): boolean => typeof innerWidth === "number" && Math.min(innerWidth, innerHeight) < CORTO && Math.max(innerWidth, innerHeight) < LARGO;
/** La imagen de un lugar. La grande del celular es igual de fina y pesa la mitad. Con su huella: si se rehace, nadie sigue con la de antes. */
export const fotoDe = (id: LugarId, grande: boolean): string => `/lugares/${id}-${!grande ? "celular" : esCelular() ? "celular-g" : "tele"}.webp?v=${HOJAS[id].huella}`;

/* ------------------------------------------------------------------ el marcado */

const en = (n: number): string => `calc(var(--e)*${n})`;
/** El pedazo de la hoja que va en una caja. */
const pedazo = (columna: number, fila: number): string => `background-position:${en(-columna)} ${en(-fila)}`;

function vivoHtml(v: Vivo, x: number, h: Hoja, bandada = 0): string {
  const [columna, fila, ancho, alto, cuadros] = (v.cosa ? h.cosas[v.cosa] : undefined) ?? ([0, 0, v.ancho ?? 0, v.alto ?? 0, 1] satisfies EnLaHoja);
  // Los cuadros van uno al lado del otro, con uno de aire: la tira entera corre y se ve de a uno.
  const adentro = v.cosa ? `<b style="width:${en(cuadros > 1 ? (ancho + 1) * cuadros : ancho)};${pedazo(columna, fila)};--cuadros:steps(${cuadros})"></b>` : "";
  return `<i class="mi-vivo ${v.clase.replace(/\w+/g, "mi-$&")}" style="left:${en(x)};bottom:${en(ALTO - v.y - alto)};width:${en(ancho)};height:${en(alto)};--dura:${v.dura}s;--va:-${v.va ?? 0}s${bandada ? `;--fila:${bandada}` : ""}">${adentro}</i>`;
}

/** Un plano: su silueta y, encima, su imagen, que se repiten. Así corre sin que se note dónde empieza de nuevo. */
function plano(id: LugarId, cual: "lejos" | "medio", vivos: readonly Vivo[]): string {
  const h = hojaDe(id), [fila, desde] = h[cual], { colores, trazo } = siluetaDe(id, cual), tono = `mi-tono-${id}-${cual}`, veces = Array.from({ length: COPIAS }, (_, i) => i * ANCHO);
  return (
    `<div class="mi-plano mi-${cual}"><svg viewBox="0 0 ${ANCHO * COPIAS} ${ALTO}" preserveAspectRatio="none" fill="url(#${tono})"><linearGradient id="${tono}" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2="${ALTO}">` +
    `${colores.map((c, i) => `<stop offset="${(i + 0.5) / colores.length}" stop-color="${c}"/>`).join("")}</linearGradient>${veces.map((x) => `<path d="${trazo}" transform="translate(${x})"/>`).join("")}</svg>` +
    `<b style="height:${en(ALTO - desde)};${pedazo(0, fila)}"></b>${vivos.filter((v) => v.capa === cual).map((v) => veces.map((x) => vivoHtml(v, v.x + x, h)).join("")).join("")}</div>`
  );
}

/** El paisaje de un lugar, con su calle. */
export function paisaje(id: LugarId): string {
  const l = LUGAR[id], vivos = l.vivos(), hilos = new Set(vivos.filter((v) => v.clase.includes("cable")).map((v) => v.y + CABLE));
  return (
    `<div class="mi-cielo" style="background:linear-gradient(${l.cielo.map(([p, c]) => `${c} ${p}%`).join(",")})"></div>` +
    `<div class="mi-paisaje" style="--orilla:${l.calle[0]}">${plano(id, "lejos", vivos)}<div class="mi-cerca">${[...hilos].map((y) => `<i class="mi-hilo" style="bottom:${en(ALTO - y)}"></i>`).join("")}` +
    `${plano(id, "medio", vivos)}${vivos.filter((v) => v.capa === "aire").map((v) => vivoHtml(v, v.x, hojaDe(id), filaDe(vivos))).join("")}</div></div>` +
    `<div class="mi-calle" style="background:linear-gradient(${l.calle[0]},${l.calle[1]})"></div><div class="mi-rayas" style="--raya:${l.calle[2]}"></div>`
  );
}

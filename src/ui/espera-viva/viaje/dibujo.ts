/**
 * Las herramientas de dibujo del viaje (#626). Todo se mide en filas: la franja tiene 24 de alto, y cada dibujo es un
 * SVG cuyo `viewBox` está en filas. Las figuras son bloques en escalones, como la llama del logo.
 *
 * Una figura es un solo `<path>` por color (armar una postal no es una tarea larga) y, si va adelante, su silueta tres
 * veces más: la sombra dura corrida, el halo de papel y el borde de tinta. El borde se dibuja debajo de los rellenos con
 * el doble de ancho, así solo se ve la mitad de afuera y las juntas de adentro quedan tapadas.
 *
 * Ningún dibujo lleva `id` ni `defs`, `use`, `pattern` o `clipPath`: conviven varias copias a la vez y una que se va
 * rompería las referencias de las otras. Nada se anima adentro de un SVG: lo que se mueve es la caja HTML que lo lleva.
 */

/** Un trozo de camino. */
export type Trazo = string;

const n = (v: number): string => String(Math.round(v * 100) / 100);

/** Un rectángulo, en el sentido de las agujas del reloj. */
export const R = (x: number, y: number, w: number, h: number): Trazo => `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}z`;

/** Un polígono por sus puntos (x, y, x, y…), siempre en el sentido de las agujas del reloj, así se suman sin huecos. */
export function P(...xy: number[]): Trazo {
  const pts: [number, number][] = [];
  for (let i = 0; i + 1 < xy.length; i += 2) pts.push([xy[i] ?? 0, xy[i + 1] ?? 0]);
  let area = 0;
  pts.forEach(([x1, y1], i) => {
    const [x2, y2] = pts[(i + 1) % pts.length] ?? [x1, y1];
    area += x1 * y2 - x2 * y1;
  });
  if (area < 0) pts.reverse();
  return `M${pts.map(([x, y]) => `${n(x)} ${n(y)}`).join("L")}z`;
}

/** Una elipse (o un círculo), en el sentido de las agujas del reloj. */
export const O = (cx: number, cy: number, rx: number, ry: number = rx): Trazo =>
  `M${n(cx - rx)} ${n(cy)}a${n(rx)} ${n(ry)} 0 1 1 ${n(2 * rx)} 0a${n(rx)} ${n(ry)} 0 1 1 ${n(-2 * rx)} 0z`;

/** Corre un trozo de camino (solo los que empiezan con M absoluta y siguen con movimientos relativos o absolutos). */
export function correr(t: Trazo, dx: number, dy = 0): Trazo {
  // Corre cada par absoluto después de M o L. Los arcos y las líneas relativas no cambian.
  return t.replace(/([ML])(-?[\d.]+) (-?[\d.]+)/g, (_, c: string, x: string, y: string) => `${c}${n(Number(x) + dx)} ${n(Number(y) + dy)}`);
}

/** Varias copias de unos trazos, cada `paso` filas, `veces` veces. */
export const copias = (trazos: Trazo[], paso: number, veces: number): Trazo[] =>
  Array.from({ length: veces }, (_, i) => trazos.map((t) => correr(t, i * paso))).flat();

/** Una capa de color de una figura: el nombre del relleno (una clase `f-…` del viaje) y sus trazos. */
export type Capa = readonly [relleno: string, trazos: readonly Trazo[]];

export interface ComoVa {
  /** Con el borde de tinta. */
  borde?: boolean;
  /** Con el halo de papel y la sombra dura: lo que va adelante, como una calcomanía. */
  frente?: boolean;
}

/** El cuerpo de una figura: la silueta (sombra, halo, borde) y un camino por color. */
export function figura(capas: readonly Capa[], como: ComoVa = {}): string {
  const silueta = capas.flatMap(([, t]) => t).join("");
  let svg = "";
  if (como.frente) svg += `<path class="v-sombra" d="${silueta}" transform="translate(.45 .45)"/><path class="v-halo" d="${silueta}"/>`;
  if (como.borde || como.frente) svg += `<path class="v-borde" d="${silueta}"/>`;
  for (const [relleno, t] of capas) if (t.length) svg += `<path class="f-${relleno}" d="${t.join("")}"/>`;
  return svg;
}

/** Un SVG con su `viewBox` en filas. */
export const svg = (x: number, y: number, w: number, h: number, cuerpo: string): string =>
  `<svg viewBox="${n(x)} ${n(y)} ${n(w)} ${n(h)}" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">${cuerpo}</svg>`;

/**
 * Una caja HTML ubicada en filas dentro de su padre: lo que se mueve se mueve con ella. `x` e `y` son su esquina de
 * arriba a la izquierda; `ox` y `oy`, su punto de giro en filas desde esa esquina.
 */
export function caja(clase: string, x: number, y: number, w: number, h: number, adentro: string, giro?: readonly [number, number], extra = ""): string {
  // El punto de giro va siempre: si no, una caja adentro de otra heredaría el de su madre.
  const [ox, oy] = giro ?? [w / 2, h / 2];
  return `<span class="v-p ${clase}" style="--x:${n(x)};--y:${n(y)};--w:${n(w)};--h:${n(h)};--ox:${n(ox)};--oy:${n(oy)}${extra}">${adentro}</span>`;
}

/**
 * Una figura de dos cuadros que se turnan (el trote, el aleteo, el paso): una tira con los dos lado a lado dentro de una
 * ventana recortada, que salta con `steps()`. Es una capa en lugar de dos.
 */
export function dosCuadros(clase: string, x: number, y: number, w: number, h: number, vb: readonly [number, number, number, number], a: string, b: string): string {
  const [vx, vy, vw, vh] = vb;
  const tira = svg(vx, vy, vw * 2, vh, a + `<g transform="translate(${n(vw)} 0)">${b}</g>`);
  return caja(`v-tira ${clase}`, x, y, w, h, `<span class="v-cuadros">${tira}</span>`);
}

/** Cuánto lugar se deja alrededor de cada cuadro, en filas: la ventana recorta, y el borde y el halo salen del dibujo. */
export const MARGEN = 1.4;

/**
 * Una capa que corre en bucle: copias de su baldosa de `ancho` filas, lado a lado, en un solo SVG. Corre una baldosa
 * exacta por vuelta, así no salta en ningún ancho. Va en dos cajas: la de afuera frena en Ya casi y la de adentro corre.
 */
export function capa(clase: string, ancho: number, velocidad: number, baldosa: (dx: number) => string, lejos = true): string {
  // Copias para cubrir la franja más ancha (unas 120 filas) más una baldosa.
  const veces = Math.ceil(130 / ancho) + 1;
  let cuerpo = "";
  for (let i = 0; i < veces; i++) cuerpo += baldosa(i * ancho);
  const largo = veces * ancho;
  const dibujo = `<svg viewBox="0 0 ${largo} 24" preserveAspectRatio="xMinYMin meet" aria-hidden="true" focusable="false">${cuerpo}</svg>`;
  return (
    `<span class="v-capa ${clase}${lejos ? " v-lejos" : ""}" style="--b:${ancho};--vel:${velocidad};--largo:${largo}">` +
    `<span class="v-frena"><span class="v-corre">${dibujo}</span></span></span>`
  );
}

/** Una chispa de cuatro puntas: crema en oscuro y magenta en claro. */
export const CHISPA = svg(-1, -1, 2, 2, `<path class="f-chispa" d="M0 -1L.28 -.28L1 0L.28 .28L0 1L-.28 .28L-1 0L-.28 -.28z"/>`);

/** Los aros planos: tres anillos del mismo color al 30, 18 y 8 %, separados 1,5 filas. */
export const AROS = svg(-6, -6, 12, 12, `<circle class="v-aro" cx="0" cy="0" r="2.5"/><circle class="v-aro" cx="0" cy="0" r="4"/><circle class="v-aro" cx="0" cy="0" r="5.5"/>`);

/**
 * El micro (#773): un micro de juguete, de vinilo, de la misma caja que los muñecos y los premios. Son imágenes hechas de antemano con su
 * molde (`scripts/micro-a-imagen.mjs`), puestas en capas: atrás el techo y los asientos, después la gente y la carga, y adelante la chapa
 * con sus ventanillas caladas, sus cortinitas y el caño de la parrilla. Por eso la gente se ve adentro. Acá está qué va en cada lugar.
 *
 * Stellar va con su logo oficial, sin tocarle nada: su política de marca no deja redibujarlo ni cambiarle el color. Por eso la imagen trae
 * solo su placa, lisa y oscura, con su marco y sus tornillos. Encima va su archivo, en blanco, con aire y más chico que TINKAZO.
 */
import type { Hoja } from "./imagenes";
import { ADENTRO, ALTO_MICRO, ANCHO_MICRO, CREMA, HOJA, LADO_BULTO, LADO_LLAMA, LADO_RUEDA, LETRERO, LLAMA_DE_LA_MARCA, LOGO_STELLAR, NOMBRE, PINTURAS, PLACA, RUEDAS, SUELO, VENTANILLA, VOLANTE, type Lugar } from "./medidas";

export * from "./medidas";

export type Placa = "entera" | "media" | null;
/** El logo oficial de Stellar en blanco, tal como lo da Stellar: el mismo archivo de la portada. */
export const STELLAR = "/terceros/stellar/stellar-logo-blanco-511x128.webp";

/** Un pedazo de una hoja: dónde va en el micro, y dónde está en la hoja. */
export interface Recorte extends Lugar {
  readonly hoja: Hoja;
  readonly dx: number;
  readonly dy: number;
}
const C = HOJA.comun, suelto = (dx: number, x: number, y: number, lado: number): Recorte => ({ hoja: "comun", x, y, ancho: lado, alto: lado, dx, dy: C.suelto });
/** Cuántos bultos distintos hay. */
export const BULTOS = C.bultos.length;
export const FONDO: Recorte = { hoja: "comun", x: HOJA.x, y: C.fondo.y, ancho: HOJA.ancho, alto: C.fondo.alto, dx: 0, dy: 0 };
export const chapa = (color: number): Recorte => ({ hoja: color, x: HOJA.x, y: HOJA.y, ancho: HOJA.ancho, alto: HOJA.alto, dx: 0, dy: 0 });
export const rueda = (medio: number, brillo = false): Recorte => suelto(brillo ? C.brillo : C.rueda, medio - LADO_RUEDA / 2, SUELO - LADO_RUEDA / 2, LADO_RUEDA);
/** Quien maneja, desde la punta de su ventanilla. */
export const LLAMA: Recorte = suelto(C.llama, (VOLANTE.ancho - LADO_LLAMA) / 2 - 0.6, 1.1, LADO_LLAMA);
/** Un bulto, desde la punta de su lugar en el techo. */
export const bulto = (i: number): Recorte => suelto(C.bultos[i % BULTOS] as number, 0, 0, LADO_BULTO);
export const placaDe = (cual: "entera" | "media"): Recorte => {
  const p = PLACA[cual], a = HOJA.placas.aire;
  return { hoja: "placas", x: p.x - a, y: p.y - a, ancho: p.ancho + 2 * a, alto: p.alto + 2 * a, dx: 0, dy: HOJA.placas[cual] };
};

/* ------------------------------------------------------------------ en la página */

export const u = (n: number): string => `calc(var(--u)*${+n.toFixed(3)})`;
export const caja = (c: Lugar): string => `left:${u(c.x)};top:${u(c.y)};width:${u(c.ancho)};height:${u(c.alto)}`;
/** Un recorte en su lugar. Mientras su hoja no llegó no se ve nada, y abajo está la silueta. */
const poner = (r: Recorte, clase = ""): string => `<i class="mi-hoja${clase && ` ${clase}`}" data-hoja="${r.hoja}" style="${[caja(r), `background-image:var(--mi-${r.hoja},none)`, `background-position:${u(-r.dx)} ${u(-r.dy)}`].join(";")}"></i>`;

export const fondoHtml = (): string => poner(FONDO);
export const chapaHtml = (color: number): string => poner(chapa(color), "mi-chapa");
export const bultoHtml = (i: number): string => poner(bulto(i));
/** La llama lanuda maneja. */
export const llamaHtml = (): string => `<div class="mi-gente mi-maneja" style="${caja(VOLANTE)}">${poner(LLAMA, "mi-llama")}</div>`;
export const placaHtml = (cual: "entera" | "media"): string => `<i class="mi-placa-lisa" style="${caja(PLACA[cual])}"></i>${poner(placaDe(cual), "mi-placa-sombra")}<div class="mi-placa" style="${caja(PLACA[cual])}"></div>`;
/** Va en la placa de esa chapa: mientras su imagen no llegó no se muestra, así nunca queda solo en un micro que no dice de quién es. */
export const stellarHtml = (color: number): string => `<img class="mi-stellar" src="${STELLAR}" alt="" style="${[caja(LOGO_STELLAR), `visibility:var(--mi-ve-${color},hidden)`].join(";")}" />`;
/** El color del lugar sobre lo de abajo de la chapa, con su misma forma. */
export const aireHtml = (color: number): string => `<i class="mi-aire" style="${[caja(chapa(color)), ...["-webkit-mask", "mask"].map((m) => `${m}:var(--mi-${color},linear-gradient(transparent,transparent)) 0 0/100% 100%`)].join(";")}"></i>`;
/** Dónde están la llama y las letras de la marca. */
export const LETRAS: Lugar = { x: LLAMA_DE_LA_MARCA.x - 0.6, y: LLAMA_DE_LA_MARCA.y - 0.6, ancho: NOMBRE.x + NOMBRE.ancho - LLAMA_DE_LA_MARCA.x + 1.2, alto: 15.4 };
/** En el agua las letras no se leen: va su lugar, liso y del color de la chapa, así la marca no aparece dada vuelta. */
export const sinLetrasHtml = (color: number): string => `<i class="mi-sin-letras" style="${[caja(LETRAS), `color:${PINTURAS[color]?.chapa}`].join(";")}"></i>`;
/** Cada rueda: abajo lo oscuro de su hueco, lo que gira, y la luz, que queda quieta. */
export const ruedasHtml = (): string => RUEDAS.map((x) => {
  const enElMedio = { ...rueda(x), x: 0, y: 0 };
  return `<div class="mi-rueda" style="${caja(rueda(x))}">${poner(enElMedio, "mi-gira")}${poner({ ...rueda(x, true), x: 0, y: 0 })}</div>`;
}).join("");

/* ------------------------------------------------------------------ la silueta */

/** Lo oscuro de adentro del guardabarros, detrás de cada rueda. */
export const HUECOS = RUEDAS.map((x) => `M${x - 11} 64.2a11 11 0 0 1 22 0z`).join("");

/**
 * El micro liso de su color, con las ventanillas en su lugar: lo que se ve mientras la imagen no llegó. Queda siempre debajo de ella y un poco
 * más adentro, así nunca asoma. Son trazos en las unidades del micro: los usa también el video.
 */
export function silueta(color: number): readonly (readonly [fondo: string, trazo: string])[] {
  const p = PINTURAS[color] ?? PINTURAS[0]!, r = ({ x, y, ancho, alto }: Lugar, k = 3): string => `M${x + k} ${y}h${+(ancho - 2 * k).toFixed(2)}q${k} 0 ${k} ${k}v${+(alto - 2 * k).toFixed(2)}q0 ${k} ${-k} ${k}h${+(2 * k - ancho).toFixed(2)}q${-k} 0 ${-k} ${-k}v${+(2 * k - alto).toFixed(2)}q0 ${-k} ${k} ${-k}z`;
  return [
    [p.chapa, `M9 17h96q6 0 6 7v16q12 2 12.5 14v9H4V23q0-6 5-6z${r({ x: 76.6, y: 1.8, ancho: 35.6, alto: 10 })}`],
    [p.panza, "M4 53q15-1 30 2t34 1 48 3h5.5v4.6H4z"],
    [CREMA, "M10.5 11.4h92q5.5 0 7 5.1H5.5q1-5.1 5-5.1z"],
    ["#e9dcee", r({ x: 0, y: 61.2, ancho: 9.4, alto: 2.8 }, 1.3) + r({ x: 115.4, y: 61, ancho: 11.6, alto: 3 }, 1.3) + r({ x: 117, y: 46.2, ancho: 7.4, alto: 7.4 }, 3.7)],
    [ADENTRO, Array.from({ length: 5 }, (_, i) => r({ ...VENTANILLA, x: +(VENTANILLA.x + i * VENTANILLA.paso).toFixed(2) })).join("") + r(VOLANTE)],
    ["#0c0812", r(LETRERO, 1.4)],
    ["#1d1430", HUECOS],
  ];
}
const enSvg = (adentro: string, clase: string): string => `<svg class="${clase}" viewBox="0 0 ${ANCHO_MICRO} ${ALTO_MICRO}" aria-hidden="true">${adentro}</svg>`;
export const siluetaSvg = (color: number): string => enSvg(silueta(color).map(([c, d]) => `<path fill="${c}" d="${d}"/>`).join(""), "mi-silueta");

/* ------------------------------------------------------------------ el letrero */

/** Los colores del letrero: sus lucecitas apagadas, el resplandor y las letras. */
export const LUCES = { apagadas: "#3b2233", brillo: "#ff8a1f", letras: "#ffc04d" } as const;
/** De qué tamaño va el nombre en el letrero, en unidades del micro: entero y lo más grande que entra, sea cual sea la letra del aparato. */
export const letraDelLetrero = (nombre: string): number => +Math.min(5.8, (LETRERO.ancho - 2) / ([...nombre].length * 0.6)).toFixed(2);
/** El medio del letrero, y el renglón donde se apoya una letra de ese tamaño. */
export const enElLetrero = (letra: number): readonly [x: number, y: number] => [LETRERO.x + LETRERO.ancho / 2, +(LETRERO.y + LETRERO.alto / 2 + letra * 0.3).toFixed(2)];
/** El letrero prendido: el nombre del lugar a donde va, con letras de verdad y su resplandor, sobre las lucecitas apagadas. */
export function letreroSvg(nombre: string): string {
  const letra = letraDelLetrero(nombre), [x, y] = enElLetrero(letra), { x: x0, y: y0, ancho, alto } = LETRERO, renglon = ancho - 2.4;
  return enSvg(
    `<path fill="none" stroke="${LUCES.apagadas}" stroke-linecap="round" stroke-width=".5" stroke-dasharray="0 1.1" d="M${x0 + 1.2} ${y0 + 0.85}h${renglon}${`m-${renglon} 1.1h${renglon}`.repeat(5)}"/>` +
      `<text class="mi-dice" x="${x}" y="${y}" text-anchor="middle" font-size="${letra}" font-weight="700" fill="${LUCES.letras}" stroke="${LUCES.brillo}" stroke-width="1.5" stroke-opacity=".34" stroke-linejoin="round" paint-order="stroke">${nombre}</text>` +
      // Donde el micro es muy chico para leerlo: una guirnalda de luces, que no hace fuerza por decir nada.
      `<path class="mi-guirnalda" fill="none" stroke="${LUCES.letras}" stroke-linecap="round" stroke-width="2.5" stroke-dasharray="0 5" d="M${x0 + 4.5} ${y0 + alto / 2}h${ancho - 8.9}"/>`,
    "mi-letrero",
  );
}

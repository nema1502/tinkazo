/**
 * El micro (#773), pintado a mano: las letras, la llama de nuestro logo y la faja de aguayo están en la misma grilla que la chapa,
 * con su contorno y su mitad de abajo en sombra, como se pinta un micro de verdad.
 *
 * Stellar va con su logo oficial, sin tocarle nada: su política de marca no deja redibujarlo ni cambiarle el color. Por eso no se
 * pinta con cuadritos. Es su archivo, en blanco, sobre un cartel oscuro entre las dos ruedas, con aire y más chico que TINKAZO.
 */

import { disco, mapa, R, svg, trazos, type Px } from "./dibujo";

export const ANCHO_MICRO = 128;
export const ALTO_MICRO = 77;
/** Dónde está cada ventanilla, y cuánto mide. */
export const VENTANILLA = { x: 7, y: 19, paso: 18, ancho: 15, alto: 13 };
/** El vidrio de adelante, donde va quien maneja. */
export const VOLANTE = { x: 98, y: 20, ancho: 11, alto: 15 };
/** Los lugares del techo. */
export const TECHO = { x: 13, y: -6, paso: 19, lado: 15, cuantos: 4 };
/** La placa del logo de quien organiza: en su micro, el lugar de las letras. Si hay un solo micro, el lugar de la faja. */
export const PLACA = { entera: { x: 23, y: 35, ancho: 94, alto: 13 }, media: { x: 82, y: 35, ancho: 35, alto: 13 } };
/** El cartel de Stellar, y adentro su logo: 511 por 128, la proporción de su archivo. */
const CARTEL = { x: 39, y: 49, ancho: 46, alto: 13 };
export const LOGO_STELLAR = { x: 41.5, y: 50.4, ancho: 41, alto: 10.27 };

interface Pintura {
  readonly chapa: string;
  readonly sombra: string;
  readonly luz: string;
  readonly letra: string;
  readonly letraSombra: string;
  readonly zo: string;
  readonly zoSombra: string;
  readonly cortina: string;
}
const pintura = (chapa: string, sombra: string, luz: string, letraSombra: string, zo: string, zoSombra: string, cortina: string): Pintura => ({ chapa, sombra, luz, letra: "#fff6e9", letraSombra, zo, zoSombra, cortina });
export const PINTURAS: readonly Pintura[] = [
  pintura("#22cdbb", "#0f978a", "#7ff0e2", "#e3d0ae", "#ff5cb3", "#c23a83", "#ff5cb3"),
  pintura("#ff5cb3", "#bf3a82", "#ffa6d6", "#f0cfe0", "#ffd24d", "#d99a1c", "#22cdbb"),
  pintura("#ff8b3d", "#c9591a", "#ffc08f", "#f3d3b6", "#7a2bd6", "#4f1a92", "#9b7bff"),
  pintura("#9b7bff", "#6647d6", "#cbb9ff", "#d9cdf5", "#ffd24d", "#d99a1c", "#ff8b3d"),
  pintura("#5fcf6c", "#338f45", "#aef0b2", "#dbeccf", "#ff5cb3", "#c23a83", "#ffd24d"),
];

const K = "#171126", METAL = "#a39ab4";

/* ------------------------------------------------------------------ las letras */

const GORDA: Readonly<Record<string, string>> = {
  T: "1111111/1111111/1111111/..111/..111/..111/..111/..111/..111/..111/..111",
  I: "111/111/111/111/111/111/111/111/111/111/111",
  N: "111..111/1111.111/1111.111/11111111/11111111/11111111/11111111/111.1111/111.1111/111..111/111..111",
  K: "111..111/111.1111/111.111/1111111/111111/111111/111111/1111111/111.111/111.1111/111..111",
  A: "..1111/.111111/11111111/111..111/111..111/11111111/11111111/11111111/111..111/111..111/111..111",
  Z: "11111111/11111111/11111111/....1111/...1111/..1111/.1111/1111/11111111/11111111/11111111",
  O: "..1111/.111111/11111111/111..111/111..111/111..111/111..111/111..111/11111111/.111111/..1111",
};
/** Las lucecitas del letrero: cinco filas de tres, por letra. */
const LUCES: Readonly<Record<string, string>> = { A: ".1/1.1/111/1.1/1.1", C: ".11/1/1/1/.11", D: "11/1.1/1.1/1.1/11", E: "111/1/11/1/111", G: ".11/1/1.1/1.1/.11", I: "111/.1/.1/.1/111", L: "1/1/1/1/111", M: "1.1/111/111/1.1/1.1", N: "11/1.1/1.1/1.1/1.1", O: ".1/1.1/1.1/1.1/.1", P: "11/1.1/11/1/1", R: "11/1.1/11/1.1/1.1", S: ".11/1/.1/..1/11", T: "111/.1/.1/.1/.1", U: "1.1/1.1/1.1/1.1/111", V: "1.1/1.1/1.1/1.1/.1", Y: "1.1/1.1/.1/.1/.1", Z: "111/..1/.1/1/111" };
// La llama de nuestro logo, con sus medidas: la cola, el lomo largo, el cuello derecho y una oreja adelante
const LLAMA = ".............11/.............11/.........111111/.........111111/.........111111/..........111/..........111/11........111/111111111111/111111111111/.11111111111/.11111111111/.11111111111/.11.11..11.11/.11.11..11.11/.11.11..11.11/.11.11..11.11";
// El tejido de rombos del aguayo
const FAJA = "a...b.../.a.bab.a/..abbba./.a.bab.a/a...b...";

const anchoDe = (forma: string): number => Math.max(...forma.split("/").map((f) => f.length));

/** Una forma con su contorno oscuro y su mitad de abajo en sombra. */
function pintada(forma: string, x: number, y: number, luz: string, sombra: string): Px[] {
  const px = mapa(forma, { "1": luz }, x, y), alto = forma.split("/").length;
  return [
    ...px.map(([a, b, w, h]) => R(a - 1, b - 1, w + 2, h + 2, K)),
    ...px.map((p) => (p[1] - y >= alto * 0.62 ? R(p[0], p[1], p[2], p[3], sombra) : p)),
  ];
}
function palabra(texto: string, letras: Readonly<Record<string, string>>, x: number, y: number, luz: string, sombra: string): Px[] {
  const formas = [...texto].map((l) => letras[l] ?? "");
  let q = x;
  const px = formas.map((f) => {
    const p = pintada(f, q, y, luz, sombra);
    q += anchoDe(f) + 1;
    return p;
  });
  // Primero todos los contornos: el de una letra no pisa a la de al lado
  return [...px.flatMap((p) => p.filter(([, , , , c]) => c === K)), ...px.flatMap((p) => p.filter(([, , , , c]) => c !== K))];
}

/** El letrero de adelante, con el lugar a donde va. */
export function letrero(nombre: string): Px[] {
  const t = nombre.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase(), ancho = t.length * 4 + 3, x = 121 - ancho;
  return [R(x - 1, 2, ancho + 2, 11, K), R(x, 3, ancho, 9, "#2a1420"), ...[...t].flatMap((l, i) => mapa(LUCES[l] ?? "", { "1": "#ffb84d" }, x + 2 + i * 4, 5))];
}

/* ------------------------------------------------------------------ la chapa */

/** El medio de cada rueda, y la fila donde está. */
export const RUEDAS = [26, 98], SUELO = 68;
export type Placa = "entera" | "media" | null;

/** Un cartel de esquinas en escalón, con su filo de luz. */
const cartel = ({ x, y, ancho, alto }: typeof CARTEL, filo: string): Px[] => [
  R(x + 1, y - 1, ancho - 2, alto + 2, filo), R(x - 1, y + 1, ancho + 2, alto - 2, filo), R(x, y, ancho, alto, filo), R(x + 1, y, ancho - 2, alto, K), R(x, y + 1, ancho, alto - 2, K),
];
/** La faja que sale del nombre hacia la trompa: dos filos de luz y los rombos en el medio. */
function faja(x: number, y: number, ancho: number, filo: string, a: string, b: string): Px[] {
  const vueltas = Math.ceil(ancho / 8), tira = FAJA.split("/").map((f) => f.repeat(vueltas).slice(0, ancho)).join("/");
  return [R(x, y, ancho, 1, filo), R(x, y + 8, ancho, 1, filo), ...mapa(tira, { a, b }, x, y + 2)];
}

/** La chapa de un micro: la parrilla del techo, la caja, las ventanillas vacías y la pintura. */
export function carroceria({ chapa: c, sombra: d, luz: l, letra, letraSombra, zo, zoSombra }: Pintura, placa: Placa): Px[] {
  const o = [R(10, 10, 74, 2, K), ...[12, 30, 48, 66, 82].map((x) => R(x, 12, 2, 3, K)), R(10, 7, 2, 4, K), R(82, 7, 2, 4, K), R(12, 8, 70, 1, "#6f6784")];
  o.push(R(4, 14, 116, 1, K), R(2, 15, 120, 50, K), R(4, 15, 114, 48, c), R(4, 15, 114, 2, l));
  o.push(R(118, 26, 6, 39, K), R(118, 27, 5, 36, c), R(118, 27, 5, 1, l));
  for (let i = 0; i < 5; i++) o.push(R(6 + i * 18, 18, 17, 15, K), R(7 + i * 18, 19, 15, 13, "#2f2550"));
  o.push(R(97, 18, 20, 18, K), R(98, 19, 18, 16, "#bfe6ff"), R(98, 19, 18, 3, "#e8f7ff"), R(109, 19, 1, 16, K));
  // La panza en sombra sube y baja como una ola, con un filo de luz
  for (let x = 4; x < 118; x += 2) {
    const y = 56 - Math.round(2.4 * Math.sin(x / 11 + 0.4));
    o.push(R(x, y, 2, 63 - y, d), R(x, y - 1, 2, 1, l));
  }
  o.push(R(4, 34, 92, 1, l), R(118, 54, 5, 9, d), ...pintada(LLAMA, 6, 36, zo, zoSombra));
  if (placa !== "entera") o.push(...palabra("TINKA", GORDA, 23, 36, letra, letraSombra), ...palabra("ZO", GORDA, 62, 36, zo, zoSombra));
  if (!placa) o.push(...faja(82, 37, 36, l, zo, letra));
  else {
    const p = PLACA[placa];
    o.push(R(p.x - 1, p.y - 1, p.ancho + 2, p.alto + 2, K));
  }
  o.push(...cartel(CARTEL, l));
  // Los pasarruedas, la defensa, los faros y el espejo
  o.push(...RUEDAS.flatMap((x) => disco(x, SUELO - 1, 11, K)), R(2, 63, 122, 2, K), R(117, 63, 11, 4, K), R(118, 64, 9, 2, METAL), R(0, 61, 6, 4, K), R(1, 62, 4, 2, METAL));
  o.push(R(120, 47, 4, 7, K), R(121, 48, 2, 5, "#fff3c4"), R(2, 49, 2, 6, K), R(2, 50, 2, 4, "#ff6b6b"), R(119, 30, 3, 1, K), R(121, 28, 5, 6, K), R(122, 29, 3, 4, "#bfe6ff"));
  return o;
}

/** Los flecos de las cortinas, que van delante de la gente. */
export const flecos = (c: string): Px[] => Array.from({ length: 5 }, (_, i) => [R(7 + i * 18, 19, 15, 1, c), ...Array.from({ length: 8 }, (_, q) => R(7 + i * 18 + q * 2, 20, 1, 1 + (q % 2), c))]).flat();

/** La rueda, en dos cuadros que se turnan: así gira en cuadritos. */
export function rueda(): Px[] {
  const goma = (x: number): Px[] => [...disco(x, 9, 8, K), ...disco(x, 9, 5, "#d3c3a6"), ...disco(x, 9, 4, "#8f8672")], c = "#fff6e9";
  return [
    ...goma(9), R(5, 9, 9, 1, c), R(9, 5, 1, 9, c), ...disco(9, 9, 1, K),
    ...goma(28), ...[-3, -2, -1, 1, 2, 3].flatMap((q) => [R(28 + q, 9 + q, 1, 1, c), R(28 + q, 9 - q, 1, 1, c)]), ...disco(28, 9, 1, K),
  ];
}

/** Lo que alumbran los faros. */
const luces = (): Px[] => Array.from({ length: 15 }, (_, i) => R(124 + i * 4, 48 - Math.round(i * 0.5), 4, 6 + Math.round(i * 1.35), `rgba(255,233,168,${(0.42 - i * 0.027).toFixed(3)})`));

/** Los bultos del techo, para los lugares que no ocupa un premio. */
export const BULTOS: readonly (() => Px[])[] = [
  () => [R(2, 5, 12, 10, K), R(3, 6, 10, 8, "#c9654a"), R(3, 6, 10, 2, "#e8916f"), R(6, 3, 4, 3, K), R(7, 4, 2, 2, "#d3c3a6"), R(5, 6, 1, 8, "#ffc75f"), R(10, 6, 1, 8, "#ffc75f")],
  () => [R(1, 7, 14, 8, K), R(2, 8, 12, 6, "#6647d6"), R(2, 9, 12, 1, "#ff5cb3"), R(2, 11, 12, 1, "#22cdbb"), R(2, 12, 12, 1, "#ff8b3d"), R(4, 5, 8, 3, K), R(5, 6, 6, 2, "#9b7bff")],
  () => [R(3, 4, 10, 11, K), R(4, 5, 8, 9, "#d8a873"), R(4, 5, 8, 2, "#f0cda0"), R(4, 9, 8, 1, "#a87446"), R(4, 12, 8, 1, "#a87446")],
];

/** La llama que maneja el primero, con su gorrito y su bufanda. También es quien va en los asientos libres. */
export const llama = (gorro: string, bufanda: string): Px[] => [
  R(4, 0, 3, 3, K), R(9, 0, 3, 3, K), R(3, 2, 11, 7, K), R(3, 8, 7, 8, K), R(5, 1, 1, 3, "#f6efe2"), R(10, 1, 1, 3, "#f6efe2"), R(4, 3, 9, 5, "#f6efe2"), R(4, 8, 5, 8, "#f6efe2"),
  R(4, 2, 8, 2, gorro), R(7, 5, 1, 2, K), R(11, 6, 2, 1, K), R(4, 12, 5, 2, bufanda),
];
export const llamaSvg = (i = 0): string => {
  const [gorro, bufanda] = ([["#6c4ce0", "#ff5cb3"], ["#22cdbb", "#ff8b3d"], ["#ff5cb3", "#22cdbb"], ["#ff8b3d", "#6c4ce0"]] as const)[i % 4] as readonly [string, string];
  return svg(16, 16, trazos(llama(gorro, bufanda)), "mi-llama");
};

const memoria = new Map<string, string>();
const pedir = (clave: string, hacer: () => string): string => {
  const hay = memoria.get(clave) ?? hacer();
  memoria.set(clave, hay);
  return hay;
};
const completo = (px: Px[], clase: string): string => svg(ANCHO_MICRO, ALTO_MICRO, trazos(px), clase);

export const chapaSvg = (i: number, placa: Placa): string => pedir(`chapa ${i} ${placa}`, () => completo([...luces(), ...carroceria(PINTURAS[i] as Pintura, placa)], "mi-chapa"));
export const flecosSvg = (i: number): string => pedir(`flecos ${i}`, () => completo(flecos((PINTURAS[i] as Pintura).cortina), "mi-flecos"));
export const sombraSvg = (): string => pedir("sombra", () => completo([R(6, 74, 114, 2, "rgba(10,6,20,.42)"), R(14, 76, 98, 1, "rgba(10,6,20,.3)")], "mi-sombra"));
export const letreroSvg = (nombre: string): string => pedir(`letrero ${nombre}`, () => completo(letrero(nombre), "mi-letrero"));
export const bultoSvg = (i: number): string => pedir(`bulto ${i % BULTOS.length}`, () => svg(16, 16, trazos((BULTOS[i % BULTOS.length] as () => Px[])())));
export const ruedasHtml = (): string => pedir("ruedas", () => RUEDAS.map((x) => `<i class="mi-rueda" style="left:calc(var(--u)*${x - 9});top:calc(var(--u)*${SUELO - 9})">${svg(38, 19, trazos(rueda()))}</i>`).join(""));

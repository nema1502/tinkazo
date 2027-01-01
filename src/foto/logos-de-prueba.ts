/**
 * Una colección de logos inventados para las pruebas de la pancarta (#749), pintados punto por punto: los comunes y los raros, que son los que se
 * perdían al ponerles una tela. `letra` dice qué puntos son el nombre: ahí se mide si se sigue leyendo.
 */

export type Punto = readonly [number, number, number, number];
export interface LogoDePrueba {
  readonly w: number;
  readonly h: number;
  punto(x: number, y: number): Punto;
  letra(x: number, y: number): boolean;
}

const NADA: Punto = [0, 0, 0, 0], BLANCO: Punto = [255, 255, 255, 255], NEGRO: Punto = [0, 0, 0, 255], VERDE: Punto = [20, 110, 80, 255], ROJO: Punto = [200, 30, 45, 255], NOCHE: Punto = [23, 17, 38, 255], CREMA: Punto = [255, 243, 226, 255], AMARILLO: Punto = [255, 226, 122, 255];

/** Cada letra, en cinco por siete cuadraditos. */
const LETRAS: Readonly<Record<string, readonly string[]>> = {
  M: ["#...#", "##.##", "#.#.#", "#.#.#", "#...#", "#...#", "#...#"],
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  C: [".####", "#....", "#....", "#....", "#....", "#....", ".####"],
};
type Donde = (x: number, y: number) => boolean;
/** Un nombre en un renglón, en una caja del archivo. */
function nombre(x0: number, y0: number, w: number, h: number, dice = "MARCA"): Donde {
  const columnas = dice.length * 6 - 1;
  return (x, y) => {
    const c = Math.floor(((x + 0.5 - x0) * columnas) / w), f = Math.floor(((y + 0.5 - y0) * 7) / h);
    return c >= 0 && f >= 0 && c < columnas && f < 7 && LETRAS[dice[Math.floor(c / 6)]!]![f]![c % 6] === "#";
  };
}
const redonda = (x0: number, y0: number, w: number, h: number, r: number): Donde => (x, y) => {
  const dx = Math.max(x0 + r - x - 0.5, x + 0.5 - x0 - w + r, 0), dy = Math.max(y0 + r - y - 0.5, y + 0.5 - y0 - h + r, 0);
  return x >= x0 && y >= y0 && x < x0 + w && y < y0 + h && Math.hypot(dx, dy) <= r;
};
const disco = (x0: number, y0: number, r: number): Donde => (x, y) => Math.hypot(x + 0.5 - x0, y + 0.5 - y0) <= r;
const nada: Donde = () => false;

type Color = Punto | ((x: number, y: number) => Punto);
const de = (c: Color, x: number, y: number): Punto => (typeof c === "function" ? c(x, y) : c);
/** Un nombre de un color sobre una caja de otro, o sobre nada. */
const logo = (w: number, h: number, letra: Donde, tinta: Color, caja: Donde = nada, fondo: Color = NADA): LogoDePrueba => ({ w, h, letra, punto: (x, y) => (letra(x, y) ? de(tinta, x, y) : caja(x, y) ? de(fondo, x, y) : NADA) });
/** Solo el borde de una caja, de ese grosor. */
const marco = (w: number, h: number, r: number, grosor: number, y0 = 0): Donde => {
  const afuera = redonda(0, y0, w, h, r), adentro = redonda(grosor, y0 + grosor, w - 2 * grosor, h - 2 * grosor, Math.max(0, r - grosor));
  return (x, y) => afuera(x, y) && !adentro(x, y);
};
const W = 300, H = 120, COMUN = nombre(40, 35, 220, 50), TODO: Donde = () => true, PLACA = redonda(0, 0, W, H, 24), CHICO = nombre(40, 80, 120, 40);
const mezcla = (a: Punto, b: Punto, k: number): Punto => [0, 1, 2].map((i) => Math.round(a[i]! + (b[i]! - a[i]!) * k)).concat(255) as unknown as Punto;
/** Una foto de mentira: un cielo, un cerro y el piso, con su grano. */
const foto = (x: number, y: number): Punto => {
  const grano = ((x * 37 + y * 101) % 19) - 9, cerro = 60 + 18 * Math.sin(x / 34), c: Punto = y < cerro ? [70, 120, 170, 255] : y < 95 ? [88, 72, 52, 255] : [54, 82, 46, 255];
  return [c[0] + grano, c[1] + grano, c[2] + grano, 255];
};
/** Cada letra dibujada solo con su contorno, de un punto de grosor. */
const fino = (donde: Donde, grosor: number): Donde => (x, y) => donde(x, y) && !(donde(x - grosor, y) && donde(x + grosor, y) && donde(x, y - grosor) && donde(x, y + grosor));
/** Un escudo con su dibujo calado, y un isotipo de aros: los dos con muchos bordes. */
const ESCUDO: Donde = (x, y) => disco(100, 98, 92)(x, y) && !(disco(100, 98, 80)(x, y) && !disco(100, 98, 72)(x, y)) && !(disco(100, 98, 60)(x, y) && (x + y) % 40 < 14);
const ISOTIPO: Donde = (x, y) => disco(100, 98, 92)(x, y) && Math.floor(Math.hypot(x + 0.5 - 100, y + 0.5 - 98) / 13) % 2 === 0;

export const LOGOS_DE_PRUEBA: Readonly<Record<string, LogoDePrueba>> = {
  "calado en caja blanca": logo(W, H, COMUN, NADA, TODO, BLANCO),
  "calado en caja negra": logo(W, H, COMUN, NADA, TODO, NEGRO),
  "calado en caja verde": logo(W, H, COMUN, NADA, TODO, VERDE),
  "calado en caja crema": logo(W, H, COMUN, NADA, TODO, CREMA),
  "calado en caja noche": logo(W, H, COMUN, NADA, TODO, NOCHE),
  "calado en caja blanca de puntas redondas": logo(W, H, COMUN, NADA, PLACA, BLANCO),
  "calado en un disco blanco": logo(200, 200, nombre(30, 75, 140, 50), NADA, disco(100, 100, 100), BLANCO),
  "calado en un disco rojo": logo(200, 200, nombre(30, 75, 140, 50), NADA, disco(100, 100, 100), ROJO),
  "calado en caja con degradado": logo(W, H, COMUN, NADA, TODO, (x) => mezcla(CREMA, AMARILLO, x / W)),
  "dibujo de color y nombre calado, en caja blanca": logo(W, H, nombre(110, 40, 160, 40), NADA, TODO, (x, y) => (disco(55, 60, 32)(x, y) ? ROJO : BLANCO)),
  "caja blanca con filete negro y nombre calado": logo(W, H, COMUN, NADA, TODO, (x, y) => (marco(W - 16, H - 16, 0, 5)(x - 8, y - 8) ? NEGRO : BLANCO)),
  "marco negro con letras negras": logo(W, H, COMUN, NEGRO, marco(W, H, 24, 9), NEGRO),
  "marco blanco con letras blancas": logo(W, H, COMUN, BLANCO, marco(W, H, 24, 9), BLANCO),
  "marco verde de puntas derechas con letras verdes": logo(W, H, COMUN, VERDE, marco(W, H, 0, 9), VERDE),
  "marco redondo con letras del mismo color": logo(200, 200, nombre(38, 78, 124, 44), ROJO, (x, y) => disco(100, 100, 100)(x, y) && !disco(100, 100, 90)(x, y), ROJO),
  "marco larguísimo con letras del mismo color, con aire": logo(512, 171, nombre(60, 60, 392, 50), NEGRO, marco(512, 103, 20, 9, 34), NEGRO),
  "muy largo, letras oscuras": logo(512, 171, nombre(4, 72, 504, 26, "MARCAMARCAMARCA"), [35, 48, 61, 255]),
  "muy largo en placa redonda con aire": logo(512, 171, nombre(50, 66, 412, 40, "MARCAMARCA"), BLANCO, redonda(0, 25, 512, 121, 30), NOCHE),
  "muy alto": logo(100, 300, (x, y) => [0, 1, 2, 3, 4].some((i) => nombre(25, 14 + i * 56, 50, 46, "MARCA"[i])(x, y)), VERDE),
  "muy alto en caja blanca": logo(100, 300, (x, y) => [0, 1, 2, 3, 4].some((i) => nombre(25, 14 + i * 56, 50, 46, "MARCA"[i])(x, y)), NEGRO, TODO, BLANCO),
  "cuadrado sin fondo": logo(200, 200, nombre(20, 70, 160, 60), NEGRO),
  "cuadrado en caja roja": logo(200, 200, nombre(20, 70, 160, 60), BLANCO, TODO, ROJO),
  "escudo verde con letras blancas": logo(200, 200, nombre(30, 75, 140, 50), BLANCO, disco(100, 100, 100), VERDE),
  "negro a medio transparentar": logo(W, H, COMUN, [0, 0, 0, 140]),
  "blanco a medio transparentar": logo(W, H, COMUN, [255, 255, 255, 170]),
  "un solo trazo fino, negro": logo(W, H, fino(nombre(20, 25, 260, 70), 2), NEGRO),
  "un solo trazo fino, blanco": logo(W, H, fino(nombre(20, 25, 260, 70), 2), BLANCO),
  "blanco sobre nada": logo(W, H, COMUN, BLANCO),
  "amarillo claro sobre nada": logo(W, H, COMUN, AMARILLO),
  "crema sobre nada": logo(W, H, COMUN, CREMA),
  "negro sobre nada": logo(W, H, COMUN, NEGRO),
  "noche sobre nada": logo(W, H, COMUN, NOCHE),
  "gris sobre nada": logo(W, H, COMUN, [128, 128, 128, 255]),
  "letras con degradado": logo(W, H, COMUN, (x) => mezcla([255, 140, 60, 255], [110, 30, 150, 255], (x - 40) / 220)),
  "mitad blanco y mitad negro, sobre nada": logo(W, H, COMUN, (x) => (x < 150 ? BLANCO : NEGRO)),
  "placa con degradado y letras blancas": logo(W, H, COMUN, BLANCO, TODO, (x) => mezcla([220, 40, 110, 255], [70, 40, 160, 255], x / W)),
  "letras blancas sobre una foto": logo(W, H, COMUN, BLANCO, TODO, foto),
  "placa de noche con letras claras": logo(W, H, COMUN, BLANCO, PLACA, NOCHE),
  "caja blanca con letras negras": logo(W, H, COMUN, NEGRO, TODO, BLANCO),
  "caja azul con letras amarillas": logo(W, H, COMUN, AMARILLO, TODO, [15, 60, 140, 255]),
  "chico y corrido a una punta, en caja blanca": logo(W, 150, CHICO, VERDE, TODO, BLANCO),
  // Apilados: arriba un dibujo que pesa casi todo, y abajo el nombre, que es poco del logo y es lo que hay que leer.
  "escudo grande con nombre blanco debajo": logo(200, 260, nombre(30, 205, 140, 40), BLANCO, ESCUDO, VERDE),
  "escudo grande con nombre blanco chico debajo": logo(200, 230, nombre(60, 205, 80, 18), BLANCO, ESCUDO, ROJO),
  "isotipo grande con nombre amarillo debajo": logo(200, 260, nombre(30, 205, 140, 40), AMARILLO, ISOTIPO, [220, 60, 110, 255]),
  "isotipo grande con nombre amarillo fuerte debajo": logo(200, 260, nombre(30, 205, 140, 40), [255, 200, 0, 255], ISOTIPO, [15, 60, 140, 255]),
  "isotipo negro grande con nombre blanco debajo": logo(200, 260, nombre(30, 205, 140, 40), BLANCO, ISOTIPO, NEGRO),
  "isotipo claro grande con nombre negro debajo": logo(200, 260, nombre(30, 205, 140, 40), NEGRO, ISOTIPO, BLANCO),
  "isotipo a la izquierda y nombre blanco al lado": logo(W, 100, nombre(110, 32, 180, 36), BLANCO, (x, y) => ISOTIPO(x * 2, y * 2), [220, 60, 110, 255]),
};

/** Los que no se leen enteros en ninguna tela: en cada una se pierde alguna letra, o no traen nada dibujado. */
export const SIN_TELA: Readonly<Record<string, LogoDePrueba>> = {
  "letras con degradado de blanco a negro": logo(W, H, COMUN, (x) => mezcla(BLANCO, NEGRO, (x - 40) / 220)),
  // El blanco pide una tela oscura y el negro una clara: en la del medio el dibujo se ve casi entero, y el nombre se borra.
  "aros blancos y negros con nombre verde debajo": logo(200, 230, nombre(60, 205, 80, 18), VERDE, ISOTIPO, (x, y) => (Math.floor(Math.hypot(x + 0.5 - 100, y + 0.5 - 98) / 13) % 4 ? NEGRO : BLANCO)),
  "nada dibujado": logo(174, 100, nada, NADA),
  "un solo color, sin ningún dibujo": logo(200, 100, nada, NADA, TODO, [90, 90, 90, 255]),
};

/** Los mismos puntos, como los da un lienzo. */
export function puntosDelLogo({ w, h, punto }: LogoDePrueba): { d: Uint8ClampedArray<ArrayBuffer>; w: number; h: number } {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set(punto(x, y), (y * w + x) * 4);
  return { d, w, h };
}

/** El mismo logo llevado a `lado` en su lado más largo, como lo exporta un programa de dibujo: con el borde de cada cosa suavizado. */
export function suavizado(l: LogoDePrueba, lado: number): LogoDePrueba {
  const k = Math.max(l.w, l.h) / lado, w = Math.max(1, Math.round(l.w / k)), h = Math.max(1, Math.round(l.h / k)), VECES = 4;
  return {
    w, h,
    letra: (x, y) => l.letra((x + 0.5) * k - 0.5, (y + 0.5) * k - 0.5),
    punto: (x, y) => {
      let r = 0, g = 0, b = 0, a = 0;
      for (let j = 0; j < VECES; j++) for (let i = 0; i < VECES; i++) {
        const p = l.punto((x + (i + 0.5) / VECES) * k - 0.5, (y + (j + 0.5) / VECES) * k - 0.5);
        r += p[0] * p[3];
        g += p[1] * p[3];
        b += p[2] * p[3];
        a += p[3];
      }
      return a ? [r / a, g / a, b / a, a / VECES ** 2] : NADA;
    },
  };
}

/**
 * Los ocho lugares del viaje en micro (#773). Cada uno se dibuja en dos planos que corren a distinta velocidad, sobre una
 * baldosa de 320 por 120 cuadritos que se repite, y tiene algo suyo que se mueve: las parabas de Santa Cruz, el teleférico de
 * La Paz, el agua y los flamencos de Uyuni, las huellas de Sucre, el tren de Cusco, los veleros de Cartagena, el faro de
 * Montevideo y el papel picado de Acolman.
 *
 * Son lugares y nunca países. Nada es religioso ni ceremonial, y ningún cerro es uno que se reconozca. No va nada de lo que es
 * de quien gana: ni papelitos que caen ni un amarillo que mande.
 *
 * El micro va adelante y tapa la parte de abajo: lo que cuenta de cada lugar está de la fila 75 para arriba.
 */

import { azar, disco, mapa, R, svg, trazos, type Px } from "./dibujo";
import type { LugarId } from "./ruta";

/** La baldosa que se repite. */
export const ANCHO = 320;
export const ALTO = 120;

/** Algo que se mueve. Va en una caja aparte: sobre un plano, y corre con él, o en el aire. */
export interface Vivo {
  readonly capa: "lejos" | "medio" | "aire";
  readonly x: number;
  readonly y: number;
  readonly ancho: number;
  readonly alto: number;
  /** Uno o dos cuadros. Con dos, se turnan. */
  readonly cuadros: readonly (readonly Px[])[];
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
  lejos(): Px[];
  medio(): Px[];
  vivos(): Vivo[];
}

type Azar = (desde: number, hasta: number) => number;
const K = "#171126", LUZ = "#ffd98a", CREMA = "#fff6e9";

/* ------------------------------------------------------------------ las piezas */

/** Un cerro en escalones, con el lado de la luz más claro y, si es alto, su nieve. */
function cerro(cx: number, alto: number, ancho: number, luz: string, sombra: string, nieve = 0, base = ALTO): Px[] {
  const o: Px[] = [];
  for (let i = 0; i < alto; i += 3) {
    const w = Math.max(3, Math.round((((alto - i) / alto) * ancho) / 6) * 3), blanco = nieve > 0 && i > alto - nieve - (i % 6 ? 3 : 0);
    o.push(R(cx - w, base - i - 3, w, 3, blanco ? "#ffffff" : luz), R(cx, base - i - 3, Math.round((w * 0.8) / 3) * 3 + 3, 3, blanco ? "#c3c8ee" : sombra));
  }
  return o;
}

/** Un perfil en columnas, para una loma o un monte. */
const perfil = (paso: number, alto: (x: number) => number, color: string): Px[] =>
  Array.from({ length: Math.ceil(ANCHO / paso) }, (_, i) => {
    const h = Math.round(alto(i * paso));
    return R(i * paso, ALTO - h, paso, h, color);
  });
/** Una onda que cierra justo al final de la baldosa. */
const onda = (x: number, veces: number, corrida = 0): number => Math.sin((x / ANCHO) * Math.PI * 2 * veces + corrida);

function palma(x: number, alto: number): Px[] {
  const y = ALTO - alto, hoja = "#5cb37c", sombra = "#33805c", o: Px[] = [];
  for (let i = 0; i < alto; i += 6) o.push(R(x + (i > alto * 0.6 ? 0 : 1), ALTO - i - 6, 3, 6, "#8a5f45"), R(x + (i > alto * 0.6 ? 0 : 1), ALTO - i - 6, 3, 1, "#5b3a30"));
  for (const [a, b, w, c] of [[-15, 6, 4, sombra], [-13, 3, 6, sombra], [-10, 0, 9, hoja], [-7, -3, 8, hoja], [-3, -6, 9, hoja], [3, -3, 9, hoja], [5, 0, 9, hoja], [11, 3, 6, sombra], [14, 6, 4, sombra], [-6, 3, 5, sombra], [-8, 6, 4, sombra], [5, 3, 5, sombra], [8, 6, 4, sombra], [-1, -1, 6, sombra]] as const) o.push(R(x + a, y + b, w, 3, c));
  return o;
}

function casa(x: number, base: number, ancho: number, alto: number, pared: string, sombra: string, z: Azar, techo = ""): Px[] {
  const y = base - alto, o = [R(x, y, ancho, alto, pared), R(x + ancho - 2, y, 2, alto, sombra)], v: Px[] = [];
  if (techo) o.push(R(x - 1, y - 3, ancho + 2, 3, techo));
  for (let b = y + 4; b + 4 <= base - 2; b += 9) for (let a = x + 3; a + 3 <= x + ancho - 3; a += 6) v.push(R(a, b, 3, 4, z(0, 9) < 6 ? LUZ : K));
  return [...o, ...v.sort((a, b) => a[4].localeCompare(b[4]))];
}

/** Una nube plana, en escalones. */
const nube = (x: number, y: number, ancho: number, clara: string, sombra: string): Px[] => [
  R(x + 9, y, Math.round(ancho * 0.45), 4, clara), R(x + 3, y + 4, Math.round(ancho * 0.78), 4, clara), R(x, y + 8, ancho, 4, clara), R(x + 6, y + 12, ancho - 15, 3, sombra),
];

function estrellas(cuantas: number, semilla: number, hasta: number): Px[] {
  const z = azar(semilla);
  return Array.from({ length: cuantas }, () => {
    const lado = z(0, 6) ? 1 : 2;
    return R(z(0, ANCHO - 2), z(0, hasta), lado, lado, z(0, 3) ? CREMA : "#b9b2ff");
  });
}

// Media panza del toborochi en cada fila, de arriba abajo: el cuello fino, la botella y las raíces
const BOTELLA = [3, 3, 4, 5, 6, 8, 9, 10, 10, 10, 9, 8, 7, 8, 10];
/** El toborochi: el tronco panzón como una botella, con sus púas, las ramas gruesas y la copa redonda llena de flores. */
export function toborochi(x: number, e: number, semilla: number): Px[] {
  const z = azar(semilla), suerte = (): number => z(0, 999) / 1000, T = "#86a67c", L = "#aecb9c", S = "#5f8059", o: Px[] = [], q = (n: number): number => Math.round(n * e);
  for (const [a, b, w, h] of [[-15, -60, 4, 12], [-12, -51, 8, 5], [-6, -48, 12, 5], [6, -54, 8, 5], [11, -63, 4, 13], [-2, -64, 5, 18]] as const) o.push(R(x + q(a), ALTO + q(b), q(w), q(h), S));
  for (const [i, m] of BOTELLA.entries()) {
    const w = q(m), arriba = ALTO + q(-45 + i * 3), alto = ALTO + q(-42 + i * 3) - arriba, d = Math.round(w * 0.35);
    o.push(R(x - w, arriba, w * 2, alto, T), R(x - w, arriba, Math.max(1, q(2)), alto, L), R(x + d, arriba, w - d, alto, S));
  }
  for (let i = 3; i < 13; i++)
    for (let k = -2; k <= 2; k++) {
      const a = k * 5 + (i % 2 ? 2 : 0);
      if (Math.abs(a) < (BOTELLA[i] ?? 0) - 2) o.push(R(x + q(a), ALTO + q(-44 + i * 3), Math.max(1, q(1)), Math.max(1, q(1)), "#eaf3da"));
    }
  // La copa: una sola masa redonda en cuatro rosas, con la luz arriba a la izquierda y el borde mordido
  const flores = ["#ffc4e2", "#ff8fc6", "#ff5cb3", "#d63f92"] as const, ancho = 31 * e, alto = 18 * e, medio = ALTO - 66 * e;
  for (let dy = -alto; dy <= alto; dy += 3)
    for (let dx = -ancho; dx <= ancho; dx += 3) {
      const a = dx / ancho, b = dy / alto, lejos = a * a + b * b, r = suerte();
      if (lejos > 1.02 || (lejos > 0.72 && r < 0.38) || (lejos > 0.3 && r < 0.035)) continue;
      const luz = b * 0.75 + a * 0.35 + (suerte() - 0.5) * 0.9;
      o.push(R(Math.round((x + dx) / 3) * 3, Math.round((medio + dy) / 3) * 3, 3, 3, flores[luz < -0.55 ? 0 : luz < 0.05 ? 1 : luz < 0.62 ? 2 : 3]));
    }
  return o;
}

/* ------------------------------------------------------------------ lo que se mueve */

const PARABA = { b: "#4d6bff", w: "#2f43c4", W: "#8fa3ff", t: "#2f43c4", k: K, o: "#ffc75f" };
const paraba = (): Px[][] => [
  mapa("........ww/.......wwww/........wwwW/........wwwwW/.........wwwwW/ttt.......wwwwbbbbb/.ttttttbbbbwwbbbbobb/...tttbbbbbbbbbbbbbkk/......bbbbbbbbbbbbb.kk/.........bbbbbbb", PARABA),
  mapa("/////ttt...........bbbbb/.ttttttbbbbbbbbbbobb/...tttbbbwwwbbbbbbbkk/......bbwwwwbbbbbbb.kk/.......wwwwWbbbb/......wwwwW/.....wwwW/....wwW", PARABA),
];
const FLAMENCO = { p: "#ff8fc6", P: "#ff5cb3", k: K, l: "#e0559b" };
const flamenco = (): Px[][] => [
  mapa(".........kk/........kPP/.........PPP/..........PPP/..........pPPp......pp/llllll..ppppppppp..pppp/......pppppppppppppp..kk/........pppppppp", FLAMENCO),
  mapa("////....................pp/llllll..ppppppppp..pppp/......ppPPPPpppppppp..kk/........PPPPppp/........PPP/.......PPP/.......kP/.......kk", FLAMENCO),
];
const GAVIOTA = { w: CREMA, k: K };
const gaviota = (): Px[][] => [mapa("ww.....ww/.ww...ww/..wwwww/....k", GAVIOTA), mapa("/...www/.wwwwwww/ww..k..ww", GAVIOTA)];

const cabina = (c: string, s: string): Px[] => [
  R(8, 0, 2, 4, K), R(1, 3, 16, 12, K), R(0, 5, 18, 8, K), R(2, 4, 14, 10, c), R(1, 6, 16, 6, c), R(3, 5, 5, 5, "#cfeaff"), R(10, 5, 5, 5, "#cfeaff"), R(3, 5, 5, 1, "#ffffff"), R(10, 5, 5, 1, "#ffffff"), R(2, 12, 14, 2, s), R(5, 8, 2, 2, K), R(11, 8, 2, 2, K), R(3, 10, 12, 1, s),
];

/** Un tren de dos vagones y su coche de adelante, que va hacia la derecha. */
function tren(): Px[] {
  const o: Px[] = [];
  for (const [i, x] of [0, 38, 76].entries()) {
    const frente = i === 2, w = frente ? 40 : 35;
    o.push(R(x, 0, w, 15, K), R(x + 1, 1, w - 2, 9, "#2f74d0"), R(x + 1, 1, w - 2, 2, "#7db4ff"), R(x + 1, 8, w - 2, 2, "#fff0c9"), R(x + 1, 10, w - 2, 3, "#1d4b93"));
    for (let a = x + 3; a + 5 < x + w - (frente ? 9 : 1); a += 7) o.push(R(a, 3, 5, 4, LUZ));
    if (frente) o.push(R(x + w - 8, 3, 6, 5, "#d5efff"), R(x + w - 2, 9, 2, 3, "#fff3c4"));
    else o.push(R(x + w, 10, 3, 2, K));
    for (const a of [4, 10, w - 13, w - 7]) o.push(R(x + a, 13, 4, 3, "#3a3350"));
  }
  return o;
}

function velero(vela: string, otra: string): Px[] {
  const o: Px[] = [R(12, 0, 1, 24, K)];
  for (let i = 0; i < 18; i += 2) {
    const w = Math.round(i * 0.55) + 1;
    o.push(R(12 - w, 2 + i, w, 2, vela), R(14, 4 + i, Math.round(i * 0.42) + 1, 2, otra));
  }
  return [...o, R(1, 23, 24, 2, "#ffffff"), R(3, 25, 20, 2, "#e0523f"), R(5, 27, 16, 2, "#8f2d28")];
}

/** La luz del faro: se abre a un costado y se hace más tenue de a pasos. */
const haz = (izquierda: boolean): Px[] => Array.from({ length: 16 }, (_, i) => R(izquierda ? 90 - i * 6 : i * 6, 18 - Math.round(i * 0.8), 6, 4 + Math.round(i * 1.6), `rgba(255,241,190,${(0.62 - i * 0.036).toFixed(2)})`));

/** Una tira de papel picado, colgada de punta a punta, con sus calados. */
function papelPicado(colores: readonly string[]): Px[] {
  return Array.from({ length: 12 }, (_, i) => {
    const x = i * 11, y = Math.round(9 * Math.sin((Math.PI * (i + 0.5)) / 12)), c = colores[i % colores.length] as string;
    return [R(x, y, 11, 1, K), ...mapa("ccccccccc/c.ccccc.c/cccc.cccc/ccc...ccc/cccc.cccc/c.ccccc.c/ccccccccc/ccccccccc/.ccc.ccc./..c...c", { c }, x + 1, y + 1)];
  }).flat();
}

/** Una piñata de olla, con sus flecos y sus conos. */
function pinata(a: string, b: string, c: string): Px[] {
  const o: Px[] = [R(14, 0, 1, 9, K)];
  for (let i = 0; i < 5; i++) {
    const t = i % 2 ? CREMA : c, w = 9 - i * 2;
    o.push(R(20 + i * 2, 13 + i, 2, w, t), R(7 - i * 2, 13 + i, 2, w, t), R(10 + i, 23 + i * 2, w, 2, t));
  }
  o.push(...disco(14, 17, 8, K));
  for (let y = -7; y <= 7; y++) {
    const w = Math.round(Math.sqrt(53 - y * y));
    o.push(R(14 - w, 17 + y, w * 2 + 1, 1, [a, a, CREMA, b, b][(y + 10) % 5] as string));
  }
  return o;
}

/** Las huellas de Sucre: dos rastros que suben la pared en diagonal. */
const HUELLAS = Array.from({ length: 16 }, (_, i) => {
  const n = i % 8, tres = i < 8;
  return { x: tres ? 158 + n * 6 + (n % 2) * 7 : 208 - n * 4 + (n % 2) * 8, y: (tres ? 98 : 101) - n * 10, tres, n };
});
const huella = (x: number, y: number, tres: boolean, c: string): Px[] => mapa(tres ? "...cc/cc.cc.cc/cc.cc.cc/cc.cc.cc/.cccccc/.cccccc/...cc/...cc" : ".cccccc/cccccccc/cccccccc/cccccccc/cccccccc/cccccccc/.cccccc", { c }, x, y);

/* ------------------------------------------------------------------ los lugares */

function conBalcones(x: number, ancho: number, alto: number, pared: string, sombra: string, madera: string, z: Azar): Px[] {
  const y = ALTO - alto, o = [R(x, y, ancho, alto, pared), R(x + ancho - 3, y, 3, alto, sombra), R(x - 1, y - 3, ancho + 2, 3, "#8a4a35"), R(x - 1, y - 4, ancho + 2, 1, "#c4714f"), R(x, y + 2, ancho, 1, CREMA)];
  for (let b = y + 8; b < ALTO - 24; b += 27)
    for (let a = x + 5; a + 9 < x + ancho; a += 14) {
      o.push(R(a - 1, b - 1, 9, 14, CREMA), R(a, b, 7, 13, z(0, 9) < 6 ? LUZ : "#3a2348"), R(a + 3, b, 1, 13, madera), R(a - 3, b + 10, 13, 1, madera), R(a - 3, b + 14, 13, 2, madera));
      for (let k = 0; k < 7; k++) o.push(R(a - 3 + k * 2, b + 11, 1, 3, madera));
      for (let k = 0; k < 7; k++) o.push(R(a - 4 + k * 2, b + 14 + z(0, 3), 2, 3, ["#ff5cb3", "#4fae6c", "#ff8fc6", "#3a8a57"][z(0, 3)] as string));
    }
  return o;
}

export const LUGAR: Readonly<Record<LugarId, Lugar>> = {
  santacruz: {
    nombre: "Santa Cruz",
    cielo: [[0, "#2a1a52"], [34, "#6b2f73"], [56, "#c4506a"], [72, "#ff8a55"], [86, "#ffc27a"], [100, "#ffd9a0"]],
    calle: ["#6b4034", "#452a25", "#ffb37a"],
    foco: 96,
    focoLejos: 262,
    lejos() {
      const z = azar(11), M = "#5b2d63";
      const o = [...nube(20, 18, 54, "#a8456f", "#7d3268"), ...nube(248, 30, 46, "#d8606c", "#a8456f"), ...nube(118, 8, 40, "#7d3268", "#5a2a68"), ...disco(200, 58, 24, "#ffe6ad", 2).filter((p) => ![62, 68, 74, 80].includes(p[1]))];
      o.push(...perfil(8, (x) => 44 + onda(x, 2) * 5 + z(0, 6), M));
      for (const [x, h] of [[34, 72], [58, 62], [132, 68], [262, 74], [284, 64]] as const) for (const [a, b, w, k] of [[0, 0, 2, h], [-7, 0, 6, 2], [3, 0, 6, 2], [-4, -3, 10, 3], [-9, 2, 4, 4], [7, 2, 4, 4]] as const) o.push(R(x + a, ALTO - h + b, w, k, M));
      return o;
    },
    medio() {
      const z = azar(5), o = perfil(6, (x) => 26 + onda(x, 3, 1) * 3 + z(0, 5), "#2c5145");
      // La galería: techo de teja, pilares y las puertas con luz
      const x = 150, w = 74;
      o.push(R(x, 76, w, 44, "#f3dcb8"), R(x, 76, w, 5, "#a8755a"));
      for (let a = x + 6; a + 9 < x + w; a += 18) o.push(R(a, 91, 10, 29, "#7a4634"), R(a + 1, 92, 8, 28, LUZ), R(a + 4, 92, 2, 28, "#7a4634"));
      for (let a = x; a < x + w; a += 18) o.push(R(a, 76, 2, 44, "#5b3329"), R(a - 1, 76, 4, 2, "#5b3329"));
      o.push(R(x - 4, 72, w + 8, 4, "#a84f38"), R(x - 2, 68, w + 4, 4, "#c9654a"), R(x + 1, 64, w - 2, 4, "#e07f5c"));
      o.push(...palma(34, 78), ...palma(134, 88), ...palma(292, 82), ...toborochi(92, 1.4, 5), ...toborochi(252, 1.2, 17));
      for (let a = 0; a < ANCHO; a += 5) if (z(0, 2)) o.push(R(a, 114 + z(0, 3), 2, 7, z(0, 1) ? "#3f7a55" : "#21402f"));
      return o;
    },
    vivos: () => [
      { capa: "aire", x: 0, y: 26, ancho: 24, alto: 14, cuadros: paraba(), clase: "aletea cruza", dura: 6.4, va: 1.1 },
      { capa: "aire", x: 0, y: 38, ancho: 24, alto: 14, cuadros: paraba(), clase: "aletea cruza", dura: 6.4, va: 0.5 },
    ],
  },
  lapaz: {
    nombre: "La Paz",
    cielo: [[0, "#0d0a26"], [40, "#241a58"], [70, "#4d3790"], [100, "#8a5aa8"]],
    calle: ["#3a3050", "#241d38", "#8d84a0"],
    foco: 150,
    focoLejos: 150,
    lejos: () => [
      ...estrellas(70, 21, 56),
      ...cerro(40, 70, 130, "#5b549a", "#46407e", 24), ...cerro(268, 74, 140, "#5b549a", "#46407e", 26), ...cerro(118, 82, 120, "#6a63aa", "#4d478a", 33), ...cerro(196, 78, 110, "#6a63aa", "#4d478a", 28), ...cerro(232, 62, 80, "#7b74b8", "#58519a", 15), ...cerro(74, 62, 84, "#7b74b8", "#58519a", 15),
      ...cerro(320, 58, 70, "#6a63aa", "#4d478a", 12), ...cerro(0, 58, 70, "#6a63aa", "#4d478a", 12),
    ],
    medio() {
      const z = azar(9), o: Px[] = [], paredes = [["#c06a4c", "#94492f"], ["#a5553d", "#7d3b29"], ["#d08562", "#a4603f"], ["#8e4836", "#6b3224"], ["#e0a07c", "#b4744f"]] as const;
      // La ladera llena de casas: cada fila más abajo tapa el pie de la de atrás
      for (let f = 0; f < 9; f++)
        for (let x = 0; x < ANCHO; ) {
          const w = Math.min(z(11, 19), ANCHO - x), base = Math.round(ALTO - 45 - onda(x, 1, 1.9) * 13 - onda(x, 2) * 5) + f * 9, [p, s] = paredes[z(0, 4)] as (typeof paredes)[number];
          if (base < ALTO + 9) o.push(...casa(x, Math.min(ALTO, base), w, z(13, 19), p, s, z, z(0, 3) ? "" : "#6b3a50"));
          x += w + (z(0, 2) ? 0 : 1);
        }
      return o;
    },
    vivos: () => [
      { capa: "aire", x: 0, y: 7, ancho: 18, alto: 15, cuadros: [cabina("#ff5c5c", "#c23a45")], clase: "cable vuelve", dura: 15, va: 4 },
      { capa: "aire", x: 0, y: 7, ancho: 18, alto: 15, cuadros: [cabina("#ff5c5c", "#c23a45")], clase: "cable vuelve", dura: 15, va: 11.5 },
      { capa: "aire", x: 0, y: 24, ancho: 18, alto: 15, cuadros: [cabina("#22cdbb", "#0f978a")], clase: "cable cruza", dura: 13, va: 5 },
      { capa: "aire", x: 0, y: 24, ancho: 18, alto: 15, cuadros: [cabina("#22cdbb", "#0f978a")], clase: "cable cruza", dura: 13, va: 11.5 },
    ],
  },
  uyuni: {
    nombre: "Uyuni",
    cielo: [[0, "#1c2f78"], [30, "#3a78c8"], [55, "#8fd0f0"], [66, "#ffe6cf"], [100, "#ffe6cf"]],
    calle: ["#9ccfe8", "#4f8fc8", "#ffffff"],
    foco: 60,
    focoLejos: 150,
    espejo: true,
    lejos() {
      const o: Px[] = [], nubes = [[16, 8, 62], [104, 20, 44], [168, 4, 74], [262, 22, 48]] as const, cerros = [[24, 12, 50], [60, 8, 40], [100, 15, 56], [148, 9, 46], [190, 12, 50], [236, 17, 60], [286, 10, 48]] as const;
      for (const [x, y, w] of nubes) o.push(...nube(x, y, w, "#ffffff", "#d6e9fa"));
      o.push(R(0, 63, ANCHO, 57, "#a9d8ee"), R(0, 63, ANCHO, 6, "#ffe0cf"), R(0, 69, ANCHO, 8, "#d3e6ef"));
      for (const [x, h, w] of cerros) o.push(...cerro(x, h, w, "#9a8cc8", "#7f72b0", 0, 63));
      // Todo otra vez, dado vuelta sobre el agua
      for (const [x, h, w] of cerros) for (let i = 0; i < h; i += 3) { const a = Math.max(3, Math.round((((h - i) / h) * w) / 6) * 3); o.push(R(x - a, 63 + i, a * 2, 3, "#b6b0d8")); }
      for (const [x, y, w] of nubes) o.push(R(x, 112 - y, w, 4, "#dcf1fb"), R(x + 3, 116 - y, Math.round(w * 0.78), 4, "#cdeaf8"));
      o.push(R(0, 62, ANCHO, 1, "#ffffff"));
      return o;
    },
    medio() {
      // Las costras de sal, más grandes cuanto más cerca
      const z = azar(29), o: Px[] = [];
      for (const [f, y] of [78, 83, 90, 99, 110].entries()) for (let x = z(0, 9); x < ANCHO - 30; x += 22 + f * 6 + z(0, 12)) {
        const w = 8 + f * 4 + z(0, 6);
        o.push(R(x, y, w, 1, "#f4fcff"), R(x + 3, y + 1, w - 4, 1, "#d4eefa"));
      }
      return o;
    },
    vivos: () => ([[36, 2.4], [30, 1.5], [43, 0.9]] as const).map(([y, va]) => ({ capa: "aire", x: 0, y, ancho: 26, alto: 13, cuadros: flamenco(), clase: "aletea cruza", dura: 9, va })),
  },
  sucre: {
    nombre: "Sucre",
    cielo: [[0, "#2f6fb0"], [40, "#7cc0dc"], [70, "#ffe2b0"], [100, "#ffd08f"]],
    calle: ["#8a5a45", "#5f3c33", "#ffd9a8"],
    foco: 176,
    focoLejos: 80,
    lejos: () => [
      ...nube(30, 14, 50, "#fff3df", "#f5cfa6"), ...nube(214, 6, 64, "#fff3df", "#f5cfa6"),
      ...perfil(4, (x) => 62 + onda(x, 2, 0.6) * 9 + onda(x, 3) * 4, "#b98ab0"), ...perfil(4, (x) => 48 + onda(x, 3, 2) * 7, "#9c6a92"),
    ],
    medio() {
      const z = azar(31), o = perfil(4, (x) => 30 + onda(x, 2, 3) * 5, "#7d8a4a");
      // La ciudad blanca, con sus techos de teja, subiendo la loma
      for (const [x, w, h] of [[8, 40, 58], [54, 30, 70], [90, 38, 60], [30, 34, 46], [76, 26, 42], [276, 40, 56], [254, 32, 44]] as const) {
        const y = ALTO - h;
        o.push(R(x, y, w, h, "#fffaf0"), R(x + w - 4, y, 4, h, "#d9cfe0"), R(x - 2, y - 3, w + 4, 3, "#b5533a"), R(x, y - 6, w, 3, "#d8704f"));
        for (let b = y + 5; b < ALTO - 10; b += 16) for (let a = x + 4; a + 8 < x + w - 2; a += 11) o.push(R(a, b, 6, 9, "#4a2f4a"), R(a + 3, b, 1, 9, "#fffaf0"), R(a - 1, b + 9, 8, 1, "#8a4a35"));
      }
      // La pared de las huellas: una losa enorme, inclinada
      for (let i = 0; i < 96; i += 3) {
        const x = 138 + Math.round(i / 9) * 3, w = 234 + Math.floor(i / 36) * 3 - x, y = ALTO - i - 3;
        o.push(R(x, y, w, 3, i % 21 < 3 ? "#dcb187" : "#f0cda0"), R(x, y, 3, 3, "#fff0d2"), R(x + w - 6, y, 6, 3, "#b98a68"));
      }
      for (const { x, y, tres } of HUELLAS) o.push(...huella(x, y, tres, "#8f5f4c"));
      for (let x = 0; x < ANCHO; x += 7) if (z(0, 2)) o.push(R(x, 112 + z(0, 4), 3, 9, z(0, 1) ? "#5d7a3c" : "#46602f"));
      return o;
    },
    vivos: () => HUELLAS.filter((h) => h.tres).map(({ x, y, tres, n }) => ({ capa: "medio", x: x - 3, y: y - 3, ancho: 14, alto: 14, cuadros: [[...disco(6, 6, 6, "rgba(255,255,255,.7)"), ...huella(3, 3, tres, "#c23a83")]], clase: "prende", dura: 4.8, va: 4.8 - n * 0.6 })),
  },
  cusco: {
    nombre: "Cusco",
    cielo: [[0, "#1d1440"], [36, "#57306e"], [62, "#b75a78"], [82, "#f39a68"], [100, "#ffc88a"]],
    calle: ["#5f5160", "#3c3344", "#b7a6b2"],
    foco: 120,
    focoLejos: 160,
    lejos: () => [
      ...estrellas(26, 41, 30), ...nube(60, 24, 52, "#c96a80", "#93476f"), ...nube(226, 14, 60, "#a5527a", "#6f3a70"),
      ...cerro(60, 96, 190, "#6a4684", "#503570"), ...cerro(232, 102, 210, "#6a4684", "#503570"), ...cerro(150, 87, 150, "#7f5592", "#5f3f7c"), ...cerro(292, 81, 110, "#7f5592", "#5f3f7c"), ...cerro(14, 78, 110, "#7f5592", "#5f3f7c"),
    ],
    medio() {
      const z = azar(7), o: Px[] = [];
      // Los andenes: terrazas de piedra con su pasto, y arriba de todo la vía
      for (let f = 0; f < 4; f++) for (let x = 0; x < ANCHO; x += 4) { const y = 63 + f * 8 + Math.round(onda(x, 2, f) * 1.5); o.push(R(x, y + 3, 4, ALTO - y - 3, x % 12 ? "#8f7a86" : "#786574"), R(x, y, 4, 3, f % 2 ? "#6fa05a" : "#83b468")); }
      o.push(R(0, 58, ANCHO, 2, "#3a2f45"), R(0, 60, ANCHO, 3, "#8a6a58"));
      for (let x = 0; x < ANCHO; x += 8) o.push(R(x, 60, 4, 1, "#d2a777"));
      // Las casas: balcones azules sobre muros de piedra
      for (const [x, w, h] of [[4, 46, 46], [56, 38, 40], [98, 50, 52], [154, 40, 42], [200, 48, 50], [254, 60, 44]] as const) {
        const y = ALTO - h;
        o.push(R(x, y, w, h, "#fbeed6"), R(x + w - 4, y, 4, h, "#d8bfae"), R(x - 3, y - 3, w + 6, 3, "#a5452f"), R(x - 1, y - 6, w + 2, 3, "#c9654a"), R(x, y + 24, w, h - 24, "#7d6a78"));
        for (let a = x + 6; a + 12 < x + w; a += 16) o.push(R(a - 1, y + 4, 12, 12, "#1f4f94"), R(a, y + 5, 10, 8, z(0, 3) ? LUZ : K), R(a + 4, y + 5, 2, 8, "#2f74d0"), R(a - 2, y + 13, 14, 4, "#2f74d0"), R(a - 2, y + 13, 14, 1, "#7db4ff"));
        for (let b = y + 25, f = 0; b + 5 <= ALTO; b += 6, f++) for (let a = x + (f % 2) * 5; a < x + w; a += 9) o.push(R(a, b, 1, 5, "#5d4d5a"));
      }
      return o;
    },
    vivos: () => [{ capa: "aire", x: 0, y: 43, ancho: 118, alto: 16, cuadros: [tren()], clase: "cruza", dura: 9, va: 2 }],
  },
  cartagena: {
    nombre: "Cartagena",
    cielo: [[0, "#123057"], [30, "#1f7f9a"], [46, "#7ad0c0"], [54, "#ffd9a0"], [100, "#ffb27a"]],
    calle: ["#5a5366", "#38344a", "#7fd3c8"],
    foco: 180,
    focoLejos: 170,
    lejos() {
      const z = azar(23), o = [...nube(40, 10, 56, "#c9efe2", "#8fd3cc"), ...nube(236, 18, 60, "#ffe7c4", "#f7bf98"), ...disco(170, 52, 17, "#fff0c4", 2)];
      o.push(R(0, 58, ANCHO, 62, "#1f8fa0"), R(0, 58, ANCHO, 2, "#ffe7b8"), R(0, 74, ANCHO, 46, "#17798e"));
      for (let y = 61; y < 82; y += 3) o.push(R(155 + z(-5, 4), y, 26 - z(0, 12), 1, "#ffe7b8"));
      for (let i = 0; i < 44; i++) o.push(R(z(0, 300), z(61, 96), z(5, 14), 1, "#6fd6d0"));
      return o;
    },
    medio() {
      const z = azar(13);
      // La muralla, baja, y dos grupos de casas: por el medio se ve el mar
      const o = [R(0, 88, ANCHO, 32, "#c99f74"), R(0, 88, ANCHO, 2, "#f0cda0")];
      for (let x = 0; x < ANCHO; x += 14) o.push(R(x, 83, 8, 5, "#dab084"), R(x, 83, 8, 1, "#f0cda0"), R(x + 4, 98, 9, 1, "#a87f5a"), R(x + 10, 106, 9, 1, "#a87f5a"));
      o.push(...palma(154, 92), ...palma(228, 84));
      for (const [x, w, h, c, s, m] of [[2, 36, 72, "#ffc75f", "#dd9a3f", "#8a4a35"], [38, 30, 86, "#ff7f6b", "#d1574c", CREMA], [68, 40, 68, "#4fc4b8", "#2f978e", CREMA], [108, 32, 80, "#ff8fc6", "#d861a0", "#8a4a35"], [246, 38, 78, "#8fa8ff", "#6580dd", CREMA], [284, 34, 66, "#ffd98a", "#dba95c", "#245a8a"]] as const) o.push(...conBalcones(x, w, h, c, s, m, z));
      return o;
    },
    vivos: () => [
      { capa: "lejos", x: 120, y: 36, ancho: 26, alto: 30, cuadros: [velero(CREMA, "#ffc3e2")], clase: "flota", dura: 3.4 },
      { capa: "lejos", x: 206, y: 40, ancho: 26, alto: 30, cuadros: [velero("#ff8fc6", CREMA)], clase: "flota", dura: 4, va: 1.5 },
      { capa: "aire", x: 0, y: 26, ancho: 10, alto: 5, cuadros: gaviota(), clase: "aletea cruza", dura: 8, va: 2.4 },
      { capa: "aire", x: 0, y: 33, ancho: 10, alto: 5, cuadros: gaviota(), clase: "aletea cruza", dura: 8, va: 1.7 },
    ],
  },
  montevideo: {
    nombre: "Montevideo",
    cielo: [[0, "#101a44"], [34, "#2c3a86"], [52, "#7a5aa8"], [62, "#e08a9a"], [100, "#ffc0a0"]],
    calle: ["#4a4766", "#2e2c48", "#c3bce6"],
    foco: 172,
    focoLejos: 45,
    lejos() {
      const z = azar(37), o = [...estrellas(46, 51, 34), ...disco(84, 24, 11, CREMA), ...disco(88, 21, 8, "#d9d6f2"), ...nube(210, 26, 58, "#8f6ab4", "#5d4c98")];
      o.push(R(0, 66, ANCHO, 54, "#3a4f96"), R(0, 66, ANCHO, 2, "#ffc9c0"), R(0, 82, ANCHO, 38, "#2d3d7c"));
      for (let i = 0; i < 46; i++) o.push(R(z(0, 300), z(69, 98), z(5, 15), 1, z(0, 2) ? "#8fa3e6" : "#e8b6d0"));
      for (let y = 70; y < 92; y += 3) o.push(R(74 + z(-5, 4), y, 22 - z(0, 10), 1, CREMA));
      return o;
    },
    medio() {
      const z = azar(3), o: Px[] = [], rojo = "#ff5c5c", oscuro = "#c23a45";
      // La punta de piedra y el faro
      for (const [x, w, h] of [[122, 100, 24], [132, 80, 30], [144, 56, 36]] as const) o.push(R(x, ALTO - h, w, h, "#4c4470"), R(x, ALTO - h, w, 2, "#8a7cb4"), R(x + 6, ALTO - h + 8, 12, 2, "#372f58"));
      for (let y = 30; y < 86; y += 2) { const m = 6 + Math.floor((y - 30) / 14); o.push(R(172 - m, y, m, 2, CREMA), R(172, y, m, 2, "#c8bfe0")); }
      o.push(R(166, 42, 6, 5, rojo), R(172, 42, 6, 5, oscuro), R(164, 60, 8, 6, rojo), R(172, 60, 8, 6, oscuro));
      o.push(R(162, 28, 20, 2, K), R(163, 25, 1, 3, K), R(180, 25, 1, 3, K), R(166, 17, 12, 11, K), R(167, 18, 10, 9, "#fff1be"), R(171, 18, 2, 9, "#ffffff"), R(164, 15, 16, 2, oscuro), R(166, 12, 12, 3, rojo), R(169, 9, 6, 3, rojo), R(171, 5, 2, 4, K), R(170, 74, 5, 10, K), R(171, 52, 2, 4, K));
      // La costanera, con sus edificios bajos
      for (const [x, w, h, c, s] of [[0, 28, 66, "#d98a9a", "#a85f78"], [28, 22, 54, "#8fa3e6", "#6476bd"], [50, 32, 72, "#f0c9a8", "#c4957c"], [82, 26, 58, "#b48fd8", "#8766b0"], [236, 26, 62, "#7fc9c4", "#549a9a"], [262, 32, 76, "#e8a08a", "#b87266"], [294, 26, 56, "#c9b6ec", "#9583c4"]] as const) o.push(...casa(x, ALTO, w, h, c, s, z, "#3a3060"), R(x + 2, ALTO - h + 1, w - 4, 1, CREMA));
      o.push(R(0, 108, ANCHO, 12, "#6a5f8f"), R(0, 107, ANCHO, 2, "#b0a4d8"));
      for (const x of [114, 226]) o.push(R(x, 56, 2, 64, K), R(x - 4, 53, 10, 3, K), R(x - 3, 56, 3, 3, LUZ), R(x + 2, 56, 3, 3, LUZ));
      return o;
    },
    vivos: () => [
      { capa: "medio", x: 178, y: 2, ancho: 96, alto: 40, cuadros: [haz(false)], clase: "haz derecha", dura: 4.4 },
      { capa: "medio", x: 70, y: 2, ancho: 96, alto: 40, cuadros: [haz(true)], clase: "haz", dura: 4.4, va: 2.2 },
      { capa: "aire", x: 0, y: 44, ancho: 10, alto: 5, cuadros: gaviota(), clase: "aletea cruza", dura: 9, va: 3 },
    ],
  },
  acolman: {
    nombre: "Acolman",
    cielo: [[0, "#3a1a6a"], [32, "#a03a8a"], [58, "#ff6f7d"], [80, "#ffb070"], [100, "#ffe0a0"]],
    calle: ["#7a4a5a", "#4f2f45", "#ffd0a8"],
    foco: 86,
    focoLejos: 200,
    lejos: () => [
      ...nube(110, 34, 60, "#ff97a0", "#d95f8c"), ...nube(266, 26, 44, "#e06a98", "#b34a90"),
      ...perfil(4, (x) => 54 + onda(x, 1, 1) * 8 + onda(x, 3) * 3, "#8f4a86"), ...perfil(4, (x) => 42 + onda(x, 2, 2.4) * 6, "#74396f"),
    ],
    medio() {
      const z = azar(19), o: Px[] = [];
      for (const [x, w, h, c, s, p] of [[0, 46, 58, "#ff5cb3", "#c93a86", "#2f43c4"], [46, 34, 70, "#2f6fd8", "#1f4fa4", "#ffc75f"], [80, 50, 54, "#ff9a3d", "#d1702a", "#c23a83"], [130, 36, 66, "#22c4b4", "#128d84", "#ff5cb3"], [166, 48, 56, "#ffd0a0", "#d99a70", "#2f6fd8"], [214, 34, 72, "#c93a86", "#972763", "#ffc75f"], [248, 42, 58, "#7a5cf0", "#583fc0", "#ff9a3d"], [290, 30, 66, "#ff7a6b", "#cc5248", "#22c4b4"]] as const) {
        const y = ALTO - h;
        o.push(R(x, y, w, h, c), R(x + w - 3, y, 3, h, s), R(x, y, w, 2, CREMA));
        // La cornisa escalonada y las ventanas en arco
        for (let a = x + 2; a + 6 < x + w; a += 9) o.push(R(a, y - 3, 5, 3, c));
        for (let a = x + 6; a + 11 < x + w; a += 15) {
          const luz = z(0, 3) ? LUZ : K;
          o.push(R(a - 1, y + 9, 12, 15, CREMA), R(a, y + 11, 10, 13, luz), R(a + 1, y + 10, 8, 1, luz), R(a + 4, y + 10, 2, 14, p), R(a - 2, y + 24, 14, 3, p));
        }
      }
      // Los postes de las tiras
      for (const x of [16, 148, 280]) o.push(R(x, 14, 2, 106, "#5b2f45"), R(x - 1, 12, 4, 3, "#ffc75f"));
      return o;
    },
    vivos: () => [
      { capa: "medio", x: 17, y: 16, ancho: 132, alto: 22, cuadros: [papelPicado(["#ff5cb3", "#22cdbb", CREMA, "#7a5cf0", "#ff9a3d"])], clase: "flamea", dura: 2.6 },
      { capa: "medio", x: 149, y: 16, ancho: 132, alto: 22, cuadros: [papelPicado(["#22cdbb", CREMA, "#ff9a3d", "#ff5cb3", "#7a5cf0"])], clase: "flamea", dura: 3, va: 1.2 },
      { capa: "medio", x: 44, y: 24, ancho: 30, alto: 34, cuadros: [pinata("#ff5cb3", "#22cdbb", "#7a5cf0")], clase: "mece", dura: 2.8 },
      { capa: "medio", x: 100, y: 25, ancho: 30, alto: 34, cuadros: [pinata("#7a5cf0", "#ff9a3d", "#ff5cb3")], clase: "mece", dura: 3.2, va: 1.1 },
      { capa: "medio", x: 200, y: 25, ancho: 30, alto: 34, cuadros: [pinata("#ff9a3d", "#ff5cb3", "#22cdbb")], clase: "mece", dura: 3, va: 0.6 },
    ],
  },
};

/* ------------------------------------------------------------------ el marcado */

const en = (n: number): string => `calc(var(--e)*${n})`;

function vivoHtml(v: Vivo, x: number): string {
  const cuadros = v.cuadros.map((c, i) => (i ? `<g transform="translate(${v.ancho * i} 0)">${trazos(c)}</g>` : trazos(c))).join("");
  return (
    `<i class="mi-vivo ${v.clase.replace(/\w+/g, "mi-$&")}" style="left:${en(x)};bottom:${en(ALTO - v.y - v.alto)};width:${en(v.ancho)};height:${en(v.alto)};--dura:${v.dura}s;--va:-${v.va ?? 0}s">` +
    `${svg(v.ancho * v.cuadros.length, v.alto, cuadros)}</i>`
  );
}

/** Un plano: la baldosa dos veces, así corre sin que se note dónde empieza de nuevo. */
function plano(cual: "lejos" | "medio", px: readonly Px[], vivos: readonly Vivo[]): string {
  const t = trazos(px), suyos = vivos.filter((v) => v.capa === cual);
  return `<div class="mi-plano mi-${cual}">${svg(ANCHO * 2, ALTO, `${t}<g transform="translate(${ANCHO} 0)">${t}</g>`)}${suyos.map((v) => vivoHtml(v, v.x) + vivoHtml(v, v.x + ANCHO)).join("")}</div>`;
}

const armados = new Map<LugarId, string>();

/** El paisaje de un lugar, con su calle. Se arma una vez. */
export function paisaje(id: LugarId): string {
  const hecho = armados.get(id);
  if (hecho !== undefined) return hecho;
  const l = LUGAR[id], vivos = l.vivos(), hilos = new Set(vivos.filter((v) => v.clase.includes("cable")).map((v) => v.y));
  const html =
    `<div class="mi-cielo" style="background:linear-gradient(${l.cielo.map(([p, c]) => `${c} ${p}%`).join(",")})"></div>` +
    `<div class="mi-paisaje">${plano("lejos", l.lejos(), vivos)}${[...hilos].map((y) => `<i class="mi-hilo" style="bottom:${en(ALTO - y)}"></i>`).join("")}` +
    `${plano("medio", l.medio(), vivos)}${vivos.filter((v) => v.capa === "aire").map((v) => vivoHtml(v, 0)).join("")}</div>` +
    `<div class="mi-calle" style="background:linear-gradient(${l.calle[0]},${l.calle[1]});--raya:${l.calle[2]}"></div>`;
  armados.set(id, html);
  return html;
}

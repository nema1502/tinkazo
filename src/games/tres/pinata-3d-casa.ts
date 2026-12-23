import { hash } from "./ids";
import { HORAS, Molde, entreHash, luzEn, mezclar, por, rgb, type Foco, type OpcionesCara, type P3, type RGB } from "./pinata-3d-molde";
import type { Tema } from "./pinata-3d-piezas";

/**
 * El patio de una casa vieja de Sucre el día de un cumpleaños: la galería de arcos blancos con su techo de teja, el muro con la
 * buganvilla y el portón, el piso de ladrillo, la mesa larga con su aguayo y la torta, los globos y los focos de colores.
 *
 * Acá solo se arman las piezas, en unidades del patio (un píxel de un diseño de 720 de alto) y con la luz de su hora ya puesta: el
 * centro en x = 0, el piso en y = 0, la piñata en z = 0 y todo lo demás hacia atrás. Quien lo dibuja es `pinata-3d-patio.ts`.
 */

/** Hasta dónde llega el piso y dónde está cada pared. */
export const PISO = { x: 1750, atras: -806, adelante: 1300, frente: 5000 } as const;
const GALERIA = { z: -800, grueso: 30, fondo: -968, piso: 50, x1: 74, paso: 214, medio: 88, arranque: 178, alto: 292, cumbre: 384, xCumbre: -1010 } as const;
const G = GALERIA;
/** Cuántos arcos tiene: los que hacen falta para que la casa siga más allá del borde de la pantalla. */
const ARCOS = 8;
const MURO = { z: -800, alto: 176 } as const;
/** La mesa: su tapa, su frente y hasta dónde llega a cada lado. */
export const MESA = { alto: 88, z0: -414, z1: -328, x: 600 } as const;
export const centroDelArco = (i: number): number => GALERIA.x1 - 19 - GALERIA.paso / 2 - i * GALERIA.paso;

const ROSA = 0xff4fa3, NARANJA = 0xff8a2b, TURQUESA = 0x1fd0bd, AMARILLO = 0xffcf3d, MORADO = 0x9a6bff;
/** Los colores de los focos, en el orden en que van colgados. */
export const COLORES_FOCOS = [AMARILLO, ROSA, TURQUESA, NARANJA, MORADO] as const;

/** Los focos que alumbran: menos que los que se ven, y más abajo, para que cada uno deje su mancha de color. */
export const FOCOS: readonly Foco[] = [
  { x: -820, y: 235, z: -520, color: ROSA, fuerza: 1.5, radio: 190 },
  { x: -540, y: 240, z: -240, color: TURQUESA, fuerza: 1.35, radio: 170 },
  { x: -330, y: 240, z: -610, color: AMARILLO, fuerza: 1.7, radio: 190 },
  { x: -170, y: 260, z: 60, color: NARANJA, fuerza: 1.5, radio: 190 },
  { x: 40, y: 250, z: -560, color: 0xffa35c, fuerza: 1.6, radio: 200 },
  { x: 190, y: 250, z: 80, color: ROSA, fuerza: 1.35, radio: 170 },
  { x: 360, y: 235, z: -580, color: MORADO, fuerza: 1.7, radio: 190 },
  { x: 560, y: 240, z: -210, color: AMARILLO, fuerza: 1.5, radio: 180 },
  { x: 800, y: 235, z: -560, color: TURQUESA, fuerza: 1.5, radio: 190 },
  // La lámpara de adentro de la galería y las velas de la torta.
  { x: centroDelArco(0), y: 235, z: -900, color: 0xffb765, fuerza: 1.5, radio: 90 },
  { x: centroDelArco(1), y: 235, z: -900, color: 0xffb765, fuerza: 1.5, radio: 90 },
  { x: centroDelArco(2), y: 235, z: -900, color: 0xffb765, fuerza: 1.5, radio: 90 },
  { x: centroDelArco(3), y: 235, z: -900, color: 0xffb765, fuerza: 1.5, radio: 90 },
];

const CAL = 0xf8f1e4, TEJA = 0xb9572f, PIEDRA = 0xa89684, MADERA = 0x6e432a, VERDE = 0x1c7f78;

/** La luz de este patio, para lo que se arma aparte. */
export const luzDelPatio = (tema: Tema): ((p: P3, n: P3, sombra?: number) => RGB) => (p, n, sombra) => luzEn(HORAS[tema], FOCOS, p, n, sombra);

export const moldeConLuz = (tema: Tema): Molde => {
  const luz = luzDelPatio(tema);
  return new Molde((p, n, s) => luz(p, n, s));
};

/* ================================================================== el piso */

/** El piso, en cuadros: cada punto con la luz que le llega, para que se vean las manchas de color de los focos. */
export function moldeDelPiso(tema: Tema): { molde: Molde; uv: number[] } {
  const luz = luzDelPatio(tema), m = new Molde(), uv: number[] = [];
  const barro = rgb(tema === "oscuro" ? 0xbf9c88 : 0xe3ab80), NX = 58, NZ = 40, PASO = 248;
  const punto = (i: number, j: number): { p: P3; c: RGB } => {
    // Adelante de todo va una sola hilera larga: en la fiesta la cámara se aleja y se veía dónde terminaba el patio.
    const x = -PISO.x + (i / NX) * 2 * PISO.x, z = j > NZ ? PISO.frente : PISO.atras + (j / NZ) ** 1.25 * (PISO.adelante - PISO.atras);
    // Más oscuro contra la pared, debajo de la mesa y, de noche, hacia quien mira.
    const pared = 1 - 0.45 * Math.exp(-(z - PISO.atras) / 46);
    const enMesa = Math.max(0, Math.abs(x) - MESA.x) / 40, dz = Math.max(0, z - MESA.z1, MESA.z0 - z) / 34;
    const mesa = 1 - 0.55 * Math.exp(-(enMesa * enMesa) - dz * dz);
    const lejos = Math.max(0, Math.min(1, (z - 60) / 520)), frente = tema === "oscuro" ? 1 - 0.55 * lejos : 1 + 0.04 * lejos;
    const l = luz([x, 0, z], [0, 1, 0], z > -40 ? 0 : 0.25);
    // De noche, debajo de cada foco, su charco de luz.
    if (tema === "oscuro") for (const f of FOCOS.slice(0, 9)) {
      const k = 0.85 * Math.exp(-((x - f.x) ** 2 + ((z - f.z - 60) * 1.25) ** 2) / 15000), color = rgb(f.color);
      for (let e = 0; e < 3; e++) l[e] = l[e]! + color[e]! * k;
    }
    return { p: [x, 0, z], c: l.map((v, k) => v * barro[k]! * pared * mesa * frente) as RGB };
  };
  for (let j = 0; j <= NZ; j++) for (let i = 0; i < NX; i++) {
    const q = [punto(i, j + 1), punto(i + 1, j + 1), punto(i + 1, j), punto(i, j)];
    m.cara(q.map((v) => v.p), barro, { colores: q.map((v) => v.c), propia: true, normal: [0, 1, 0] });
    for (const k of [0, 1, 2, 0, 2, 3]) uv.push(q[k]!.p[0] / PASO, -q[k]!.p[2] / PASO);
  }
  return { molde: m, uv };
}

/** Los ladrillos del piso, gastados: se multiplica por la luz de cada punto. 512 de lado, cuatro por cuatro. */
export function pintarLadrillos(cx: CanvasRenderingContext2D): void {
  const L = 128;
  cx.fillStyle = "#a89184";
  cx.fillRect(0, 0, 512, 512);
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
    const n = j * 4 + i, v = 222 + 33 * hash(n, 301), r = v, g = v * (0.93 + 0.07 * hash(n, 302)), b = v * (0.88 + 0.1 * hash(n, 303));
    const x = i * L + 3, y = j * L + 3, l = L - 6;
    cx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`;
    cx.beginPath();
    cx.roundRect(x, y, l, l, 7);
    cx.fill();
    cx.save();
    cx.clip();
    // Las manchas del uso y la viruela del barro.
    for (let k = 0; k < 7; k++) {
      const mx = x + l * hash(n * 9 + k, 304), my = y + l * hash(n * 9 + k, 305), mr = 14 + 34 * hash(n * 9 + k, 306);
      const gr = cx.createRadialGradient(mx, my, 0, mx, my, mr), claro = hash(n * 9 + k, 307) > 0.5;
      gr.addColorStop(0, claro ? "rgba(255,248,236,0.2)" : "rgba(92,52,40,0.17)");
      gr.addColorStop(1, "rgba(0,0,0,0)");
      cx.fillStyle = gr;
      cx.fillRect(mx - mr, my - mr, mr * 2, mr * 2);
    }
    cx.fillStyle = "rgba(80,44,34,0.2)";
    for (let k = 0; k < 26; k++) cx.fillRect(x + l * hash(n * 37 + k, 308), y + l * hash(n * 37 + k, 309), 1 + 2 * hash(k, 310), 1 + 2 * hash(k, 311));
    // El canto: luz arriba y sombra abajo.
    cx.fillStyle = "rgba(255,250,240,0.3)";
    cx.fillRect(x, y, l, 3);
    cx.fillStyle = "rgba(70,40,34,0.28)";
    cx.fillRect(x, y + l - 4, l, 4);
    cx.restore();
  }
}

/* ================================================================== la casa */

/** Un arco de la galería: el muro de arriba, su grueso y los dos pilares a medias. */
function arco(m: Molde, xc: number, cal: RGB): void {
  const { z, grueso, piso, medio, arranque, alto, paso } = GALERIA, N = 12, zb = z - grueso;
  const en = (i: number): readonly [number, number] => [xc - Math.cos((i / N) * Math.PI) * medio, arranque + Math.sin((i / N) * Math.PI) * medio * 0.92];
  for (let i = 0; i < N; i++) {
    const [ax, ay] = en(i), [bx, by] = en(i + 1);
    m.cara([[ax, ay, z], [bx, by, z], [bx, alto, z], [ax, alto, z]], cal);
    // El grueso del arco, por abajo.
    m.cara([[ax, ay, zb], [bx, by, zb], [bx, by, z], [ax, ay, z]], por(cal, 0.86));
  }
  // El filete del arco, apenas salido.
  for (let i = 0; i < N; i++) {
    const [ax, ay] = en(i), [bx, by] = en(i + 1), f = 1.1, s = (v: number, c: number): number => c + (v - c) * f;
    m.cara([[ax, ay, z + 4], [bx, by, z + 4], [s(bx, xc), s(by, arranque), z + 4], [s(ax, xc), s(ay, arranque), z + 4]], por(cal, 1.03));
  }
  // El pilar de la derecha de este arco, con su base de piedra y su capitel.
  const x0 = xc + medio, x1 = xc + paso - medio;
  m.caja(x0, piso, zb, x1, alto, z, cal, { sin: "zyY" });
  m.caja(x0 - 5, arranque - 12, zb, x1 + 5, arranque, z + 6, por(cal, 1.03), { sin: "z" });
  m.caja(x0 - 5, piso, zb, x1 + 5, piso + 30, z + 6, rgb(PIEDRA), { sin: "zy" });
}

/** Un techo de tejas: caños de barro en filas, de la cumbre al alero. */
function tejado(m: Molde, xa: number, xb: number, y0: number, z0: number, y1: number, z1: number, semilla: number): void {
  const PASO = 25, n = Math.round((xb - xa) / PASO), FILAS = 6;
  const barro = rgb(TEJA), ny = -(z1 - z0), nz = y1 - y0, l = Math.hypot(ny, nz);
  for (let i = 0; i < n; i++) {
    const x = xa + (i + 0.5) * PASO;
    for (let f = 0; f < FILAS; f++) {
      const a = f / FILAS, b = (f + 1) / FILAS, ya = y0 + (y1 - y0) * a + 3, za = z0 + (z1 - z0) * a, yb = y0 + (y1 - y0) * b, zb = z0 + (z1 - z0) * b;
      const c = por(barro, 0.74 + 0.5 * hash(i * 13 + f, semilla));
      const lomo = [[-0.5, 0], [-0.3, 7], [0, 10], [0.3, 7], [0.5, 0]] as const;
      for (let k = 0; k < 4; k++) {
        const [ux, uy] = lomo[k]!, [vx, vy] = lomo[k + 1]!, nx = (uy - vy) / 12;
        const N: P3 = [nx * 0.8, (ny / l) * 0.8, (nz / l) * 0.8];
        m.cara([[x + ux * PASO, ya + uy, za], [x + vx * PASO, ya + vy, za], [x + vx * PASO, yb + vy, zb], [x + ux * PASO, yb + uy, zb]], c, { normal: N, colores: [c, c, por(c, 0.8), por(c, 0.8)] });
      }
      // La boca de cada teja del alero, y el borde de la que pisa a la de abajo.
      m.cara([[x - 0.5 * PASO, ya, za], [x + 0.5 * PASO, ya, za], [x + 0.3 * PASO, ya + 7, za], [x, ya + 10, za], [x - 0.3 * PASO, ya + 7, za]], por(barro, f ? 0.7 : 0.42));
    }
  }
}

/** Un ramo de hojas y flores: cada una, un par de triángulos que miran un poco para cada lado. */
function ramo(m: Molde, c: P3, r: P3, n: number, flores: readonly number[], verdes: number, semilla: number): void {
  for (let i = 0; i < n; i++) {
    const a = 6.2832 * hash(i, semilla), e = Math.acos(1 - 2 * hash(i, semilla + 1)), q = 0.55 + 0.45 * Math.sqrt(hash(i, semilla + 2));
    const dir: P3 = [Math.sin(e) * Math.cos(a), Math.cos(e), Math.abs(Math.sin(e) * Math.sin(a))];
    const p: P3 = [c[0] + dir[0] * r[0] * q, c[1] + dir[1] * r[1] * q, c[2] + dir[2] * r[2] * q];
    const hoja = hash(i, semilla + 3) < verdes, t = (hoja ? 8 : 9.5) * (0.75 + 0.6 * hash(i, semilla + 4));
    const base = hoja ? rgb(hash(i, semilla + 5) > 0.5 ? 0x4f8f3e : 0x356f36) : rgb(flores[Math.floor(hash(i, semilla + 5) * flores.length)]!);
    // Lo de adentro y lo de abajo, en sombra.
    const color = por(base, (0.5 + 0.55 * q) * (0.8 + 0.25 * dir[1]) * (0.88 + 0.24 * hash(i, semilla + 6)));
    const g = 6.2832 * hash(i, semilla + 7), ux = Math.cos(g), uy = Math.sin(g), N: P3 = [dir[0] * 0.6, dir[1] * 0.6 + 0.3, 0.7];
    const v = (k: number, s: number): P3 => [p[0] + (ux * k - uy * s) * t, p[1] + (uy * k + ux * s) * t, p[2] + s * t * 0.35];
    const claro = por(color, 1.25);
    m.cara([v(-1, 0), v(0, -0.72), v(1, 0), v(0, 0.72)], color, { normal: N, colores: [color, color, claro, color] });
    if (!hoja) m.cara([v(0, -0.9), v(0.5, 0), v(0, 0.9), v(-0.5, 0)].map((w): P3 => [w[0], w[1], w[2] + 2]), por(color, 1.1), { normal: N });
  }
}

/** Una maceta con sus geranios. */
function maceta(m: Molde, x: number, y: number, z: number, t: number, flores: readonly number[], semilla: number): void {
  m.torno(x, z, [[t * 0.62, y], [t * 0.86, y + t * 1.1], [t, y + t * 1.12], [t, y + t * 1.4], [t * 0.8, y + t * 1.4]], 9, por(rgb(0xb65a35), 0.85 + 0.3 * hash(semilla, 1)));
  const antes = m.mece;
  m.mece = [1.2, semilla];
  ramo(m, [x, y + t * 2.05, z], [t * 1.35, t * 1.05, t * 1.1], 46, flores, 0.55, semilla);
  m.mece = antes;
}

/** Los colores del aguayo, en tiras. */
const AGUAYO = [0x1c1420, 0xe6318f, 0x1c1420, 0xff8a1f, 0xffd23e, 0x12a08e, 0x1c1420, 0x6b3fd1, 0xe6318f, 0xffd23e, 0x1c1420] as const;

/** Todo lo que no se mueve de su lugar en el patio, junto en una malla. */
export function moldeDeLaCasa(tema: Tema): Molde {
  const noche = tema === "oscuro", m = moldeConLuz(tema), cal = rgb(CAL), piedra = rgb(PIEDRA), madera = rgb(MADERA);
  const xa = -1290 - 214 * 2;

  /* ------------------------------------------------------------- la galería */
  for (let i = 0; i < ARCOS; i++) arco(m, centroDelArco(i), cal);
  // La banda de arriba, la del borde del piso y las dos gradas.
  m.caja(xa, G.alto - 16, G.z, G.x1, G.alto, G.z + 9, por(cal, 1.03), { sin: "zyx" });
  m.caja(xa, 0, G.z - 20, G.x1 + 8, G.piso, G.z + 8, piedra, { sin: "zyx" });
  m.caja(xa, 0, G.z, G.x1 + 8, 26, G.z + 34, por(piedra, 1.06), { sin: "zyx" });
  // El costado de la galería, que da al muro.
  m.caja(G.x1 - 1, G.piso, G.fondo, G.x1, G.alto, G.z - G.grueso, cal, { sin: "xzyY" });
  // Adentro: la pared del fondo, el techo de vigas, las puertas y las ventanas.
  const adentro = noche ? 1 : 0.62;
  for (let i = 0; i < 24; i++) {
    const x0 = xa + ((G.x1 - xa) * i) / 24, x1 = xa + ((G.x1 - xa) * (i + 1)) / 24;
    for (let j = 0; j < 3; j++) {
      const y0 = G.piso + ((G.alto - G.piso) * j) / 3, y1 = G.piso + ((G.alto - G.piso) * (j + 1)) / 3;
      m.cara([[x0, y0, G.fondo], [x1, y0, G.fondo], [x1, y1, G.fondo], [x0, y1, G.fondo]], por(mezclar(cal, rgb(0xf2c48a), 0.35), adentro), { sombra: 1 });
    }
  }
  m.cara([[G.x1, G.alto, G.z - G.grueso], [G.x1, G.alto, G.fondo], [xa, G.alto, G.fondo], [xa, G.alto, G.z - G.grueso]], por(madera, 0.7), { sombra: 1 });
  for (let i = 0; i < ARCOS; i++) {
    const x = centroDelArco(i), z = G.fondo + 3;
    if (i % 2) {
      // Una ventana con su postigo y su reja, prendida de noche.
      m.caja(x - 40, 118, z, x + 40, 222, z + 5, madera, { sin: "zxXyY" });
      m.caja(x - 33, 125, z + 5, x + 33, 215, z + 6, noche ? rgb(0xffc873) : rgb(0x9fc3c9), { sin: "zxXyY", propia: noche });
      for (let k = -2; k <= 2; k++) m.caja(x + k * 13 - 1.2, 120, z + 7, x + k * 13 + 1.2, 220, z + 9, rgb(0x2a1d1a), { sin: "zyY" });
      m.caja(x - 34, 168, z + 7, x + 34, 172, z + 9, rgb(0x2a1d1a), { sin: "zxX" });
    } else {
      // Una puerta de dos hojas, verde azulada.
      m.caja(x - 46, G.piso, z, x + 46, 230, z + 5, por(cal, 1.04), { sin: "zxXy" });
      for (const s of [-1, 1]) {
        const a = Math.min(s * 38, s * 1.5), b = Math.max(s * 38, s * 1.5);
        m.caja(x + a, G.piso, z + 5, x + b, 222, z + 8, rgb(VERDE), { sin: "zyxX" });
        for (const [p0, p1] of [[66, 118], [130, 208]] as const) m.caja(x + a + 6, p0, z + 8, x + b - 6, p1, z + 10, por(rgb(VERDE), 1.35), { sin: "z" });
      }
    }
    // El farol que cuelga adentro de cada arco.
    const fy = 236, fz = -884, vidrio = rgb(noche ? 0xffd890 : 0xfff4d8);
    m.caja(x - 0.8, fy + 18, fz - 0.8, x + 0.8, G.alto, fz + 0.8, rgb(0x241a1c), { sin: "zyY" });
    m.torno(x, fz, [[6, fy - 12], [9, fy + 10]], 6, vidrio, { propia: true });
    m.torno(x, fz, [[11, fy + 10], [2, fy + 20]], 6, rgb(0x241a1c));
    m.torno(x, fz, [[2, fy - 16], [7, fy - 12]], 6, rgb(0x241a1c));
  }
  // El pretil entre los pilares, con su tapa de ladrillo: los invitados se asoman por encima.
  for (let i = 0; i < ARCOS; i++) {
    const x = centroDelArco(i);
    m.caja(x - G.medio, G.piso, G.z - 22, x + G.medio, 116, G.z - 10, por(cal, 0.97), { sin: "zxXy" });
    m.caja(x - G.medio, 116, G.z - 28, x + G.medio, 124, G.z - 4, rgb(TEJA), { sin: "zxX" });
  }
  // El techo, con las cañas del alero por debajo.
  tejado(m, xa, G.x1 + 26, G.alto + 6, G.z + 36, G.cumbre, G.xCumbre, 41);
  m.cara([[G.x1 + 26, G.alto + 6, G.z + 36], [xa, G.alto + 6, G.z + 36], [xa, G.alto + 2, G.z], [G.x1 + 26, G.alto + 2, G.z]], por(madera, 0.55));
  for (let x = xa + 12; x < G.x1 + 20; x += 27) m.caja(x - 3, G.alto - 5, G.z + 2, x + 3, G.alto + 3, G.z + 33, por(madera, 0.95), { sin: "zY" });
  m.caja(xa, G.cumbre, G.xCumbre - 6, G.x1 + 26, G.cumbre + 12, G.xCumbre + 8, por(rgb(TEJA), 0.85), { sin: "zyx" });

  /* ------------------------------------------------------------- el muro y el portón */
  const mx0 = G.x1 + 8, mx1 = PISO.x;
  for (let i = 0; i < 20; i++) {
    const x0 = mx0 + ((mx1 - mx0) * i) / 20, x1 = mx0 + ((mx1 - mx0) * (i + 1)) / 20;
    m.cara([[x0, 34, MURO.z], [x1, 34, MURO.z], [x1, MURO.alto, MURO.z], [x0, MURO.alto, MURO.z]], por(cal, 0.95 + 0.06 * hash(i, 71)));
  }
  m.caja(mx0, 0, MURO.z, mx1, 34, MURO.z + 5, piedra, { sin: "zyxX" });
  tejado(m, mx0 - 4, mx1, MURO.alto - 4, MURO.z + 24, MURO.alto + 18, MURO.z - 12, 43);
  {
    const x = 262, z = MURO.z + 2;
    m.caja(x - 66, 0, z, x + 66, 168, z + 10, por(piedra, 1.08), { sin: "zy" });
    m.caja(x - 54, 0, z + 10, x + 54, 158, z + 12, rgb(VERDE), { sin: "zxXy" });
    for (let k = 0; k < 6; k++) m.caja(x - 52 + k * 18, 4, z + 12, x - 38 + k * 18, 154, z + 14, por(rgb(VERDE), 1.05 + 0.28 * hash(k, 72)), { sin: "zy" });
    for (const y of [40, 118]) for (let k = 0; k < 6; k++) m.torno(x - 45 + k * 18, z + 16, [[3.4, y - 3], [3.4, y + 3], [0.5, y + 4]], 6, rgb(0xd9a441));
    m.caja(x - 1, 0, z + 14, x + 1, 158, z + 15, rgb(0x0f3f3c), { sin: "zxXy" });
  }

  /* ------------------------------------------------------------- lo verde */
  const FUCSIA = [0xe8318f, 0xf0509f, 0xc92382, 0xff7fbb] as const;
  m.mece = [2.2, 0.4];
  ramo(m, [545, MURO.alto + 4, MURO.z + 26], [165, 50, 40], 420, FUCSIA, 0.2, 501);
  m.mece = [2.6, 1.7];
  ramo(m, [452, 128, MURO.z + 30], [62, 62, 26], 190, FUCSIA, 0.22, 511);
  ramo(m, [640, 116, MURO.z + 30], [70, 72, 28], 200, FUCSIA, 0.22, 521);
  m.mece = [2, 3.1];
  ramo(m, [G.x1 + 4, 284, G.z + 44], [74, 34, 26], 190, FUCSIA, 0.24, 531);
  ramo(m, [G.x1 + 6, 214, G.z + 36], [26, 62, 18], 110, FUCSIA, 0.3, 541);
  ramo(m, [1090, MURO.alto + 8, MURO.z + 20], [190, 46, 34], 240, [0xffa63d, 0xff8420, 0xffc45c], 0.35, 551);
  m.mece = [0, 0];
  for (const [i, x] of [120, 372, 760, 850, 985].entries()) maceta(m, x, 0, MURO.z + 38 + 14 * hash(i, 61), 21 + 7 * hash(i, 62), [[0xe5383b, 0xff6b6b], [0xffc93c, 0xffa62b], [0xf06fb0, 0xffb3d6]][i % 3]!, 600 + i * 20);
  for (let i = 0; i < ARCOS; i++) for (const s of [-1, 1]) if (hash(i * 2 + s, 63) > 0.3) maceta(m, centroDelArco(i) + s * 70, 124, G.z - 14, 10.5, i % 2 ? [0xe5383b, 0xff6b6b] : [0xf06fb0, 0xffb3d6], 720 + i * 24 + s * 7);

  mesa(m);
  globos(m);
  mixtura(m);
  return m;
}

/** La mesa larga: mantel blanco con sus pliegues, el aguayo de punta a punta y lo que hay para comer. */
function mesa(m: Molde): void {
  const { alto, z0, z1, x } = MESA, tela = rgb(0xfdf8ee), N = 60;
  m.cara([[-x, alto, z1], [x, alto, z1], [x, alto, z0], [-x, alto, z0]], tela);
  for (let i = 0; i < N; i++) {
    const a = -x + (i / N) * 2 * x, b = -x + ((i + 1) / N) * 2 * x;
    // El mantel cae en pliegues y no llega al piso.
    const za = z1 + 2.6 * Math.sin(i * 1.7), zb = z1 + 2.6 * Math.sin((i + 1) * 1.7), ca = por(tela, 0.88 + 0.14 * Math.sin(i * 1.7)), cb = por(tela, 0.88 + 0.14 * Math.sin((i + 1) * 1.7));
    const bajo = (k: number): number => 15 + 5 * Math.abs(Math.sin(k * 0.52));
    m.cara([[a, bajo(i), za + 5], [b, bajo(i + 1), zb + 5], [b, alto, z1], [a, alto, z1]], tela, { colores: [por(ca, 0.86), por(cb, 0.86), cb, ca] });
    // El aguayo, encima: tiras de colores y una guarda de picos.
    const T = AGUAYO.length;
    for (let k = 0; k < T; k++) {
      const y1 = alto + 0.6 - k * 3.5, y0 = y1 - 3.5;
      // Pegado a los pliegues del mantel, que a esa altura ya se abrieron un poco.
      const en = (zp: number, y: number): number => z1 + 1.4 + (zp + 5 - z1) * Math.max(0, (alto - y) / (alto - 15));
      m.cara([[a, y0, en(za, y0)], [b, y0, en(zb, y0)], [b, y1, en(zb, y1)], [a, y1, en(za, y1)]], por(rgb(AGUAYO[k]!), 0.94 + 0.08 * Math.sin(i * 1.7)));
    }
    const yg = alto - 20;
    m.cara([[a, yg - 3.4, z1 + 6.4], [b, yg - 3.4, z1 + 6.4], [(a + b) / 2, yg + 3.4, z1 + 6.4]], rgb(i % 2 ? 0xfff3d6 : 0xffd23e));
  }
  m.cara([[-x, alto + 0.6, z1 + 1], [x, alto + 0.6, z1 + 1], [x, alto + 0.6, z1 - 20], [-x, alto + 0.6, z1 - 20]], rgb(AGUAYO[1]));
  m.cara([[-x, alto + 0.8, z1 - 5], [x, alto + 0.8, z1 - 5], [x, alto + 0.8, z1 - 11], [-x, alto + 0.8, z1 - 11]], rgb(AGUAYO[4]));
  for (const s of [-1, 1]) m.caja(s * x - (s > 0 ? 0 : 1), 14, z0, s * x + (s > 0 ? 1 : 0), alto, z1, por(tela, 0.85), { sin: `zy${s > 0 ? "x" : "X"}` });

  /* Lo que hay en la mesa: vasos, gelatinas, platos de dulces, sombreros de fiesta y regalos. */
  const y = alto + 0.6;
  for (let i = 0; i < 27; i++) {
    const px = -x + 26 + i * 43 + 14 * (hash(i, 81) - 0.5), pz = z0 + 26 + 34 * hash(i, 82), que = i % 5, c = rgb(COLORES_FOCOS[i % 5]!);
    // El lugar de la torta queda libre en las dos pantallas.
    if (Math.abs(px - TORTA.ancha) < 58 || Math.abs(px - TORTA.angosta) < 50) continue;
    if (que === 0 || que === 3) {
      m.torno(px, pz, [[5.4, y], [7, y + 17], [6.4, y + 17]], 8, mezclar(c, [1, 1, 1], 0.12));
      m.torno(px, pz, [[6.2, y + 16], [0.1, y + 16.2]], 8, por(c, 1.2));
    } else if (que === 1) {
      m.torno(px, pz, [[13, y], [17, y + 3], [16, y + 3.4], [0.1, y + 3]], 10, rgb(0xfffaf0));
      for (let k = 0; k < 7; k++) m.torno(px + Math.cos(k * 0.9) * (k ? 9 : 0), pz + Math.sin(k * 0.9) * (k ? 8 : 0), [[0.5, y + 3], [4, y + 6], [3.4, y + 9.5], [0.4, y + 11]], 6, rgb(COLORES_FOCOS[(i + k) % 5]!));
    } else if (que === 2) {
      m.torno(px, pz, [[11, y], [9, y + 11], [5, y + 15], [0.3, y + 16]], 9, por(c, 1.05));
    } else {
      m.torno(px, pz, [[10.5, y], [0.6, y + 33]], 10, (_, a) => (Math.floor((a / 6.2832) * 10) % 2 ? c : rgb(0xfff6e2)));
      m.torno(px, pz, [[0.5, y + 31], [4.4, y + 34.5], [0.5, y + 38]], 6, rgb(0xffd23e));
    }
  }
  const regalo = (px: number, pz: number, w: number, h: number, c: number, cinta: number, base: number): void => {
    m.caja(px - w, base, pz - w * 0.8, px + w, base + h, pz + w * 0.8, rgb(c), { sin: "zy" });
    m.caja(px - w * 0.18, base, pz - w * 0.8, px + w * 0.18, base + h + 0.8, pz + w * 0.8 + 0.8, rgb(cinta), { sin: "zy" });
    for (const s of [-1, 1]) m.cara([[px, base + h, pz + 2], [px + s * w * 0.62, base + h + 4, pz + 4], [px + s * w * 0.55, base + h + 17, pz + 4]], rgb(cinta), { normal: [0, 0.4, 0.9] });
  };
  regalo(-556, z1 - 40, 22, 34, 0x7a4fe0, 0xffd23e, y);
  regalo(556, z1 - 42, 24, 28, 0x12a893, 0xff5cb3, y);
  regalo(543, z1 - 44, 15, 20, 0xff7a1a, 0xfff3d6, y + 28.5);
}

/** Dónde va la torta en una pantalla ancha y en una parada: a la vista, al costado de la piñata. */
export const TORTA = { ancha: 292, angosta: 172 } as const;

/** La torta de tres pisos, con su crema que chorrea y sus velas, parada en x = 0. */
export function moldeDeLaTorta(tema: Tema): Molde {
  const m = moldeConLuz(tema), z = -372, y = MESA.alto + 0.6;
  m.torno(0, z, [[10, y], [12, y + 3], [44, y + 7], [44, y + 9], [0.1, y + 9]], 18, rgb(0xfff3dc));
  const piso = (r: number, y0: number, h: number, masa: number, crema: number): void => {
    m.torno(0, z, [[r, y0], [r, y0 + h * 0.96], [r * 0.95, y0 + h], [0.1, y0 + h]], 20, rgb(masa));
    // La crema, que chorrea en gotas, y las perlas de abajo.
    for (let k = 0; k < 20; k++) {
      const a = (k / 20) * 6.2832, b = ((k + 1) / 20) * 6.2832, R = r + 0.9, baja = h * (0.28 + 0.34 * hash(k, Math.round(r)));
      const p = (g: number, yy: number): P3 => [Math.cos(g) * R, yy, z - Math.sin(g) * R], g = (a + b) / 2, N: P3 = [Math.cos(g), 0.1, -Math.sin(g)];
      m.cara([p(a, y0 + h * 0.8), p(g, y0 + h - baja), p(b, y0 + h * 0.8), p(b, y0 + h + 0.6), p(a, y0 + h + 0.6)], rgb(crema), { normal: N });
      m.torno(Math.cos(g) * (r + 1), z - Math.sin(g) * (r + 1), [[0.4, y0], [2.8, y0 + 2.4], [0.4, y0 + 4.8]], 5, rgb(0xffffff));
    }
  };
  piso(38, y + 9, 25, 0xfff1df, 0xff6fb5);
  piso(27, y + 34, 21, 0xffe3ef, 0x2bcdb8);
  piso(16, y + 55, 17, 0xfff1df, 0xffc93c);
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * 6.2832, r = k ? 11 : 0, vx = Math.cos(a) * r, vz = z - Math.sin(a) * r, c = rgb([0xff5cb3, 0x17c3b2, 0xff8b3d, 0x9b7bff][k % 4]!);
    m.torno(vx, vz, [[1.1, y + 72], [1.1, y + 86]], 5, c);
    m.torno(vx, vz, [[0.3, y + 86.5], [1.9, y + 89.5], [0.2, y + 95]], 5, (i) => (i ? rgb(0xffb52e) : rgb(0xfff2b8)), { propia: true });
  }
  return m;
}

/** Un globo con su brillo, su nudo y su hilo. */
function globo(m: Molde, x: number, y: number, z: number, r: number, color: number, fase: number, atado: P3): void {
  const c = rgb(color), LADOS = 12, ALTO = 9;
  const antes = m.mece;
  m.mece = [4.2, fase];
  const punto = (i: number, j: number): { p: P3; n: P3; c: RGB } => {
    const e = (j / ALTO) * Math.PI, a = (i / LADOS) * 6.2832, flaco = 1 - 0.16 * Math.max(0, -Math.cos(e)) ** 1.2;
    const n: P3 = [Math.sin(e) * Math.cos(a), -Math.cos(e), -Math.sin(e) * Math.sin(a)];
    // El brillo del plástico y el borde que se transparenta.
    const b = Math.max(0, n[0] * -0.42 + n[1] * 0.56 + n[2] * 0.71) ** 14, orilla = 1 - Math.abs(n[2]);
    return { p: [x + n[0] * r * flaco, y + n[1] * r * 1.18, z + n[2] * r * flaco], n, c: mezclar(por(c, 0.92 + 0.3 * orilla), [1, 1, 1], Math.min(0.85, b)) };
  };
  for (let j = 0; j < ALTO; j++) for (let i = 0; i < LADOS; i++) {
    // Lo de atrás no se ve nunca.
    if ((i + 0.5) / LADOS < 0.42 && (i + 0.5) / LADOS > 0.08) continue;
    const q = [punto(i, j), punto(i + 1, j), punto(i + 1, j + 1), punto(i, j + 1)];
    m.cara(q.map((v) => v.p), c, { colores: q.map((v) => v.c), normales: q.map((v) => v.n) });
  }
  const yb = y - r * 1.18;
  m.cara([[x - 3.4, yb - 6, z], [x + 3.4, yb - 6, z], [x, yb + 2, z]], por(c, 0.8));
  m.mece = antes;
  // El hilo: arriba va con el globo, abajo queda atado.
  const gris = rgb(0xf3e6d2), N = 5, hilo = (k: number): P3 => [x + (atado[0] - x) * k ** 1.6, yb - 6 + (atado[1] - yb + 6) * k, z + (atado[2] - z) * k];
  for (let k = 0; k < N; k++) {
    const a = hilo(k / N), b = hilo((k + 1) / N), ma = [4.2 * (1 - k / N), fase] as const, mb = [4.2 * (1 - (k + 1) / N), fase] as const;
    m.cara([[a[0] - 0.7, a[1], a[2]], [b[0] - 0.7, b[1], b[2]], [b[0] + 0.7, b[1], b[2]], [a[0] + 0.7, a[1], a[2]]], gris, { normal: [0, 0, 1], aire: [ma, mb, mb, ma] });
  }
}

/** Los racimos de globos: en las puntas de la mesa, en los pilares y sobre el portón. */
function globos(m: Molde): void {
  const racimo = (cx: number, cy: number, z: number, t: number, atado: P3, semilla: number, cuantos: number): void => {
    for (let i = 0; i < cuantos; i++) {
      const a = i * 2.4 + semilla, r = i ? t * (0.95 + 0.28 * Math.floor((i - 1) / 3)) : 0;
      globo(m, cx + Math.cos(a) * r * 1.05, cy + Math.sin(a) * r * 0.95 + t * 0.4, z - 10 * (i % 3) + (i ? 0 : 16), t * (0.86 + 0.24 * hash(i, semilla)), [ROSA, TURQUESA, AMARILLO, MORADO, NARANJA][(i + semilla) % 5]!, semilla + i * 1.3, atado);
    }
  };
  racimo(-628, 212, -372, 29, [-598, MESA.alto, -372], 3, 6);
  racimo(628, 218, -372, 29, [598, MESA.alto, -372], 5, 6);
  racimo(G.x1 - 20, 262, G.z + 26, 24, [G.x1 - 20, 150, G.z + 10], 7, 5);
  racimo(262, 214, MURO.z + 44, 23, [262, 168, MURO.z + 14], 9, 5);
  racimo(centroDelArco(1) - G.paso / 2, 250, G.z + 26, 23, [centroDelArco(1) - G.paso / 2, 150, G.z + 10], 11, 5);
  racimo(centroDelArco(3) - G.paso / 2, 250, G.z + 26, 23, [centroDelArco(3) - G.paso / 2, 150, G.z + 10], 13, 5);
}

/** La mixtura: el papel picado chico que se tira en los cumpleaños, por todo el piso, y unas serpentinas. */
function mixtura(m: Molde): void {
  for (let i = 0; i < 460; i++) {
    const x = entreHash(-900, 900, i, 91), z = -700 + 1050 * Math.sqrt(hash(i, 92)), t = 2.6 + 2.6 * hash(i, 93), a = 6.2832 * hash(i, 94);
    if (z < MESA.z1 + 12 && z > MESA.z0 - 60 && Math.abs(x) < MESA.x) continue;
    const c = rgb(COLORES_FOCOS[i % 5]!), u = Math.cos(a) * t, v = Math.sin(a) * t;
    m.cara([[x - u, 0.6, z + v], [x + v, 0.6, z + u], [x + u, 0.6, z - v], [x - v, 0.6, z - u]], c, { normal: [0, 1, 0] });
  }
  // Las serpentinas tiradas: una tira que se enrosca.
  for (let s = 0; s < 9; s++) {
    const x0 = entreHash(-620, 620, s, 95), z0 = entreHash(-250, 210, s, 96), g = 6.2832 * hash(s, 97), c = rgb(COLORES_FOCOS[(s * 2 + 1) % 5]!);
    for (let k = 0; k < 22; k++) {
      const p = (q: number, d: number): P3 => {
        const l = q * 5.4, o = Math.sin(q * 0.75) * (15 - q * 0.3), ca = Math.cos(g), sa = Math.sin(g);
        return [x0 + ca * l - sa * o + d * sa, 0.8 + 1.6 * (0.5 + 0.5 * Math.cos(q * 0.75)), z0 + sa * l + ca * o + d * ca];
      };
      m.cara([p(k, 2), p(k + 1, 2), p(k + 1, -2), p(k, -2)], por(c, 0.85 + 0.25 * Math.cos(k * 0.75)), { normal: [0, 1, 0] });
    }
  }
}

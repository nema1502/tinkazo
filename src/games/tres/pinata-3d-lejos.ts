import { hash } from "./ids";
import { HORAS, Molde, luzEn, mezclar, por, rgb, type Hora, type P3, type RGB } from "./pinata-3d-molde";
import type { Tema } from "./pinata-3d-piezas";

/**
 * Lo que se ve por encima del muro del patio: Sucre. Los techos de teja y las paredes blancas del centro, la torre de una iglesia,
 * los dos cerros que la cuidan (el Sica Sica y el Churuquella) y el cielo de la tarde. Todo en unidades del patio (un píxel de un
 * diseño de 720 de alto), con el piso en y = 0 y la cámara mirando hacia -z.
 */

/** El radio de la cúpula del cielo. */
const CIELO = 60000;

/** El color del cielo a una altura (en radianes sobre el horizonte) y a cierta distancia del sol. */
export function colorDelCielo(h: Hora, altura: number, delSol: number): RGB {
  const c = h.cielo, k = Math.max(0, Math.min(1, altura / 0.4)) ** 0.85 * (c.length - 1), i = Math.min(c.length - 2, Math.floor(k));
  const base = mezclar(rgb(c[i]!), rgb(c[i + 1]!), k - i);
  return mezclar(base, rgb(h.resplandor), 0.75 * Math.exp(-((delSol / 0.24) ** 2)) + 0.22 * Math.exp(-delSol / 0.34));
}

/** Dónde está el sol en el cielo que se ve: de costado y de alto, en radianes. De día queda atrás de quien mira. */
export const solEnElCielo = (tema: Tema): { az: number; el: number } => (tema === "oscuro" ? { az: 0.2, el: 0.09 } : { az: -0.9, el: 0.5 });

/** La cúpula: solo la parte que la cámara puede ver. */
export function moldeDelCielo(tema: Tema): Molde {
  const h = HORAS[tema], m = new Molde(), sol = solEnElCielo(tema);
  const AZ = 40, EL = 22, az0 = -1.25, el0 = -0.05, el1 = 1.1;
  const punto = (i: number, j: number): { p: P3; c: RGB } => {
    // La fila de abajo de todo: con la cámara muy lejos, entre los cerros se veía dónde terminaba la cúpula.
    const az = az0 + (i / AZ) * -2 * az0, el = j < 0 ? -0.3 : el0 + (el1 - el0) * (j / EL) ** 1.5;
    const p: P3 = [Math.sin(az) * Math.cos(el) * CIELO, Math.sin(el) * CIELO, -Math.cos(az) * Math.cos(el) * CIELO];
    return { p, c: colorDelCielo(h, el, Math.hypot((az - sol.az) * Math.cos(el), el - sol.el)) };
  };
  for (let i = 0; i < AZ; i++) for (let j = -1; j < EL; j++) {
    const q = [punto(i, j), punto(i + 1, j), punto(i + 1, j + 1), punto(i, j + 1)];
    m.cara(q.map((x) => x.p), q[0]!.c, { colores: q.map((x) => x.c), propia: true });
  }
  if (tema === "oscuro") {
    // El sol, bajo entre los dos cerros.
    const r = 0.024 * CIELO, c: P3 = [Math.sin(sol.az) * CIELO * 0.96, Math.sin(sol.el) * CIELO * 0.96, -Math.cos(sol.az) * CIELO * 0.96], N = 24;
    m.cara(Array.from({ length: N }, (_, i): P3 => [c[0] + Math.cos((i / N) * 6.2832) * r * Math.cos(sol.az), c[1] + Math.sin((i / N) * 6.2832) * r, c[2] + Math.cos((i / N) * 6.2832) * r * Math.sin(sol.az)]), rgb(h.sol), { propia: true });
  }
  return m;
}

/** Las nubes: dónde va cada una, su tamaño y cuánta luz le queda abajo. Cada una es una tira de vapor, en la cúpula. */
export const NUBES: readonly { az: number; el: number; ancho: number; alto: number }[] = [
  { az: -0.46, el: 0.2, ancho: 0.46, alto: 0.07 }, { az: -0.16, el: 0.27, ancho: 0.34, alto: 0.05 }, { az: 0.14, el: 0.2, ancho: 0.4, alto: 0.05 },
  { az: 0.47, el: 0.25, ancho: 0.5, alto: 0.075 }, { az: 0.34, el: 0.145, ancho: 0.3, alto: 0.032 }, { az: -0.3, el: 0.12, ancho: 0.34, alto: 0.036 },
];
export function moldeDeNubes(): Molde {
  const m = new Molde();
  for (const n of NUBES) {
    const R = CIELO * 0.9, y0 = Math.sin(n.el - n.alto / 2) * R, y1 = Math.sin(n.el + n.alto / 2) * R;
    const en = (az: number, y: number): P3 => [Math.sin(az) * R, y, -Math.cos(az) * R];
    m.cara([en(n.az - n.ancho / 2, y0), en(n.az + n.ancho / 2, y0), en(n.az + n.ancho / 2, y1), en(n.az - n.ancho / 2, y1)], [1, 1, 1], { propia: true });
  }
  return m;
}

/** Cuánto sube un cerro a cada lado: dos picos redondeados y sus faldas, con quebradas. */
function perfilDeCerro(x: number, picos: readonly (readonly [number, number, number])[], fase: number): number {
  let y = 0;
  for (const [px, alto, ancho] of picos) {
    const d = Math.abs(x - px) / ancho;
    y = Math.max(y, alto * (1 / (1 + d ** 1.9) - 0.12 * Math.min(1, d)));
  }
  return y * (1 + 0.025 * Math.sin(x * 0.011 + fase) + 0.02 * Math.sin(x * 0.027 + fase * 2)) + 24 * hash(Math.round(x / 60), Math.round(fase * 10));
}

/** Cuánto se come la bruma lo que está a esta profundidad. */
const lejosDe = (z: number): number => Math.min(0.62, (-z - 900) / 3600);

/** Los cerros y el pueblo, con la bruma ya puesta. */
export function moldeDeLejos(tema: Tema): Molde {
  const h = HORAS[tema], noche = tema === "oscuro";
  const m = new Molde((p, n, sombra) => luzEn(h, [], p, n, sombra));
  const bruma = rgb(h.bruma);

  /* ------------------------------------------------------------------ los cerros */
  const cerro = (z: number, color: number, picos: readonly (readonly [number, number, number])[], fase: number, vela: number): void => {
    const N = 90, ancho = 5600, FILAS = 6;
    const punto = (i: number, j: number): { p: P3; c: RGB } => {
      const x = -ancho + (i / N) * 2 * ancho, dx = (2 * ancho) / N;
      const cima = perfilDeCerro(x, picos, fase), k = j / FILAS;
      // Las quebradas corren las líneas de la ladera, y el lado del sol queda más claro.
      const y = cima * k - 260 * (1 - k), quiebre = Math.sin(x * 0.018 + fase * 3 + (1 - k) * 2.2) * 0.5 + 0.5;
      const lado = (perfilDeCerro(x + dx, picos, fase) - perfilDeCerro(x - dx, picos, fase)) / (2 * dx);
      const claro = 0.86 + 0.34 * Math.max(-1, Math.min(1, (h.haciaElSol[0] < 0 ? 1 : -1) * lado * 1.5)) * (0.4 + 0.6 * k) + 0.16 * (quiebre - 0.5) * (1 - Math.abs(k - 0.5));
      return { p: [x + (quiebre - 0.5) * 60 * (1 - k), y, z + (1 - k) * 300], c: mezclar(por(rgb(color), claro), bruma, vela + (1 - vela) * 0.72 * (1 - k) ** 1.7) };
    };
    for (let i = 0; i < N; i++) for (let j = 0; j < FILAS; j++) {
      const q = [punto(i, j), punto(i + 1, j), punto(i + 1, j + 1), punto(i, j + 1)];
      m.cara(q.map((v) => v.p), q[0]!.c, { colores: q.map((v) => v.c), propia: true });
    }
  };
  cerro(-6400, h.cerroLejos, [[-3300, 760, 1500], [-900, 880, 1300], [2700, 820, 1700], [4700, 900, 1300]], 1.3, 0.42);
  cerro(-5000, h.cerroCerca, [[760, 850, 560], [1820, 960, 640], [-2300, 640, 900], [4200, 560, 1200]], 2.7, 0.12);
  // La estatua blanca de la cima del Churuquella, chiquita: quien es de Sucre la busca.
  {
    const x = 1820, y = perfilDeCerro(x, [[760, 850, 560], [1820, 960, 640]], 2.7) - 8, c = noche ? rgb(0xfff0d8) : rgb(0xffffff);
    m.caja(x - 5, y, -5000, x + 5, y + 52, -4990, c, { propia: true });
    m.caja(x - 21, y + 34, -5000, x + 21, y + 41, -4990, c, { propia: true });
  }

  /* ------------------------------------------------------------------ las casas */
  const cal = rgb(0xf6ecdc), teja = rgb(0xb4552f), prendida = rgb(0xffcf7a);
  const casa = (x: number, z: number, w: number, y1: number, i: number): void => {
    const v = lejosDe(z), c = mezclar(cal, bruma, v), t = mezclar(por(teja, 0.85 + 0.35 * hash(i, 5)), bruma, v), fondo = w * 0.7;
    m.caja(x - w / 2, -200, z - fondo, x + w / 2, y1, z, c, { sin: "zyY" });
    const alero = 9, cumbre = y1 + w * 0.2;
    // Dos aguas, con el alero adelante.
    m.cara([[x - w / 2 - alero, y1 - 2, z + alero], [x + w / 2 + alero, y1 - 2, z + alero], [x + w / 2 + alero, cumbre, z - fondo / 2], [x - w / 2 - alero, cumbre, z - fondo / 2]], t);
    m.cara([[x + w / 2, y1, z], [x + w / 2, y1, z - fondo], [x + w / 2, cumbre, z - fondo / 2]], c);
    m.cara([[x - w / 2, y1, z - fondo], [x - w / 2, y1, z], [x - w / 2, cumbre, z - fondo / 2]], c);
    m.caja(x - w / 2 - alero, y1 - 7, z + alero - 3, x + w / 2 + alero, y1 - 2, z + alero, por(t, 0.6), { sin: "zxXy" });
    const n = Math.max(1, Math.round(w / 90));
    for (let k = 0; k < n; k++) {
      const vx = x - w / 2 + ((k + 0.5) / n) * w, luz = noche && hash(i * 7 + k, 9) < 0.62;
      m.caja(vx - 11, y1 - 62, z, vx + 11, y1 - 28, z + 1, luz ? prendida : por(mezclar(rgb(0x4a3a44), bruma, v), noche ? 0.7 : 1), { sin: "zxXyY", propia: luz });
    }
  };
  for (let fila = 0; fila < 4; fila++) {
    const z = -3300 + fila * 640;
    for (let i = 0; i < 15; i++) {
      const id = fila * 31 + i, x = -1500 + i * 300 + (hash(id, 3) - 0.5) * 190 + fila * 70;
      casa(x, z + hash(id, 4) * 160, 190 + 130 * hash(id, 6), 205 + 90 * hash(id, 7) + (3 - fila) * 26, id);
    }
  }

  return m;
}

/** La torre de la iglesia, blanca y con su cúpula de teja, parada en x = 0: quien la usa la corre a donde se vea. */
export function moldeDeTorre(tema: Tema): Molde {
  const h = HORAS[tema], noche = tema === "oscuro", bruma = rgb(h.bruma);
  const m = new Molde((p, n, sombra) => luzEn(h, [], p, n, sombra));
  const x = 0, z = -1500, v = lejosDe(z) * 0.6, c = mezclar(rgb(0xfbf3e6), bruma, v), sombra = mezclar(rgb(0x574150), bruma, v), t = mezclar(rgb(0xb9572f), bruma, v);
  const cuerpo = (w: number, y0: number, y1: number): void => {
    m.caja(x - w, y0, z - w, x + w, y1, z + w, c, { sin: "zyY" });
    m.caja(x - w - 7, y1 - 9, z - w, x + w + 7, y1, z + w + 7, por(c, 1.04), { sin: "zy" });
  };
  cuerpo(62, -100, 330);
  cuerpo(52, 330, 452);
  // Los vanos de las campanas, con su arco, y la campana adentro.
  const vano = (cx: number, w: number, y0: number, y1: number, zz: number): void => {
    const N = 8, arriba: P3[] = Array.from({ length: N + 1 }, (_, i): P3 => [cx + Math.cos((i / N) * Math.PI) * w, y1 + Math.sin((i / N) * Math.PI) * w, zz]);
    m.cara([[cx - w, y0, zz], [cx + w, y0, zz], ...arriba], noche ? rgb(0xffb765) : sombra, { propia: noche });
    m.torno(cx, zz + 1, [[w * 0.62, y0 + 10], [w * 0.4, y0 + 22], [w * 0.3, y0 + 34], [0.5, y0 + 40]], 8, mezclar(rgb(0x8a6a2c), bruma, v));
  };
  vano(x, 18, 352, 410, z + 53);
  vano(x, 14, 212, 262, z + 63);
  // La cúpula de teja, la linterna y la cruz.
  m.torno(x, z, [[54, 452], [50, 478], [38, 502], [20, 518], [9, 524]], 12, (i, a) => por(t, 0.86 + 0.2 * (Math.round((a / 6.2832) * 12) % 2) + 0.03 * i));
  m.torno(x, z, [[9, 522], [9, 542], [12, 543], [2, 560]], 8, c);
  m.caja(x - 1.6, 558, z - 1.6, x + 1.6, 590, z + 1.6, sombra);
  m.caja(x - 9, 575, z - 1.6, x + 9, 579, z + 1.6, sombra);
  return m;
}

/** Las luces de las casas de las laderas, que se prenden de noche. */
export function lucesDeLejos(): number[] {
  const pos: number[] = [];
  for (let i = 0; i < 120; i++) {
    const x = -2600 + 6400 * hash(i, 101);
    pos.push(x, -40 + 330 * hash(i, 102) ** 1.8 + 60, -4700 + 200 * hash(i, 103));
  }
  return pos;
}

/** Las primeras estrellas, arriba. */
export function estrellas(): number[] {
  const pos: number[] = [];
  for (let i = 0; i < 90; i++) {
    const az = -1.1 + 2.2 * hash(i, 111), el = 0.24 + 0.6 * hash(i, 112);
    pos.push(Math.sin(az) * Math.cos(el) * CIELO * 0.95, Math.sin(el) * CIELO * 0.95, -Math.cos(az) * Math.cos(el) * CIELO * 0.95);
  }
  return pos;
}

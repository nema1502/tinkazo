/**
 * Lo que se mueve en cada lugar, moldeado aparte: las aves que cruzan, las cabinas, el tren, los veleros, las huellas y las piñatas. Cada
 * cosa va en su caja, de `ancho` por `alto` unidades, y puede tener varios cuadros que se turnan. En una caja `x` va de 0 a `ancho` e `y`
 * sube desde abajo, como en la tira.
 */
import { TAU, type P3 } from "../gente/malla";
import { pinata } from "./acolman";
import { cano, Maqueta } from "./maqueta";
import { PRENDIDA } from "./piezas";
import { huella } from "./sucre";

export interface Cosa {
  readonly ancho: number;
  readonly alto: number;
  readonly cuadros: readonly (() => Maqueta)[];
}

/** Cuánto sube el ala en cada cuadro, en grados: baja, y vuelve por donde vino. */
const ALETEO = [58, 28, -8, -38, -8, 28] as const;

interface Ave {
  readonly ala: readonly [color: number, borde: number];
  /** El largo y el ancho del ala. */
  readonly mide: readonly [largo: number, ancho: number];
  readonly mas: (m: Maqueta) => void;
}

/** Un ala: una lámina gorda, con las plumas de la punta abiertas, que sube y baja desde el hombro. */
function ala(m: Maqueta, { ala: [color, borde], mide: [largo, ancho] }: Ave, lado: 1 | -1, grados: number, x: number, y: number): void {
  for (const [tinta, k, baja] of [[borde, 1, 0], [color, 0.72, 0.35]] as const) {
    m.de(tinta, { brillo: 0.8 }).forma((u, v) => {
      const a = TAU * u, t = v, g = ((grados * (0.55 + 0.45 * t) + (grados < 0 ? 10 : 0) * t) * Math.PI) / 180, l = largo * t * (k + (1 - k) * 0.4);
      const cuerda = ancho * k * (0.62 + 0.5 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.12))) * Math.sqrt(Math.max(0, 1 - t ** 5)) * (1 + 0.1 * Math.sin(a * 1 + t * 26) * t), gordo = (0.85 - 0.45 * t) * (k < 1 ? 1.25 : 1);
      const px = Math.sin(a) * cuerda - t * t * ancho * 0.55, py = Math.cos(a) * gordo;
      return [x + px, y + Math.sin(g) * l + Math.cos(g) * py + baja * 0.2, lado * (1.4 + Math.cos(g) * l) - lado * Math.sin(g) * py];
    }, 22, 18);
  }
}

function ave(a: Ave, ancho: number, alto: number, cx: number, cy: number): Cosa {
  return {
    ancho,
    alto,
    cuadros: ALETEO.map((grados) => () => {
      const m = new Maqueta();
      // Al bajar las alas el cuerpo sube un poquito.
      m.grupo(() => { ala(m, a, -1, grados, 0.4, 0.8); a.mas(m); ala(m, a, 1, grados, 0.4, 0.8); }, cx, cy - grados * 0.012, 0);
      return m;
    }),
  };
}

const paraba = (): Cosa => ave({
  ala: [0x66b0ff, 0x2f5cf0], mide: [11, 4],
  mas(m) {
    m.de(0x2f5cf0).tubo([[-4, -0.4, 0, 1.9], [-9, -1.2, 0, 1.35], [-15, -2.4, 0, 0.5]], 12, 12, 0.6, 0.05).de(0x66b0ff).tubo([[-4, 0.2, 0.6, 1.5], [-8.6, -0.5, 0.6, 1], [-12.6, -1.4, 0.6, 0.35]], 10, 10, 0.6, 0.05);
    m.de(0x3f86ff).tubo([[-6, -0.3, 0, 1.5], [-2, 0, 0, 3.1], [3.4, 0.6, 0, 3], [7.4, 1.5, 0, 2.4]], 20, 18, 1, 0.12).bola([8.4, 2, 0], [3.1, 2.9, 2.6], 18, 12);
    // El anillo del ojo y la mejilla, que son lo suyo, y el pico negro y curvo.
    m.de(0xffb84a).bola([9.2, 2.7, 1.9], [1.15, 1.15, 0.8], 12, 7).bola([10.4, 0.9, 1.5], [0.7, 1, 0.7], 10, 6).de(0x1d1430).bola([9.3, 2.8, 2.5], [0.62, 0.62, 0.4], 9, 6).tubo([[10.6, 2.6, 0, 1.6], [12.6, 2, 0, 1.25], [13.2, 0.2, 0, 0.4]], 12, 10, 1, 0.05);
    m.de(0xffffff).bola([9.1, 3.05, 2.85], 0.2, 6, 4);
  },
}, 32, 25, 16.5, 11.5);

const flamenco = (): Cosa => ave({
  // Las plumas de la punta, de un rosado más hondo: oscuras se leían como una aleta.
  ala: [0xff7fba, 0xd2408c], mide: [12, 3.7],
  mas(m) {
    for (const z of [-0.7, 0.7]) m.de(0xf0609f).tubo([[-5, -0.2, z, 0.7], [-11, -0.7, z, 0.5], [-16, -0.4, z, 0.45], [-18, -1, z, 0.7]], 8, 12);
    m.de(0xff8fc6).tubo([[-6.4, 0, 0, 1.3], [-2.6, 0.1, 0, 2.7], [2.4, 0.4, 0, 2.6], [6, 0.8, 0, 1.3], [11, 0.6, 0, 1.05], [15.4, 1.3, 0, 1.15]], 18, 28, 1, 0.08).bola([16.6, 1.5, 0], [1.9, 1.6, 1.5], 14, 9);
    m.de(0xfff0dc).tubo([[17.8, 1.5, 0, 1], [19.2, 1, 0, 0.9]], 9, 5).de(0x2a1a34).tubo([[19, 1.1, 0, 0.9], [20.2, -0.3, 0, 0.4]], 9, 5).bola([17, 2, 1.35], 0.4, 7, 5);
  },
}, 41, 26, 19.6, 12.5);

const gaviota = (): Cosa => ave({
  ala: [0xffffff, 0xb9c4e8], mide: [7.6, 2],
  mas(m) {
    m.de(0xffffff).tubo([[-4.6, 0, 0, 0.5], [-1.6, 0, 0, 1.6], [1.8, 0.3, 0, 1.6], [4, 0.9, 0, 1.2]], 14, 14, 1, 0.12).bola([4.2, 1.1, 0], [1.5, 1.35, 1.25], 12, 8);
    m.de(0xff8b3d).tubo([[5.4, 1, 0, 0.6], [7, 0.6, 0, 0.22]], 8, 5).de(0x1d1430).bola([4.7, 1.45, 1.05], 0.28, 6, 4);
  },
}, 18, 17, 8.6, 8);

/** Una cabina del teleférico, con los vidrios prendidos y nadie adentro. Entre un cable y el otro hay 17 unidades: entera mide menos. */
const cabina = (color: number, claro: number): Cosa => ({
  ancho: 16,
  alto: 16,
  cuadros: [() => {
    const m = new Maqueta();
    m.grupo(() => {
      m.de(0x3a3560).tubo([[0, 6, 0, 0.85], [0, 10, 0, 0.75], [0, 13.2, 0, 0.75]], 10, 6).tubo([[-2.6, 13.4, 0, 0.95], [0, 13.8, 0, 1.05], [2.6, 13.4, 0, 0.95]], 10, 6);
      m.de(color, { brillo: 1 }).bloque([0, 0, 0], [8.8, 6.6, 6], 3.2, 4);
      m.de(claro, { brillo: 1 }).bloque([0, 6, 0], [6.4, 1.2, 4.6], 1, 3);
      for (const x of [-4.2, 4.2]) m.de(0xfff0dc).bloque([x, 1.2, 5.9], [3.5, 3.2, 0.55], 1.2, 3).de(0xffd9a0, { prende: 0.62, brillo: 1.4 }).bloque([x, 1.2, 6.3], [2.9, 2.6, 0.5], 1, 3);
      m.de(0xfff0dc).bloque([0, -3.9, 5.5], [8.2, 0.6, 0.8], 0.5, 2);
    }, 8, 5, 0, undefined, 0.7);
    return m;
  }],
});

/** Un tren de juguete de dos vagones y su coche de adelante, que va hacia la derecha. */
const tren = (): Cosa => ({
  ancho: 128,
  alto: 22,
  cuadros: [() => {
    const m = new Maqueta();
    for (const [x, w, frente] of [[21, 39, false], [62, 39, false], [104, 42, true]] as const) {
      m.de(0x2f74d8, { brillo: 1 }).bloque([x, 10.4, -5], [w / 2, 6.6, 5], 2.4, 4);
      if (frente) m.bola([x + w / 2 - 3.4, 9, -5], [5.8, 5, 4.8], 20, 12);
      m.de(0xe9efff).bloque([x, 16.6, -5], [w / 2 - 1.6, 1, 4], 0.9, 3);
      m.de(0xfff0dc).bloque([x - (frente ? 1 : 0), 5.9, -4.8], [w / 2 - (frente ? 1.4 : 0) + 0.1, 0.8, 5.1], 0.4, 1);
      m.de(0xf0444f).bloque([x - (frente ? 1 : 0), 4.4, -4.8], [w / 2 - (frente ? 1.4 : 0) + 0.1, 0.6, 5.05], 0.4, 1);
      const n = frente ? 4 : 5;
      for (let i = 0; i < n; i++) m.de(0xfff0dc).bloque([x - w / 2 + 4.6 + i * 7.4, 11.2, 0], [2.9, 2.6, 0.5], 1, 2).de(PRENDIDA, { prende: 0.95 }).bloque([x - w / 2 + 4.6 + i * 7.4, 11.2, 0.4], [2.3, 2, 0.4], 0.8, 2);
      if (frente) m.de(0x9fd8ff, { brillo: 2 }).bola([x + w / 2 - 4.4, 11.8, -1.7], [5, 2.7, 2.6], 20, 12).de(0xfff0c8, { prende: 1.5 }).bola([x + w / 2 + 1.4, 7.2, -1.8], 1.1, 10, 7);
      else m.de(0x3a3560).bloque([x + w / 2 + 1, 5, -5], [1.6, 1, 2], 0.6, 1);
      for (const d of [-w / 2 + 6, -w / 2 + 12.4, w / 2 - 13, w / 2 - 6.6]) m.de(0x3a3560).grupo(() => m.torno([[-1, 0], [-1, 2.9], [1, 2.9], [1, 0]], 18, 8), x + d, 3, -0.4, [90, 0, 0]).de(0xcfd2ee).bola([x + d, 3, 0.8], [1.2, 1.2, 0.5], 10, 5);
    }
    return m;
  }],
});

/** Un velero con sus dos velas llenas de viento. */
const velero = (casco: number, vela: number, foque: number): Cosa => ({
  ancho: 32,
  alto: 36,
  cuadros: [() => {
    const m = new Maqueta();
    m.grupo(() => {
      m.de(0x9a5f40).tubo([[0, 3, 0, 0.75], [0, 16, 0, 0.6], [0, 30, 0, 0.45]], 9, 8);
      // Una vela es un triángulo inflado: recta contra el palo y curva atrás.
      const lona = (lado: number, abajo: number, arriba: number, ancho: number): void => {
        m.forma((u, v) => { const a = TAU * u, w = ancho * (1 - v) ** 0.86, s = Math.sin(a), c = Math.cos(a), t = (s + 1) / 2; return [lado * (0.9 + w * t), abajo + (arriba - abajo) * v + (1 - v) * t * 0.8, 1 + 3 * Math.sin(Math.PI * t) * Math.sin(Math.PI * (0.18 + 0.72 * v)) * (0.7 + 0.3 * c) + c * 0.45]; }, 26, 20);
      };
      m.de(vela, { brillo: 0.6 });
      lona(-1, 7, 29, 11.6);
      m.de(foque, { brillo: 0.6 });
      lona(1, 8, 25, 9.4);
      m.de(0x9a5f40).tubo([[-12.6, 6.4, 0.6, 0.5], [0, 6, 0.6, 0.6], [10.4, 6.8, 0.6, 0.45]], 8, 8);
      m.de(casco, { brillo: 1 }).forma((u, v) => { const a = TAU * u, y = v, r = Math.sqrt(Math.sin((Math.PI / 2) * Math.min(1, y * 1.02 + 0.04))); return [1 + 13.4 * r * Math.sin(a) * (1 + 0.08 * y), -1.2 + 6 * y, 4 * r * Math.cos(a)]; }, 34, 12);
      m.de(0xfff0dc, { brillo: 1 }).forma((u, v) => { const a = TAU * u, g = TAU * v; return [1 + (14.4 + 0.6 * Math.cos(g)) * Math.sin(a), 4.8 + 0.75 * Math.sin(g), (4 + 0.6 * Math.cos(g)) * Math.cos(a)]; }, 34, 8);
      m.de(0xb9805a).bloque([1, 4.3, 0], [13, 0.4, 3.4], 0.3, 1);
    }, 16, 3.4, 0);
    return m;
  }],
});

/** Una huella que se prende un momento, como si alguien recién pisara. */
const pisada = (): Cosa => ({ ancho: 16, alto: 16, cuadros: [() => { const m = new Maqueta(); m.de(0xff4fa8, { prende: 0.8 }); huella(m, 8, 8, 0, true, 1.32, -30); return m; }] });

const deFiesta = (a: number, b: number, c: number): Cosa => ({
  ancho: 40,
  alto: 46,
  cuadros: [() => {
    const m = new Maqueta();
    m.de(0xfff0dc).tubo([[20, 30, 0, 0.45], [20, 38, 0, 0.45], [20, 47, 0, 0.45]], 7, 5, 1, 0.001);
    pinata(m, 20, 19.5, 0, 0.96, [a, b, c]);
    return m;
  }],
});

/** Una tira de papel picado, colgada de punta a punta. Cada hoja lleva sus calados y su borde en ondas. */
const papelPicado = (colores: readonly number[], corrida: number): Cosa => ({
  ancho: 132,
  alto: 28,
  cuadros: [() => {
    const m = new Maqueta(), n = 8, w = 132 / n, cae = (x: number): number => 27.4 - 9 * Math.sin((Math.PI * x) / 132);
    for (let i = 0; i < n; i++) {
      const cols = 90, filas = 96, forma = i + corrida;
      m.de(colores[(i + corrida) % colores.length]!, { brillo: 0.35 });
      const color = m.tinta, f = (u: number, v: number): P3 => { const x = i * w + 0.8 + (w - 1.6) * u, y = cae(x) - 15.5 * (1 - v); return [x, y, 0.7 * Math.sin(u * 5 + v * 3 + i)]; };
      const calado = (u: number, v: number): boolean => {
        const x = (u - 0.5) * (w - 1.6), y = (v - 0.52) * 15.5, r = Math.hypot(x, y), a = Math.atan2(y, x);
        // El borde de abajo, en ondas.
        if (v < 0.07 + 0.055 * Math.abs(Math.cos(u * Math.PI * 4))) return true;
        // Una flor o un sol en el medio, y puntitos en ronda.
        if (forma % 2 ? r < 3.6 && r > 1.05 && Math.cos(a * 6) > -0.35 && r < 2.6 + Math.cos(a * 6) : r < 1.1 || (r > 1.8 && r < 3.8 && Math.cos(a * 8) > 0.25)) return true;
        for (const [px, py] of [[-5, 4.6], [0, 5.3], [5, 4.6], [-5.6, 0], [5.6, 0], [-5, -4], [5, -4], [-1.9, -5], [1.9, -5]] as const) if (Math.hypot(x - px, y - py) < 0.85) return true;
        return false;
      };
      m.superficie(f, Array.from({ length: cols + 1 }, (_, k) => k / cols), Array.from({ length: filas + 1 }, (_, k) => k / filas), (a, b) => (calado((a + 0.5) / cols, (b + 0.5) / filas) ? -1 : color));
    }
    m.de(0xfff0dc, { brillo: 0.6 }).forma(cano(Array.from({ length: 13 }, (_, i) => [i * 11, cae(i * 11), 0.5, 0.5] as const), undefined, 0.001), 8, 50);
    return m;
  }],
});

/** Lo de cada lugar, en el orden en que va en su hoja. */
export const COSAS = {
  santacruz: { paraba: paraba() },
  lapaz: { roja: cabina(0xf0444f, 0xff7f86), verde: cabina(0x1fc0ae, 0x6fe3d4) },
  uyuni: { flamenco: flamenco() },
  sucre: { pisada: pisada() },
  cusco: { tren: tren() },
  cartagena: { blanco: velero(0xe9503f, 0xfff6ea, 0xffa9d6), rosado: velero(0x2f74d8, 0xff8fc6, 0xfff6ea), gaviota: gaviota() },
  montevideo: { gaviota: gaviota() },
  acolman: { papel: papelPicado([0xff5cb3, 0x22cdbb, 0xfff0dc, 0x7a5cf0, 0xff8b3d], 0), otro: papelPicado([0x22cdbb, 0xff8b3d, 0xff5cb3, 0xfff0dc, 0x7a5cf0], 1), rosada: deFiesta(0xff5cb3, 0x22cdbb, 0x7a5cf0), violeta: deFiesta(0x7a5cf0, 0xff8b3d, 0xff5cb3), verde: deFiesta(0x22cdbb, 0xff5cb3, 0xff8b3d) },
} as const satisfies Record<string, Readonly<Record<string, Cosa>>>;

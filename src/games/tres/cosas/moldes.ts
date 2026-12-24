/**
 * Las cosas de vinilo de los dibujos del blog, con el mismo taller y la misma luz que los premios (`../premios/molde.ts`). Una guía
 * las pone con `<dibujo-cosa cual="lista">` sin dibujar nada. Las que ya existen como premio (un celular, un reloj, un regalo) no se repiten
 * acá: el blog usa la imagen del premio.
 *
 * Al cambiar una, `node scripts/cosas-a-imagen.mjs` rehace su imagen. `docs/blog.md` dice qué hay y cómo se suma otra.
 */
import { LADOS, suave, TAU } from "../gente/malla";
import { aro, C, corrido, cuadro, elipse, ronda, tarjeta, Molde, type Punto } from "../premios/molde";

/** Una hoja con la punta de arriba doblada. */
const hoja = (m: Molde, w: number, h: number, dobla: number): void => {
  m.de(C.crema).placa(ronda([[w, -h + 2], [w, h - dobla], [w - 0.6, h - dobla + 0.8], [w - dobla + 0.8, h - 0.6], [w - dobla, h], [-w + 2, h], [-w, h - 2], [-w, -h + 2], [-w + 2, -h], [w - 2, -h]], 0.72), 1.7, 60, 0.34);
  m.de(C.humo).placa(ronda([[w - 0.3, h - dobla - 0.2], [w - dobla + 1.2, h - dobla + 0.2], [w - dobla + 0.1, h - dobla + 1.2], [w - dobla - 0.2, h - 0.3]], 0.5), 0.8, 26, 0.5, 1.9, 6, w - dobla + 1.6, h - dobla + 1.6);
};

/** Un dedo, una pata o un mango: un tubo de puntas bien redondas. */
const palito = (m: Molde, de: readonly [number, number, number], a: readonly [number, number, number], r: number, fin = r): void => {
  const largo = Math.hypot(a[0] - de[0], a[1] - de[1], a[2] - de[2]), en = (k: number): number => (de[0] + (a[0] - de[0]) * k);
  m.tubo([[...de, r], [en(0.5), (de[1] + a[1]) / 2, (de[2] + a[2]) / 2, (r + fin) / 2], [...a, fin]], 14, 22, 1, Math.min(0.5, ((r + fin) / 2 / largo) * 0.9));
};

/** Una mano abierta de costado, con los dedos juntos y su puño. */
const palma = (m: Molde, puno: number): void => {
  m.de(C.piel).caja([0, 1, 0], [5.6, 7, 2.8], 0.62, 20, 12);
  for (const [x, y, l] of [[-4, 6.6, 7.4], [-1.35, 7.4, 9], [1.35, 7.2, 8.7], [3.9, 6, 7]] as const) palito(m, [x, y - 4, 0], [x * 1.1, y + l, 0.2], 1.65, 1.55);
  palito(m, [4.2, -2.6, 0.8], [8.8, 5, 1.6], 2, 1.75);
  m.de(puno).caja([0, -8, 0], [5.4, 3, 3.6], 0.5, 18, 8);
};

export const COSAS = {
  /** La lista de gente que se baja de otro lado: una hoja con su carita y un renglón por persona. */
  lista(m: Molde) {
    m.grupo(() => {
      hoja(m, 12.6, 16.4, 7.4);
      m.carita(-2.2, 7.6, { k: 1.05 });
      [C.rosa, C.menta, C.naranja].forEach((color, i) => {
        const y = -1.8 - 4.9 * i;
        m.de(color).calco(corrido(elipse(1.75), -7.8, y), 0.9, 16, 2);
        m.de(C.lila).renglon(1.9 - 0.9 * (i % 2), y, 6.2 - 0.9 * (i % 2), 0.95);
      });
    }, 0, 17, 0, [0, 0, -4]);
  },
  /** Una tecla para apretar, como las de la página. */
  boton(m: Molde) {
    m.grupo(() => {
      m.de(C.bordo).placa(tarjeta(18, 10.4, 4.4), 3.4, 40, 0.4, -2.4);
      m.de(C.rosa).placa(tarjeta(18, 10.4, 4.4), 3.2, 40, 0.42, 1.8);
      m.carita(0, 1.4, { k: 1.35, abre: 8 });
    }, 0, 11, 0, [-12, 0, 0]);
  },
  /** La flecha del mouse. */
  flecha(m: Molde) {
    const puntos: readonly Punto[] = [[-9, 15], [-9, -10.6], [-3.2, -5.6], [0.8, -14.6], [5.6, -12.4], [1.8, -3.8], [9.6, -3.4]];
    m.grupo(() => {
      m.de(C.noche).placa(ronda(puntos.map(([x, y]): Punto => [x * 1.16 + 0.1, y * 1.12]), 0.9), 1.9, 84, 0.4, -0.9, 8, -3.4, 0);
      m.de(C.blanco).placa(ronda(puntos.map(([x, y]): Punto => [x * 0.86 - 0.3, y * 0.86 + 0.1]), 0.9), 1.9, 84, 0.4, 1.1, 8, -3.4, 0);
    }, 0, 17, 0);
  },
  /** Una mano que toca, con el dedo para arriba. */
  mano(m: Molde) {
    m.grupo(() => {
      m.de(C.piel).caja([0, 0, 0], [6.6, 6.4, 3.8], 0.6, 22, 12);
      palito(m, [-3.8, 0, 0.8], [-4.1, 16.6, 1], 2.35, 2.15);
      for (const [x, y] of [[-0.2, 5.4], [3, 4.8], [5.7, 3.4]] as const) m.caja([x, y, 2], [1.75, 2.9, 2.9], 0.75, 12, 8);
      palito(m, [-4, -4.6, 2], [-8.8, 3.6, 3], 2.1, 1.9);
      m.de(C.rosa).caja([0, -9.4, 0], [6.8, 3.4, 4.6], 0.5, 20, 9);
    }, 0, 13, 0, [0, 0, 8]);
  },
  /** Para buscar lo que no aparece. */
  lupa(m: Molde) {
    m.de(C.naranja);
    palito(m, [7, -8.6, 0], [15.4, -19, 0], 2.6, 3);
    m.de(C.cielo).placa(elipse(9.6), 1.6, 40, 0.4, 0, 8).de(C.menta).forma(aro([0, 0, 0], 10.4, 2.3), 48, 12);
    m.carita(0, 0.4, { k: 1.2, abre: 7 });
  },
  /** Dos manos que aplauden. */
  aplauso(m: Molde) {
    m.grupo(() => palma(m, C.menta), -5.6, 11.4, -2, [0, 34, -20]);
    m.grupo(() => m.grupo(() => palma(m, C.rosa), 0, 0, 0, [0, 180, 0]), 5.4, 11.6, 3.4, [0, 20, 16]);
    m.de(C.naranja);
    for (const [x, y, dx, dy] of [[-9.6, 27.6, -2.6, 4], [0.2, 31.4, 0, 4.8], [10, 27.4, 2.6, 4]] as const) palito(m, [x, y, 0], [x + dx, y + dy, 0], 1.1, 1.35);
  },
  /** El lugar de alguien que no vino. */
  silla(m: Molde) {
    m.de(C.cacao);
    for (const x of LADOS) for (const z of LADOS) palito(m, [7.4 * x, 13, 6 * z], [8.4 * x, 0, 7 * z], 1.6, 1.45);
    for (const x of LADOS) palito(m, [5.6 * x, 12, -7], [5.6 * x, 20, -8], 1.3);
    m.de(C.naranja).caja([0, 13, 0], [10.4, 2.2, 8.6], 0.36, 28, 10);
    m.grupo(() => {
      m.placa(cuadro(10, 8.8, 0.42), 1.9, 36, 0.42);
      m.carita(0, 0.8, { k: 1.25, boca: 0.2 });
    }, 0, 24.6, -7, [-6, 0, 0]);
  },
  /** Una planilla de la computadora: sus columnas y sus renglones. */
  planilla(m: Molde) {
    m.grupo(() => {
      m.de(C.crema).placa(tarjeta(16, 13.6, 2.4), 1.7, 44, 0.34);
      m.de(C.verde).caja([0, 9.6, 0.5], [16.1, 4.1, 2], 0.24, 36, 10);
      m.carita(0, 10.4, { k: 0.92, boca: -0.3 });
      for (let f = 0; f < 3; f++) [-10.2, 0, 10.2].forEach((x, i) => m.de(i ? C.humo : [C.rosa, C.menta, C.lila][f]!).calco(corrido(tarjeta(3.9, 1.5, 0.9), x, 1.6 - 5 * f), 0.4, 24, 2));
    }, 0, 14.4, 0, [0, 0, 3]);
  },
  /** Una tijera abierta, con sus dos mangos. */
  tijera(m: Molde) {
    for (const l of LADOS) m.grupo(() => {
      m.de(C.humo).placa(ronda([[-2.3, -2], [2.5, -2], [2.2, 9], [0.2, 18.6], [-1.5, 17.4], [-2.4, 8]], 0.45), 1.15, 44, 0.45);
      m.de(l > 0 ? C.rosa : C.menta);
      palito(m, [0, -1, 0], [0.6, -7.4, 0], 2.5, 2.3);
      m.forma(aro([1.5, -12.6, 0], 4.7, 2.05, 2, 5.4), 36, 12);
    }, 0, 19, 1.1 * l, [0, 0, 21 * l]);
    m.de(C.naranja).placa(corrido(elipse(3.5), 0, 19), 1.5, 26, 0.5, 2.5, 8, 0, 19);
  },
  /** Un candado cerrado: lo que ya no se puede cambiar. */
  candado(m: Molde) {
    m.de(C.humo).tubo([[-7.2, 17, -0.4, 2.3], [-7.2, 25, -0.4, 2.3], [-4.9, 30.6, -0.4, 2.3], [0, 33, -0.4, 2.3], [4.9, 30.6, -0.4, 2.3], [7.2, 25, -0.4, 2.3], [7.2, 17, -0.4, 2.3]], 14, 40, 1, 0.02);
    m.de(C.oro).caja([0, 10.6, 0], [13.4, 10.6, 5.4], 0.36, 40, 16);
    m.carita(0, 12.2, { k: 1.4, abre: 7.6 });
  },
  /** Una canica de vidrio, con sus vetas de colores que le dan la vuelta. */
  canica(m: Molde) {
    m.grupo(() => {
      m.de(C.cielo).bola([0, 0, 0], 15, 48, 30);
      // Cada veta es una cinta pegada a la bola: a qué altura va, cuánto mide y desde dónde arranca, en vueltas.
      for (const [color, alto, ancho, desde, vueltas] of [[C.rosa, 0.66, 0.27, -0.34, 0.62], [C.menta, 1.06, 0.17, -0.14, 0.62], [C.oro, -0.6, 0.26, -0.24, 0.66]] as const) {
        m.de(color).forma((u, v) => {
          const lon = TAU * (desde + vueltas * u), lat = alto + 0.34 * (u - 0.5) + (0.03 + ancho * suave(0, 0.5, Math.min(u, 1 - u))) * (v - 0.5);
          return [15.12 * Math.cos(lat) * Math.sin(lon), 15.12 * Math.sin(lat), 15.12 * Math.cos(lat) * Math.cos(lon)];
        }, 60, 4);
      }
    }, 0, 15, 0, [6, 0, -17]);
    m.carita(0, 14.6, { k: 1.4 });
  },
  /** Un papelito doblado por la mitad, como los que van en la bolsa. */
  papelito(m: Molde) {
    m.grupo(() => {
      m.de(C.humo).placa(tarjeta(15, 8.4, 1.5), 1.1, 40, 0.36);
    }, 0, 8.6, -4.6, [16, 0, 0]);
    m.grupo(() => {
      m.de(C.crema).placa(tarjeta(15, 8.4, 1.5), 1.2, 40, 0.36);
      m.de(C.rosa).renglon(0, -5.4, 8.2, 0.9);
      m.carita(0, 1.7, { k: 1.25, abre: 8 });
    }, 0, 8.6, 2, [-16, 0, 0]);
    m.de(C.crema).tubo([[-13.6, 16.6, -1.3, 1.3], [0, 16.7, -1.3, 1.3], [13.6, 16.6, -1.3, 1.3]], 12, 20, 1, 0.05);
  },
} as const satisfies Readonly<Record<string, (m: Molde) => void>>;

export type CosaMoldeada = keyof typeof COSAS;

/** La pieza lista para pintar. Con `duerme`, con los ojos cerrados. */
export function moldear(cual: CosaMoldeada, duerme = false): Molde {
  const m = new Molde(duerme);
  COSAS[cual](m);
  return m;
}

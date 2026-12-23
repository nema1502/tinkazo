/** El estante de la casa: lo que se abraza, lo que se come y lo que queda en la cocina. Y la caja sorpresa, que es la de todo lo demás. */
import { bulto, LADOS, TAU, unidad, type Forma, type P3 } from "../gente/malla";
import { aro, C, corrido, elipse, estrella, ronda, tarjeta, type Molde } from "./molde";

/** Una hoja que sale de `x, z` hacia `lado`, y se abre. */
const hoja = (m: Molde, lado: number, largo: number, ancho: number, afuera: number, y: number): void => {
  const s = Math.sin(lado), c = Math.cos(lado);
  m.tubo([[s, y, c, ancho * 0.5], [s * afuera * 0.45, y + largo * 0.5, c * afuera * 0.45, ancho], [s * afuera, y + largo, c * afuera, ancho * 0.12]], 9, 8, 0.5, 0.05);
};

export const CASA = {
  peluche(m: Molde) {
    m.de(C.cafe).bola([0, 9, 0], [8.4, 8.8, 7], 18, 9);
    for (const l of LADOS) {
      m.de(C.cafe).tubo([[6 * l, 13, 1, 2.6], [10 * l, 9.6, 3, 2.9], [10.4 * l, 6.4, 5, 2.7]], 9, 6).bola([6 * l, 2.8, 4.4], [3.8, 3.2, 5], 12, 7).bola([8.4 * l, 30, -0.6], [3.9, 3.9, 2.8], 12, 7);
      m.de(C.miel).bola([6 * l, 2.9, 8.2], [2.3, 2, 1.7], 9, 5).bola([8.4 * l, 29.8, 1.2], [2.3, 2.3, 1.6], 9, 5);
    }
    m.bola([0, 8.4, 3.6], [5.4, 6, 4.3], 15, 8);
    m.de(C.cafe).bola([0, 23.4, 0], [11.4, 9.8, 9.4], 22, 12);
    m.de(C.miel).bola([0, 20.6, 7], [4.8, 3.7, 4], 16, 8);
    m.de(C.cacao).bola([0, 22.4, 10.6], [1.8, 1.25, 1], 11, 6);
    m.carita(0, 25, { abre: 10.4, boca: 2.6 });
    m.de(C.rosa);
    for (const l of LADOS) m.tubo([[0.4 * l, 14.6, 6.6, 0.8], [3.6 * l, 16, 7, 1.9], [4.6 * l, 13.6, 7, 1.8]], 8, 6, 0.6);
    m.bola([0, 14.6, 7.2], 1.4, 9, 6);
  },
  chocolate(m: Molde) {
    m.grupo(() => {
      m.de(C.cacao).placa(corrido(tarjeta(9.8, 15, 1.8), 0, 17), 2.2, 28, 0.32, 0, 8, 0, 17);
      m.de(C.cafe);
      for (let f = 0; f < 2; f++) for (let i = 0; i < 3; i++) m.caja([-6.1 + 6.1 * i, 28 - 6 * f, 1.6], [2.7, 2.6, 1.7], 0.36, 12, 6);
      // El papel plateado que asoma, en picos, y la faja.
      m.de(C.humo).forma((u, v) => {
        const a = TAU * u, x = 10.5 * Math.sin(a) * (1 + 0.02 * v), z = 3.2 * Math.cos(a);
        return [Math.max(-10.4, Math.min(10.4, x * 1.25)), 16 + (4.6 + 1.1 * Math.sin(a * 12)) * v, z * (1 - 0.1 * v)];
      }, 48, 3);
      m.de(C.rosa).caja([0, 9, 0], [10.9, 9, 3.6], 0.26, 24, 10);
      m.de(C.crema).caja([0, 15.6, 0], [11.1, 1.1, 3.8], 0.26, 24, 5).caja([0, 1.9, 0], [11.1, 0.9, 3.8], 0.26, 24, 5);
      m.carita(0, 10, { k: 1.1 });
    }, 0, 0, 0, [0, 0, -7]);
  },
  torta(m: Molde) {
    m.de(C.mentaClaro).torno([[0.6, 0], [0, 6], [0.4, 15.4], [1.4, 16.4], [1.9, 15.6], [1.6, 0]], 28, 7);
    m.de(C.crema).torno([[1.4, 11.6], [1.8, 12.8], [8, 13], [14, 12.8]], 26, 6);
    m.de(C.rosaClaro).torno([[2, 12.6], [2.2, 13.5], [3.8, 13.5], [4.1, 12.6]], 26, 4);
    // El baño, que chorrea por el borde.
    const BANO = [[-0.1, 12.7], [0, 13.5], [0.35, 13.9], [0.75, 13.5], [1, 11.6], [1.06, 6], [1.06, 0]] as const;
    m.de(C.rosa).forma((u, v) => {
      const a = TAU * u, abajo = 12.6 - 1.7 * Math.sin(a * 8 + 1.2), t = v * 6, i = Math.min(5, Math.floor(t)), f = t - i, h = BANO[i]![0] + (BANO[i + 1]![0] - BANO[i]![0]) * f, r = BANO[i]![1] + (BANO[i + 1]![1] - BANO[i]![1]) * f;
      return [r * Math.sin(a), abajo + (17.2 - abajo) * h, r * Math.cos(a)];
    }, 48, 6);
    for (let i = 0; i < 7; i++) {
      const a = (TAU * i) / 7 + 0.22;
      m.de(i % 2 ? C.crema : C.rojo).bola([9.6 * Math.sin(a), 18.6, 9.6 * Math.cos(a)], 1.9, 9, 6);
    }
    m.de(C.cielo).tubo([[0, 16.6, 0, 1.5], [0, 20.6, 0, 1.5], [0, 24.4, 0, 1.5]], 10, 5, 1, 0.05);
    m.de(C.oro).torno([[24.2, 0], [25, 1.7], [26.4, 2.1], [28.6, 1.2], [30.8, 0]], 12, 8);
    m.carita(0, 8.6);
  },
  canasta(m: Molde) {
    m.de(C.cacao).tubo([[-12, 12, 0, 1.2], [-11, 23, 0, 1.4], [0, 30.6, 0, 1.5], [11, 23, 0, 1.4], [12, 12, 0, 1.2]], 7, 16, 1, 0.03);
    m.de(C.rojo).bola([-6.4, 17, 4], [4.6, 4.4, 4.4], 13, 7);
    m.de(C.naranja).bola([1.8, 17.4, 5], [4.4, 4.2, 4.2], 13, 7);
    m.de(C.verdeClaro).tubo([[6.6, 13, 1, 2.8], [7.4, 19, 1, 3], [8, 23, 1, 1.2]], 10, 7);
    m.de(C.miel).tubo([[-3.4, 12, -2, 3], [-3, 20, -2.4, 3.2], [-1.4, 26, -2.6, 2.4]], 10, 8);
    m.de(C.verde).tubo([[-6.2, 20.6, 4, 0.5], [-5.4, 22.6, 4.2, 0.5]], 5, 3);
    // El tejido: vueltas de mimbre, cada una corrida media trama.
    m.de(C.miel).forma((u, v) => {
      const a = TAU * u, fila = v * 5, r = 8.8 + 4.6 * v ** 0.8 + 0.5 * Math.sin(a * 11 + Math.PI * Math.floor(fila)) * Math.sin(Math.PI * (fila % 1)) + 0.75 * Math.abs(Math.sin(Math.PI * fila));
      return [r * Math.sin(a), 13 * v, r * 0.86 * Math.cos(a)];
    }, 40, 15);
    m.de(C.cafe).forma(aro([0, 13.4, 0], 11.6, 1.5, 1, 13.4), 28, 6);
    m.de(C.crema).grupo(() => { m.placa(elipse(8.2, 5.2), 1.5, 22, 0.7, 0, 6); }, 0, 6.8, 10.8, [18, 0, 0]);
    m.carita(0, 7.9, { abre: 5.8, k: 0.96 });
  },
  libro(m: Molde) {
    m.grupo(() => {
      m.de(C.crema).caja([0.6, 15, 0], [10.8, 14, 3.4], 0.14, 20, 8);
      m.de(C.humo);
      for (const z of [-1.2, 1]) m.caja([0.7, 15, z], [10.95, 14.12, 0.16], 0.14, 14, 4);
      m.de(C.verde).placa(corrido(tarjeta(12, 15.4, 1.8), 0, 15), 1.1, 30, 0.35, 3.9, 7, 0, 15);
      m.placa(corrido(tarjeta(12, 15.4, 1.8), 0, 15), 1.1, 30, 0.35, -3.9, 7, 0, 15);
      m.caja([-11.4, 15, 0], [1.7, 15.3, 4.9], 0.42, 14, 8);
      m.de(C.verdeClaro).calco(corrido(tarjeta(8.2, 2, 0.9), 0.6, 24.6), 0.4, 20, 2);
      m.calco(corrido(tarjeta(5.4, 0.9, 0.8), 0.6, 4.6), 0.35, 18, 1);
      m.de(C.rosa).caja([5.6, 31, 0], [1.6, 3, 0.4], 0.3, 10, 6);
      m.carita(0.6, 15, { k: 1.15 });
    }, 0, 0, 0, [0, 0, -4]);
  },
  planta(m: Molde) {
    m.de(C.verdeClaro);
    for (let i = 0; i < 5; i++) hoja(m, (TAU * i) / 5 + 0.62, 9, 3, 10.4, 14);
    m.de(C.verde);
    for (let i = 0; i < 5; i++) hoja(m, (TAU * i) / 5, 13.4, 3.2, 6.8, 14);
    m.tubo([[0, 14, 0, 1.6], [0.2, 22, 0, 2.6], [0, 30, 0, 0.4]], 9, 8, 0.8, 0.05);
    m.de(C.rosa);
    for (let i = 0; i < 5; i++) m.bola([5.4 + 1.8 * Math.cos((TAU * i) / 5), 24.6 + 1.8 * Math.sin((TAU * i) / 5), 4.6], [1.3, 1.3, 0.9], 8, 5);
    m.de(C.oro).bola([5.4, 24.6, 5], 1.15, 9, 5);
    m.de(C.cacao).caja([0, 13.6, 0], [9, 1, 9], 0.9, 16, 4);
    m.de(C.naranja).torno([[0.6, 0], [0, 6], [0.8, 7.6], [10, 9.6], [10.6, 11], [13.8, 11.4], [14.8, 10.8], [14.4, 9.6], [12.6, 9]], 26, 14);
    m.carita(0, 6.8);
  },
  cafe(m: Molde) {
    m.de(C.cafe).torno([[0.6, 0], [0, 7, 4], [0.8, 10, 6.2], [4, 10.8, 7], [16, 11, 6.6], [23, 10.8, 4], [27, 10.6, 2]], 26, 14);
    m.de(C.cacao).caja([0, 27.6, 0], [11, 2.2, 2.6], 0.3, 20, 8);
    m.de(C.oro);
    for (const l of LADOS) m.caja([11 * l, 27.4, 0], [1, 1.3, 2.9], 0.4, 10, 5);
    m.de(C.crema).calco(corrido(tarjeta(7.8, 9, 3), 0, 12.4), 0.3, 32, 5, 0.5);
    // Un grano, con su raya.
    m.de(C.cacao).grupo(() => { m.bola([0, 0, 0], [2.7, 3.7, 1.3], 16, 8); m.de(C.miel).raya([[-0.3, 3], [0.7, 1], [-0.7, -1], [0.3, -3]], 0.35, 9, 5); }, 0, 7, 8, [0, 0, -34]);
    m.carita(0, 16);
  },
  pelota(m: Molde) {
    m.de(C.crema).bola([0, 0, 0], 16, 30, 18);
    m.de(C.noche);
    // Los doce parches de una pelota, girada para que la carita quede en un gajo claro.
    const f = (1 + Math.sqrt(5)) / 2, frente = unidad([1, 1, 1]), arriba = unidad([-1 - f, 2 - f, 2 * f - 1]), derecha: P3 = [arriba[1] * frente[2] - arriba[2] * frente[1], arriba[2] * frente[0] - arriba[0] * frente[2], arriba[0] * frente[1] - arriba[1] * frente[0]], por = (a: P3, b: P3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    for (const a of LADOS) for (const b of LADOS) for (let e = 0; e < 3; e++) {
      const p: P3 = [0, 0, 0];
      p[e] = a;
      p[(e + 1) % 3] = b * f;
      const n = unidad([por(p, derecha), por(p, arriba), por(p, frente)]), lado = unidad(Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [n[2], 0, -n[0]]), otro: P3 = [n[1] * lado[2] - n[2] * lado[1], n[2] * lado[0] - n[0] * lado[2], n[0] * lado[1] - n[1] * lado[0]];
      const parche: Forma = (u, v) => {
        const g = TAU * u, r = (1 - v) * 0.31 * (1 + 0.06 * Math.cos(5 * g)), q = unidad([0, 1, 2].map((i) => n[i]! + r * (lado[i]! * Math.cos(g) + otro[i]! * Math.sin(g))) as P3), alto = 16.05 + 0.5 * Math.sqrt(1 - (1 - v) ** 2);
        return [q[0] * alto, q[1] * alto, q[2] * alto];
      };
      m.forma(parche, 15, 3);
    }
    m.carita(0, 1.4, { abre: 6.4 });
  },
  colores(m: Molde) {
    ([[C.rosa, 3], [C.naranja, 0], [C.menta, 4.4], [C.violeta, 1], [C.rojo, 2.6]] as const).forEach(([c, sube], i) => {
      const x = -10.4 + 5.2 * i, z = i % 2 ? -1 : 1, en = (hace: () => void): Molde => m.grupo(hace, x, sube, z);
      en(() => { m.de(c).torno([[10, 2.5], [21, 2.5], [21.4, 2.3]], 10, 3); });
      en(() => { m.de(C.crema).torno([[21, 2.45], [25.4, 1]], 10, 2); });
      en(() => { m.de(c).torno([[25.2, 1.05], [27, 0.45], [27.4, 0]], 8, 3); });
    });
    m.de(C.cielo).caja([0, 8.4, 0], [14.6, 8.4, 5.4], 0.24, 26, 12, 0.3);
    m.de(C.mar).caja([0, 15.6, 0], [14.9, 1.2, 5.7], 0.24, 26, 5, 0.3);
    m.de(C.crema).caja([0, 2.8, 0], [14.8, 1.2, 5.6], 0.24, 26, 5, 0.3);
    m.carita(0, 10, { k: 1.15 });
  },
  perfume(m: Molde) {
    m.de(C.rosa).tubo([[0, 25, 0, 0.8], [-5, 26.4, 0, 0.8], [-9, 25.6, 0, 0.8]], 7, 8);
    m.bola([-12, 24, 0], [3.9, 3.5, 3.5], 15, 8);
    m.de(C.oro).torno([[17.4, 4.6], [18, 5.2], [20.4, 5.2], [21, 4], [23, 3.4], [27, 3.4], [28, 2.6], [28.2, 0]], 20, 14).caja([4.4, 25.2, 0], [2.2, 1.2, 1.2], 0.6, 10, 6);
    m.de(C.rosaClaro).caja([0, 9.2, 0], [12, 9.2, 7.2], 0.38, 26, 13, 0.46);
    m.de(C.crema).calco(corrido(tarjeta(8.6, 6, 2.6), 0, 9), 0.3, 30, 3);
    m.de(C.lila);
    for (const [x, y, r] of [[9.4, 28, 1.1], [12, 25.2, 1.35], [13, 29.4, 0.9]] as const) m.bola([x, y, 0], r, 9, 6);
    m.carita(0, 10.2, { k: 1.1 });
  },
  manta(m: Molde) {
    // Un aguayo doblado: sus franjas de colores, el doblez y los flecos.
    const COLORES = [C.rosa, C.oro, C.menta, C.violeta, C.violeta, C.violeta, C.naranja, C.crema, C.rosa, C.menta], ALTOS = [0, 3, 4.2, 7, 11, 15, 18.6, 21, 22.4, 24.4, 26], tintas = COLORES.map((c) => m.de(c).tinta);
    const tela = (ancho: number, fondo: number, z: number): Forma => (u, v) => {
      const p = bulto([0, 13, z], [ancho, 13, fondo], 0.24, 0.3)(u, 0.5), y = 26 * v, k = Math.min(1, Math.max(0, Math.min(y, 26 - y)) / 2.4), r = Math.sqrt(1 - (1 - k) ** 2) * 0.12 + 0.88;
      return [p[0] * r, y, z + (p[2] - z) * (r - (k < 1 ? (1 - k) * 0.5 : 0))];
    };
    m.superficie(tela(16.4, 5.4, 0), 28, ALTOS.map((y) => y / 26), (_c, f) => tintas[f]!);
    m.de(C.rosa).caja([0, 25.2, 0], [15, 0.9, 3.4], 0.4, 20, 4);
    // La guarda de rombos, sobre las franjas finas.
    for (let i = -3; i <= 3; i++) {
      m.de(i % 2 ? C.crema : C.oro).calco(corrido(elipse(1.3, 1), 4.2 * i, 5.6), 0.35, 4, 1);
      m.de(i % 2 ? C.oro : C.crema).calco(corrido(elipse(1.4, 1), 4.2 * i, 19.8), 0.35, 4, 1);
    }
    for (let i = -5; i <= 5; i++) m.de([C.rosa, C.oro, C.menta, C.naranja][(i + 8) % 4]!).tubo([[2.75 * i, 1, 3, 0.8], [2.85 * i, -1.6, 3.6, 0.95], [2.95 * i, -3.6, 3.8, 0.6]], 6, 4);
    m.carita(0, 13, { k: 1.15 });
  },
  ollas(m: Molde) {
    m.de(C.noche);
    for (const l of LADOS) m.tubo([[12 * l, 13.6, 2.4, 1.2], [17 * l, 13.8, 2.2, 1.35], [17 * l, 13.8, -2.2, 1.35], [12 * l, 13.6, -2.4, 1.2]], 8, 12, 1, 0.04);
    m.de(C.rojo).torno([[0.8, 0], [0, 8], [0.8, 11], [4, 12.8], [15, 13], [16, 12.6]], 28, 12);
    m.de(C.humo).forma(aro([0, 16.2, 0], 12.9, 0.85, 1), 28, 6);
    m.de(C.rojo).torno([[16.4, 12.6], [17.4, 12.2], [20.4, 8.6], [22, 4], [22.4, 0]], 26, 8);
    m.de(C.noche).torno([[21.6, 1.6], [23, 1.5], [24, 3], [25.8, 3], [26.8, 1.8], [27, 0]], 16, 9);
    m.carita(0, 9.4, { k: 1.15 });
  },
  licuadora(m: Molde) {
    m.de(C.humo).torno([[0.4, 0], [0, 8], [0.8, 9.8], [2, 10], [8, 8], [9.4, 7]], 24, 9);
    m.de(C.rosa).tubo([[7.4, 25.6, 0, 1.3], [13, 25, 0, 1.5], [13, 16, 0, 1.5], [6.6, 13.4, 0, 1.3]], 9, 16, 1, 0.03);
    m.de(C.rosaClaro).torno([[8.8, 6], [9.4, 6.8], [12, 7], [26, 9], [27.4, 9]], 24, 8);
    m.de(C.violeta).torno([[26.6, 8.8], [27, 9.6], [29, 9.6], [30, 8], [30.2, 3], [32, 3], [32.8, 2.2], [33, 0]], 22, 14);
    m.de(C.naranja).calco(corrido(elipse(2), 0, 4.6), 1.2, 14, 3);
    m.de(C.blanco);
    for (let i = 0; i < 3; i++) m.calco(corrido(tarjeta(0.9, 0.4, 0.4), -5.6 - 0.35 * i, 14.6 + 3.6 * i), 0.2, 10, 1, 0.2);
    m.carita(0, 19.4, { k: 0.95, abre: 6.4 });
  },
  zapas(m: Molde) {
    m.de(C.menta).placa(ronda([[17, 3], [16.4, 5.6], [0, 5.6], [-14.6, 5.6], [-15.4, 2.8], [-14, 0.6], [0, 0.4], [14.4, 0.6]]), 6.4, 36, 0.42, 0, 8, 0, 3);
    m.de(C.crema).placa(ronda([[16.4, 6], [15.4, 9.6], [9.4, 12.4], [4, 16.4], [0.6, 20.6], [-3, 20.4], [-8, 18.8], [-12.4, 20.4], [-14.4, 17], [-14.2, 10], [-14.4, 5], [0, 4.4], [14, 4.4]]), 5.6, 52, 0.62, 0, 10, -2, 9.4);
    m.de(C.noche).caja([-6, 19, 0], [6, 1.4, 3], 0.9, 16, 6);
    m.de(C.rosa).placa(ronda([[-11.6, 5.4], [-11, 12], [-11.6, 19], [-14.2, 19.4], [-14.9, 12], [-14.9, 5.6]]), 4.4, 24, 0.6, 0, 6, -13, 12);
    m.placa(ronda([[2.6, 22.6], [0, 23.4], [-1.6, 21], [-0.6, 17], [2.6, 17]]), 3, 20, 0.7, 0, 6, 0.6, 20);
    // La puntera y los cordones.
    m.de(C.rosaClaro).caja([12, 7.4, 0], [5.2, 3.5, 5.9], 0.8, 18, 9);
    m.de(C.violeta);
    for (let i = 0; i < 3; i++) m.tubo([[2 + 2.7 * i, 18.6 - 2.7 * i, -4, 0.75], [2.9 + 2.7 * i, 19.4 - 2.7 * i, 0, 0.85], [2 + 2.7 * i, 18 - 2.7 * i, 4.4, 0.75]], 7, 7);
    m.carita(-3.4, 12.8, { k: 1.1 });
  },
  bici(m: Molde) {
    for (const x of [-11.4, 11.4]) {
      m.de(C.noche).forma(aro([x, 8, 0], 6.8, 1.6), 24, 7);
      m.de(C.crema).placa(corrido(elipse(6), x, 8), 0.9, 20, 0.5, 0, 6, x, 8);
      m.de(C.humo);
      for (let i = 0; i < 4; i++) m.raya([1, -1].map((s) => [x + s * 5.5 * Math.cos(i * 0.785), 8 + s * 5.5 * Math.sin(i * 0.785)] as const), 0.35, 2, 4);
      m.de(C.menta).bola([x, 8, 0], [1.9, 1.9, 2], 11, 6);
    }
    m.de(C.rosa);
    const cano = (a: number, b: number, c: number, d: number, r = 1.35): Molde => m.tubo([[a, b, 0, r], [(a + c) / 2, (b + d) / 2, 0, r], [c, d, 0, r]], 8, 7, 1, 0.1);
    cano(-11.4, 8, -1, 5.6);
    cano(-11.4, 8, -6, 19);
    cano(-6, 17, -7.2, 24);
    cano(11.4, 8, 6.2, 25, 1.5);
    m.placa(ronda([[8.4, 18.4], [0.6, 19.4], [-6.6, 18.4], [-6, 13.6], [-1, 5.4], [1.4, 6], [7.6, 14]]), 2.6, 32, 0.6, 0.4, 8, 0.4, 13.6);
    m.de(C.noche).caja([-7.4, 23.2, 0], [4.6, 1.7, 2.8], 0.6, 14, 8);
    m.tubo([[6.4, 23.6, 0, 1.2], [8.8, 25.6, 0, 1.3], [11.8, 24.8, 0, 1.6], [13.4, 22.2, 0, 1.5]], 8, 9);
    m.carita(0.6, 15.9, { k: 0.92, abre: 5.4 });
  },
  sorpresa(m: Molde) {
    m.de(C.violeta).caja([0, 9.6, 0], [12.4, 9.6, 10.8], 0.22, 22, 10);
    m.de(C.lila).caja([0, 19.6, 0], [13.8, 3, 12.2], 0.28, 22, 8);
    m.de(C.rosa).caja([0, 9.8, 0], [2.5, 10, 11.3], 0.22, 14, 8).caja([0, 19.7, 0], [2.7, 3.2, 12.7], 0.26, 14, 8).caja([0, 19.7, 0], [14.3, 3.2, 2.5], 0.26, 14, 8);
    for (const l of LADOS) m.tubo([[0.6 * l, 23, 0, 1], [5 * l, 28, 0.4, 2.2], [9.6 * l, 27.4, 0.8, 2.5], [8 * l, 23.6, 0.8, 2.1], [0.8 * l, 23, 0.6, 1]], 10, 14, 0.62);
    m.bola([0, 23.6, 0.6], [2.4, 2.1, 2.2], 12, 7);
    m.de(C.oro);
    for (const [x, y] of [[-8.2, 4.6], [8.4, 14.6]] as const) m.calco(corrido(estrella(1.7, 4, 0.4), x, y), 0.4, 16, 1);
    m.carita(0, 10.4, { abre: 11.4, k: 1.1 });
  },
};

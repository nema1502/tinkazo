/** Los estantes de la plata y de la tecno. Ninguna cosa lleva la marca de nadie. */
import { LADOS, TAU, type Forma } from "../gente/malla";
import { aro, C, corazon, corrido, cuadro, elipse, ronda, tarjeta, type Molde } from "./molde";

/** El signo de dólar, en relieve. */
const signo = (m: Molde, x: number, y: number, k: number, r: number, cols = 7): void => {
  m.raya([[x, y + 7.2 * k], [x, y], [x, y - 7.2 * k]], r * 0.8, 6, 6, 0.2);
  m.raya(([[3.6, 3], [2, 4.9], [-1.4, 5], [-3.6, 3.2], [-2.2, 0.9], [2.2, -0.9], [3.6, -3.2], [1.4, -5], [-2, -4.9], [-3.6, -3]] as const).map(([a, b]) => [x + a * k, y + b * k]), r, 26, cols, 0.45);
};

/** La llama de Tinkazo en relieve, para el reverso de la moneda. */
const llama = (m: Molde): void => {
  m.de(C.crema);
  for (const l of LADOS) m.tubo([[3.6 * l, 5, 3, 1.7], [4.8 * l, 9.4, 3.4, 1.9], [4 * l, 13, 3.4, 0.7]], 8, 6, 0.6);
  m.bola([0, 0, 3.4], [7.2, 7.4, 3.2], 18, 8);
  for (const [x, y, r] of [[0, 7, 2.9], [-3.6, 6, 2.5], [3.6, 6, 2.5], [-6.6, -1.8, 2.6], [6.6, -1.8, 2.6]] as const) m.bola([x, y, 4], r, 9, 5);
  m.de(C.durazno).bola([0, -3.4, 5.6], [4.4, 3.4, 2.6], 12, 6);
  m.de(C.tinta).bola([0, -1.9, 8], [1.2, 0.7, 0.6], 8, 5);
  m.de(C.rosa);
  for (const l of LADOS) m.bola([7.4 * l, 4, 4.4], 1.6, 9, 6);
  m.carita(0, 1.6, { abre: 8, boca: 2.2, k: 0.9, rubor: null });
};

const usdc = (m: Molde): void => {
  m.de(C.oro).forma(aro([0, 0, 0], 15.2, 2.5), 32, 7);
  m.de(C.mentaClaro).placa(elipse(15), 3.3, 28, 0.3, 0, 6);
  m.de(C.oro);
  signo(m, 0, 4, 0.98, 1.5, 6);
  m.carita(0, -5.6, { abre: 11.4, boca: -0.4 });
  // La otra cara, que se moldea de frente y se da vuelta.
  m.grupo(() => llama(m), 0, 0, 0, [0, 180, 0]);
};

export const PLATA = {
  usdc,
  reverso(m: Molde) {
    m.grupo(() => usdc(m), 0, 0, 0, [0, 180, 0]);
  },
  vale(m: Molde) {
    m.de(C.menta).placa(tarjeta(17, 10.8, 3), 1.5, 36, 0.35, -0.8);
    m.de(C.crema).placa(tarjeta(15.8, 9.5, 2.4), 1.7, 36, 0.3, 0);
    m.de(C.rosa).caja([-8, 0, 0], [1.5, 10.9, 2.4], 0.25, 14, 8).caja([0, 2.6, 0], [17.1, 1.3, 2.3], 0.25, 14, 8);
    for (const l of LADOS) m.tubo([[-8, 2.6, 2.4, 0.9], [-8 + 3.6 * l, 6.4, 3, 1.8], [-8 + 6 * l, 4.4, 3.2, 1.9], [-8 + 3.6 * l, 2, 3, 1.4], [-8, 2.4, 2.6, 0.8]], 9, 12, 0.7);
    m.bola([-8, 2.7, 3.2], [1.9, 1.8, 1.5], 12, 6);
    m.carita(4.6, -3.4, { k: 0.98 });
  },
  descuento(m: Molde) {
    m.grupo(() => {
      m.de(C.crema).tubo([[0, 25.4, 1.6, 0.6], [1.6, 30, 0.6, 0.6], [6.4, 32, 0, 0.6], [9.6, 28.6, 0, 0.6]], 6, 14);
      m.de(C.rosa).placa(ronda([[11, 1.4], [11.4, 10], [11, 18.4], [9.4, 21], [3.6, 28], [0, 29.4], [-3.6, 28], [-9.4, 21], [-11, 18.4], [-11.4, 10], [-11, 1.4], [-9.4, 0], [0, -0.2], [9.4, 0]]), 3, 42, 0.45, 0, 8, 0, 13);
      m.de(C.crema).forma(aro([0, 24.8, 2.4], 2.1, 0.8), 18, 6);
      m.de(C.noche).calco(corrido(elipse(1.7), 0, 24.8), 0.05, 14, 1);
      m.de(C.crema).raya([[-4.4, 1.8], [0, 5.8], [4.4, 9.8]], 0.95, 5, 7, 0.4);
      for (const l of LADOS) m.forma(aro([4.6 * l, 5.8 - 2.6 * l, 3], 1.5, 0.85), 14, 6);
      m.carita(0, 17.4);
    }, 0, 0, 0, [0, 0, 8]);
  },
  efectivo(m: Molde) {
    const billete = (x: number, y: number, z: number, giro: number, luz: boolean): void => void m.grupo(() => {
      m.de(luz ? C.verdeClaro : C.verde).placa(tarjeta(16.6, 9, 2), 1.4, 32, 0.35, 0, 6);
      if (luz) m.de(C.verde).placa(tarjeta(15, 7.4, 1.4), 1.5, 32, 0.25, 0.15, 6);
    }, x, y, z, [0, 0, giro]);
    billete(5.4, 9.4, -5, 15, false);
    billete(2.6, 5, -2.6, 7, true);
    billete(0, 0, 0, 0, true);
    m.de(C.crema).calco(corrido(elipse(5.8), -7.8, 0), 0.5, 24, 2);
    m.de(C.verde);
    signo(m, -7.8, 0, 0.62, 1.05);
    m.carita(6.6, 1.2);
  },
};

const PANTALLA = C.cielo;

export const TECNO = {
  auris(m: Molde) {
    m.de(C.crema).caja([0, 11, 0], [9.4, 10, 8], 0.75, 22, 12);
    const arco = (R: number, alto: number, r: number, hondo: number, a0: number): Forma => (u, v) => {
      const a = (TAU / 2) * (a0 + (1 - 2 * a0) * v), g = TAU * u;
      return [-(R - r * Math.sin(g)) * Math.cos(a), 13.4 + (alto - r * Math.sin(g)) * Math.sin(a), hondo * Math.cos(g)];
    };
    m.de(C.violeta).forma(arco(13, 16.4, 1.9, 2.8, 0), 12, 24);
    m.de(C.lila).forma(arco(12, 15, 1.2, 3.1, 0.22), 10, 14);
    for (const l of LADOS) {
      m.de(C.rosaClaro).caja([10.4 * l, 11.4, 0], [2.4, 6.6, 6], 0.7, 14, 8);
      m.de(C.rosa).caja([13.8 * l, 11.4, 0], [3, 7.1, 6.5], 0.6, 18, 10);
    }
    m.carita(0, 12, { abre: 7, k: 1.05 });
  },
  parlante(m: Molde) {
    m.de(C.violeta).caja([0, 16, 0], [10.6, 16, 8], 0.34, 24, 14, 0.42);
    m.de(C.humo).forma(aro([0, 9.4, 7.8], 6.6, 1.1), 26, 7);
    m.de(C.noche).calco(corrido(elipse(6.2), 0, 9.4), 0.1, 22, 2);
    m.de(C.rosaClaro).forma(aro([0, 9.4, 7.9], 4.4, 0.7), 22, 6);
    m.de(C.rosa).bola([0, 9.4, 8.2], [2.7, 2.7, 1.8], 16, 7);
    m.de(C.naranja);
    for (const l of LADOS) m.calco(corrido(elipse(0.9), 6.9 * l, 28.6), 0.7, 10);
    m.de(C.noche);
    for (const l of LADOS) m.caja([6 * l, 0, 2], [2, 1, 3], 0.6, 10, 5);
    m.carita(0, 22.8, { k: 1.05 });
  },
  cargador(m: Molde) {
    m.de(C.rosa).tubo([[4, 28, 0, 1.1], [4, 33, 0, 1.2], [10.6, 34, 0, 1.2], [13.4, 28, 0, 1.2], [12.8, 22, 0.6, 1.2]], 8, 16, 1, 0.03);
    m.de(C.humo).caja([4, 30, 0], [2, 1.6, 1.5], 0.4, 10, 6).caja([12.8, 20.6, 0.6], [1.9, 2.4, 1.4], 0.4, 10, 6);
    m.de(C.verde).placa(corrido(tarjeta(9.6, 14.6, 4), 0, 14.6), 5, 36, 0.4, 0, 10, 0, 14.6);
    m.de(C.verdeClaro).calco(corrido(tarjeta(7, 11.8, 3), 0, 14.6), 0.1, 32, 4, 0.35);
    m.de(C.crema).calco(corrido(ronda([[1.6, 5.8], [-1.4, 5.4], [-3.8, -0.8], [-0.7, -0.8], [-1.6, -5.8], [3.8, 1], [0.8, 1.2]], 0.85), 0, 8.4), 0.9, 35, 2, 0.25);
    m.de(C.verde);
    for (let i = 0; i < 3; i++) m.calco(corrido(elipse(0.75), -2.4 + 2.4 * i, 24.4), 0.4, 9, 1, 0.2);
    m.carita(0, 19);
  },
  reloj(m: Molde) {
    for (const l of LADOS) {
      m.de(C.rosa).tubo([[0, 17 + 8 * l, -1, 6.4], [0, 17 + 12.4 * l, -1.6, 6], [0, 17 + 16.8 * l, -4, 5.2]], 14, 7, 0.34, 0.12);
      m.de(C.rosaClaro).calco(corrido(elipse(0.9), 0, 17 + 13.6 * l), 0.2, 10, 1);
    }
    m.de(C.crema).placa(corrido(tarjeta(10.8, 11, 5), 0, 17), 4, 34, 0.42, 0, 10, 0, 17);
    m.de(C.humo).caja([11.6, 17, 0], [1.5, 2.4, 1.8], 0.5, 12, 6);
    m.de(C.noche).calco(corrido(tarjeta(8.8, 9, 3.6), 0, 17), 0.3, 30, 3);
    m.de(C.mentaClaro).calco(corrido(tarjeta(7.9, 8.1, 3), 0, 17), 0.15, 30, 3, 0.2);
    m.carita(0, 18.4, { k: 1.05 });
  },
  celular(m: Molde) {
    m.de(C.noche).placa(corrido(tarjeta(9.4, 16.6, 3.6), 0, 16.6), 2.4, 36, 0.35, 0, 10, 0, 16.6);
    m.de(C.lila).placa(corrido(tarjeta(9.7, 16.9, 3.8), 0, 16.6), 1.6, 36, 0.4, -1, 8, 0, 16.6);
    m.de(PANTALLA).calco(corrido(tarjeta(8, 14.4, 2.4), 0, 16.6), 0.05, 32, 3, 0.15);
    m.de(C.noche).calco(corrido(tarjeta(2.4, 0.7, 0.6), 0, 29.2), 0.1, 14, 1);
    ([C.rosa, C.naranja, C.verde] as const).forEach((c, i) => m.de(c).calco(corrido(cuadro(1.75, 1.75, 0.5), -4.9 + 4.9 * i, 6), 0.55, 16));
    m.de(C.blanco).calco(corrido(tarjeta(6.6, 1.1, 1), 0, 11), 0.2, 20, 1);
    m.carita(0, 20.8, { k: 1.1 });
  },
  laptop(m: Molde) {
    m.de(C.humo).caja([0, 1.5, 3], [17, 1.5, 10.6], 0.24, 24, 8);
    m.de(C.noche).caja([0, 2.9, 1.4], [14.4, 0.35, 5.6], 0.2, 16, 4);
    m.de(C.crema);
    for (let f = 0; f < 3; f++) for (let i = 0; i < 6; i++) m.caja([-11.6 + 4.64 * i, 3.4, -2.2 + 3.5 * f], [1.9, 0.55, 1.35], 0.35, 8, 3);
    m.de(C.lila).caja([0, 3, 10.4], [4, 0.25, 2.1], 0.3, 12, 4);
    m.grupo(() => {
      m.de(C.humo).placa(corrido(tarjeta(15.8, 11.2, 2.4), 0, 11.2), 1.3, 32, 0.35, 0, 8, 0, 11.2);
      m.de(C.noche).calco(corrido(tarjeta(14.4, 9.8, 1.6), 0, 11.4), 0.03, 28, 3, 0.12);
      m.de(PANTALLA).calco(corrido(tarjeta(13.4, 8.8, 1.4), 0, 11.4), 0.03, 28, 3, 0.18);
      m.carita(0, 13, { k: 1.3 });
    }, 0, 2, -7.4, [-13, 0, 0]);
  },
  tele(m: Molde) {
    for (const l of LADOS) {
      m.de(C.humo).tubo([[1.4 * l, 25, 0, 0.7], [4 * l, 29.6, 0, 0.7], [6.8 * l, 33.4, 0, 0.7]], 7, 5);
      m.de(C.rojo).bola([7 * l, 33.8, 0], 1.5, 9, 6);
      m.de(C.noche).tubo([[9 * l, 3.6, 2, 1.5], [11 * l, 0.4, 3, 1.2]], 8, 4);
    }
    m.de(C.violeta).caja([0, 14, 0], [16.6, 11.4, 7.4], 0.3, 28, 12, 0.36);
    m.de(C.crema).calco(corrido(tarjeta(11, 8.8, 3.6), -3.4, 14), 0.7, 32, 3);
    m.de(PANTALLA).calco(corrido(tarjeta(9.6, 7.4, 3), -3.4, 14), 0.5, 32, 3, 0.2);
    m.de(C.naranja).calco(corrido(elipse(1.8), 11.6, 18.4), 1.4, 14, 3);
    m.de(C.rosaClaro).calco(corrido(elipse(1.8), 11.6, 13.4), 1.4, 14, 3);
    m.de(C.lila);
    for (let i = 0; i < 3; i++) m.renglon(11.6, 9.6 - 1.7 * i, 1.9, 0.5);
    m.carita(-3.4, 15.2, { k: 1.15 });
  },
  consola(m: Molde) {
    m.de(C.menta).placa(ronda([[16.6, 1], [15.4, 7], [10, 9.6], [4, 8.4], [-4, 8.4], [-10, 9.6], [-15.4, 7], [-16.6, 1], [-16.8, -6], [-13.6, -10], [-9.6, -7.6], [-6, -4], [0, -3.6], [6, -4], [9.6, -7.6], [13.6, -10], [16.8, -6]]), 5, 51, 0.62, 0, 10, 0, 1.4);
    m.de(C.crema).caja([-10.6, 3.2, 4.2], [3.5, 1.2, 1.5], 0.35, 14, 6).caja([-10.6, 3.2, 4.2], [1.2, 3.5, 1.5], 0.35, 14, 6);
    ([[C.rosa, 0, 2.5], [C.naranja, 2.5, 0], [C.oro, 0, -2.5], [C.lila, -2.5, 0]] as const).forEach(([c, x, y]) => m.de(c).bola([10.6 + x, 3.2 + y, 4.6], [1.45, 1.45, 1.3], 11, 6));
    m.de(C.noche);
    for (const l of LADOS) m.bola([5.6 * l, -2.4, 4.2], [2.2, 2.2, 1.6], 13, 6);
    for (const l of LADOS) m.caja([10.4 * l, 9.4, -1], [4, 1.5, 2.4], 0.5, 12, 6);
    m.carita(0, 4.6, { k: 0.95, abre: 6.4 });
  },
  camara(m: Molde) {
    m.de(C.noche).caja([0, 20.6, -0.6], [5.6, 3.4, 5], 0.36, 18, 8);
    m.de(C.rojo).caja([-10.4, 20, 0], [2.6, 2, 2.4], 0.6, 12, 6);
    m.de(C.lila).caja([0, 9.8, 0], [16, 9.8, 6.4], 0.3, 26, 12, 0.36);
    m.de(C.violeta).caja([0, 7, 0], [16.4, 4.2, 6.8], 0.2, 26, 6, 0.36);
    m.de(C.crema).calco(corrido(tarjeta(2.6, 1.5, 0.6), 11.2, 15.6), 0.6, 16);
    m.de(C.humo).forma(aro([0, 9.6, 6.6], 8, 1.7), 28, 8);
    m.de(C.noche).forma(aro([0, 9.6, 7.8], 6.8, 0.9), 26, 6);
    m.de(PANTALLA).bola([0, 9.6, 6.4], [6.8, 6.8, 2.4], 22, 10);
    m.carita(0, 10.6, { abre: 6.4, rubor: null });
    m.de(C.rosa).calco(corrido(corazon(1.3), -12.4, 15), 0.5, 20);
  },
};

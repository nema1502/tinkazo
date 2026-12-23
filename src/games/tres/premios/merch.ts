/** El estante de la merch: lo que se lleva puesto y lo que queda en el escritorio. */
import { LADOS, TAU, type Forma } from "../gente/malla";
import { almohada, aro, C, corazon, corrido, cuadro, doblada, elipse, estrella, ronda, tarjeta, type Molde } from "./molde";

/** El borde de una media tendida: la caña, el talón y el pie largo hacia la derecha. */
const PIE = ronda([[-6, 26], [-6, 17], [-6.4, 8], [-5.6, 1.6], [0, 0], [8, 0], [15, 0.4], [18.4, 4.6], [16, 9.2], [9.6, 10.6], [6.4, 14], [6, 20], [6, 26]], 0.15);
/** Una media, con la caña a rayas y el talón y la punta de otro color. */
const media = (m: Molde, tela: number, vivo: number): void => {
  m.de(tela).placa(PIE, 4.6, 36, 0.55, 0, 6, -0.6, 6);
  m.de(vivo).placa(ronda([[12, 0], [15.4, 0.1], [18.9, 4.7], [16.4, 9.6], [12.4, 10.4], [13.6, 5]], 0.1), 4.9, 18, 0.6, 0, 6, 15.4, 5);
  m.placa(ronda([[-6.8, 9], [-6.2, 1.4], [-1, -0.4], [1, 0], [-1.4, 5]], 0.1), 4.7, 14, 0.6, 0, 6, -4, 3.4);
  for (const y of [18.6, 21.8]) m.placa(corrido(tarjeta(6.3, 1.05, 0.8), 0, y), 5.2, 16, 0.5, 0, 6, 0, y);
  m.de(C.crema).placa(corrido(tarjeta(7, 2.7, 1.8), 0, 26.6), 5.8, 20, 0.5, 0, 6, 0, 26.6);
};

export const MERCH = {
  polera(m: Molde) {
    m.de(C.rosa).caja([0, 12.4, 0], [10.4, 12.4, 5.8], 0.42, 24, 12, 0.6);
    for (const l of LADOS) {
      m.de(C.rosa).tubo([[6 * l, 20.4, 0, 4.2], [10.6 * l, 19.4, 0, 4.8], [13.6 * l, 15.4, 0, 4.9], [14.6 * l, 12.6, 0, 4.9]], 14, 8, 0.86, 0.02);
      m.de(C.rosaClaro).tubo([[13.6 * l, 14.4, 0, 5.1], [14.4 * l, 12.9, 0, 5.25], [15 * l, 11.6, 0, 5.1]], 14, 4, 0.88, 0.04);
    }
    m.de(C.rosaClaro).forma(aro([0, 24.2, 0.2], 3.7, 1.2, 1, 5.2), 20, 7);
    m.de(C.noche).caja([0, 24.3, 0.2], [4.6, 0.5, 3.2], 0.8, 14, 4);
    m.de(C.crema).calco(corrido(corazon(2.2), 0, 5.6), 0.7, 26, 2);
    m.carita(0, 14.6, { k: 1.08 });
  },
  stickers(m: Molde) {
    // Una hoja con la esquina de abajo despegada.
    const hoja: Forma = doblada(almohada(tarjeta(13.4, 15, 2.4), 0.75, 0.3), ([x, y, z]) => {
      const k = Math.max(0, x - y - 14);
      return [x - 0.02 * k * k, y + 0.02 * k * k, z + 0.055 * k * k];
    });
    m.de(C.crema).forma(hoja, 40, 10);
    m.de(C.lila).forma(doblada(hoja, ([x, y, z]) => [x * 0.985, y * 0.985, z - 1.4]), 40, 8);
    m.de(C.mentaClaro).calco(corrido(elipse(3.5), -8, 9.8), 0.9, 20);
    m.de(C.rosa).calco(corrido(corazon(3.9), 7.2, 9.2), 1, 32, 3);
    m.de(C.violeta).calco(corrido(estrella(3, 4, 0.4), -9, -10.8), 0.7, 24);
    m.de(C.naranja).placa(corrido(estrella(11.8, 5, 0.62), -0.4, -1.4), 2.2, 40, 0.75, 1.6, 8, -0.4, -1.4);
    m.carita(-0.4, -0.4);
  },
  taza(m: Molde) {
    m.de(C.naranja).torno([[2.2, 0], [0.4, 6], [0.8, 9.4], [3.4, 10.6], [12, 11], [20.6, 11], [21.9, 10.6], [21.7, 9.6], [18.6, 9.3]], 28, 18);
    m.de(C.cacao).caja([0, 18.6, 0], [9.5, 0.8, 9.5], 1, 20, 4);
    m.de(C.naranja).tubo([[9.4, 17.6, 0, 1.9], [15, 18.4, 0, 2.1], [18.4, 13.4, 0, 2.2], [15.6, 7.4, 0, 2.1], [9.6, 6.6, 0, 1.9]], 12, 18, 1, 0.04);
    m.de(C.crema).torno([[2.4, 10.3], [2.9, 11.15], [4.9, 11.35], [5.4, 10.6]], 28, 5);
    m.de(C.blanco);
    for (const [x, y] of [[-3.4, 0], [3.2, 1.4]] as const) m.tubo([[x, 20 + y, 0, 0.8], [x + 1.6, 22.6 + y, 0, 1.25], [x - 0.8, 25 + y, 0, 1.15], [x + 0.8, 27.6 + y, 0, 0.5]], 7, 10);
    m.carita(0, 14.2, { k: 1.05 });
  },
  termo(m: Molde) {
    m.de(C.menta).torno([[1.4, 0], [0.2, 5], [0.9, 7.8], [3, 8.6], [14, 8.8], [22, 8.8], [25, 7.6], [26.4, 5.8], [26.6, 0]], 26, 20);
    m.de(C.crema).torno([[3.6, 8.6], [4, 9.15], [6.8, 9.15], [7.2, 8.6]], 26, 4);
    m.torno([[25.6, 5.4], [26, 6.8], [30, 6.8], [31.6, 5.6], [31.8, 0]], 22, 10);
    m.de(C.naranja).forma(aro([0, 26.4, 0], 6.6, 0.8, 1), 22, 6);
    m.de(C.rosa).tubo([[5, 30.4, 0, 1.2], [9.8, 31.2, 0, 1.35], [11.4, 27, 0, 1.35], [8.4, 23.4, 0, 1.2]], 8, 12, 1, 0.05);
    m.carita(0, 17, { abre: 7 });
  },
  gorra(m: Molde) {
    m.de(C.rojo).torno([[4, 12.6, 12.4], [5.4, 13.4, 13], [10, 13.2, 12.8], [15.6, 10.6, 10.4], [19, 6], [20, 0]], 30, 14);
    m.de(C.rosaClaro).bola([0, 20.1, 0], [2, 1.1, 2], 12, 6);
    // La visera sale hacia adelante y cae a los costados.
    m.de(C.rosa).forma(doblada(almohada(cuadro(13.2, 9.8, 0.72), 1.15, 0.45), ([x, y, z]) => [x, 3.7 + z - 0.011 * x * x, 13 - y]), 32, 8);
    m.de(C.bordo).torno([[3.6, 12.9, 12.6], [3.9, 13.75, 13.4], [5.3, 13.75, 13.4], [5.6, 13, 12.7]], 30, 4);
    // Las costuras de los gajos.
    for (const l of LADOS) m.tubo([[1.4 * l, 19.8, 1.4, 0.3], [6.6 * l, 16.6, 6.2, 0.3], [9.6 * l, 11, 9, 0.3], [9.8 * l, 5.6, 9.2, 0.3]], 5, 9);
    m.carita(0, 12.2, { k: 1.02 });
  },
  buzo(m: Molde) {
    // La capucha caída atrás.
    m.de(C.violeta).caja([0, 22.6, -4], [8.6, 5.4, 5], 0.8, 18, 10);
    m.de(C.lila).caja([0, 12, 0], [10.6, 12, 6.4], 0.45, 24, 12, 0.6);
    for (const l of LADOS) {
      m.de(C.lila).tubo([[6 * l, 20.4, 0, 4], [11.6 * l, 18.6, 0, 4.7], [14 * l, 12, 0.6, 4.6], [13.8 * l, 5.4, 1.6, 4.4]], 14, 11, 0.95, 0.03);
      m.de(C.crema).tubo([[13.9 * l, 7, 1.3, 4.7], [13.8 * l, 5.2, 1.6, 4.9], [13.7 * l, 3.2, 1.9, 4.5]], 14, 4, 0.96, 0.08);
    }
    m.de(C.violeta).forma(aro([0, 23.8, 0], 5.2, 1.8, 1, 6.8), 22, 7);
    m.de(C.noche).caja([0, 24.2, 0], [6.4, 0.9, 4.8], 0.9, 14, 4);
    m.de(C.crema).caja([0, 1.6, 0], [10.2, 1.7, 6.3], 0.45, 24, 5, 0.6);
    m.de(C.violeta).calco(corrido(ronda([[7, -2], [4.6, 2.6], [-4.6, 2.6], [-7, -2], [-6.4, -3], [6.4, -3]], 0.5), 0, 6.2), 0.8, 24);
    m.de(C.crema);
    for (const l of LADOS) m.raya([[2.6 * l, 21.4], [2.8 * l, 19.6], [2.6 * l, 18]], 0.62, 4, 5, 0.5);
    m.carita(0, 14.4);
  },
  bolsa(m: Molde) {
    m.de(C.durazno);
    for (const z of [-2.4, 2.4]) m.tubo([[-5.4, 19, z, 1.1], [-5.2, 27, z * 1.1, 1.15], [0, 31, z * 1.2, 1.2], [5.2, 27, z * 1.1, 1.15], [5.4, 19, z, 1.1]], 8, 18, 1, 0.03);
    m.de(C.crema).torno([[0.8, 0], [0, 8, 2.4], [0.7, 12, 4.2], [4, 12.9, 4.9], [13, 13, 5], [20, 12.8, 4.2], [22.4, 12.5, 3.4], [22.2, 11.6, 2.8], [18, 11, 2.4]], 30, 18);
    m.de(C.menta).torno([[2.6, 12.4, 4.5], [3, 13.1, 5.15], [6.4, 13.25, 5.3], [6.8, 12.6, 4.8]], 30, 4);
    m.de(C.naranja).calco(corrido(corazon(1.7), 8.4, 17.4), 0.5, 24);
    m.carita(0, 13.6, { k: 1.1 });
  },
  libreta(m: Molde) {
    m.de(C.violeta).placa(corrido(tarjeta(13, 14.6, 2.4), 0, 14.6), 1.4, 32, 0.3, -1.6, 8, 0, 14.6);
    m.de(C.crema).placa(corrido(tarjeta(12.2, 13.6, 2), 0, 14.4), 1.7, 32, 0.25, 0, 8, 0, 14.4);
    m.de(C.lila).caja([0, 25.4, 0], [12.7, 3, 2.5], 0.3, 18, 8);
    m.de(C.cielo);
    m.renglon(0, 19.6, 9.4).renglon(0, 7, 9.4).renglon(-3, 3.8, 6.4);
    m.de(C.humo);
    for (let i = -2; i <= 2; i++) m.forma(aro([i * 4.8, 28, 0], 2.7, 0.75, 0), 14, 6);
    m.carita(0, 14.2, { k: 1.1 });
  },
  lapicera(m: Molde) {
    m.grupo(() => {
      m.de(C.mar).torno([[0, 0], [0.4, 0.9], [2, 1.2], [3, 1.4]], 12, 5);
      m.de(C.crema).torno([[2.4, 1], [2.9, 1.9], [8.4, 5.4], [9.4, 5.2]], 18, 6);
      m.de(C.rosa).torno([[8.6, 5], [9, 6], [16, 6.3], [27, 6.2], [28, 5.4], [28.2, 0]], 22, 12);
      m.de(C.crema).torno([[10.2, 6], [10.6, 6.6], [12.4, 6.65], [12.8, 6.1]], 22, 4);
      m.de(C.noche).torno([[27.6, 3], [28, 3.6], [32, 3.4], [33, 2.6], [33.2, 0]], 16, 8);
      m.de(C.violeta).tubo([[3.4, 28.6, 2.6, 1.1], [7.4, 28.4, 3, 1.2], [7.8, 22, 3, 1.2], [7.4, 15.4, 2.8, 1.3]], 8, 12, 0.9, 0.05);
      m.carita(-0.6, 20, { abre: 6.2, k: 0.95 });
    }, 0, 0, 0, [0, 0, -16]);
  },
  medias(m: Molde) {
    m.grupo(() => media(m, C.lila, C.violeta), 5.6, 1.4, -8, [0, 0, -5]);
    media(m, C.mentaClaro, C.rosa);
    m.carita(0, 13, { k: 0.9, abre: 5.4 });
  },
  llavero(m: Molde) {
    m.de(C.humo).forma(aro([0, 26.4, 0], 6.2, 1.35), 26, 8);
    m.grupo(() => {
      m.de(C.naranja).placa(elipse(4.6), 1.5, 20, 0.5);
      m.forma(aro([0, 0, 0], 3.6, 1.7), 20, 7);
      m.caja([0, -10.4, 0], [1.6, 7, 1.4], 0.5, 12, 6).caja([2.6, -11.4, 0], [2, 1.2, 1.2], 0.5, 10, 6).caja([2.9, -15.4, 0], [2.3, 1.4, 1.2], 0.5, 10, 6);
      m.de(C.durazno).calco(elipse(2.3), 0.1, 14);
    }, 8.6, 17.4, -1.4, [0, 0, 24]);
    m.de(C.humo).forma(aro([-4.4, 19.8, 0], 1.9, 0.7, 2, 2.3), 14, 6);
    m.grupo(() => {
      m.de(C.verdeClaro).placa(tarjeta(8.4, 9, 3.4), 2.7, 32, 0.45);
      m.de(C.verde).calco(tarjeta(6.6, 7.2, 2.6), 0.05, 32, 4, 0.3);
      m.carita(0, 1.4);
    }, -5.4, 9.2, 1.6, [0, 0, -7]);
  },
  mochila(m: Molde) {
    for (const l of LADOS) m.de(C.bordo).tubo([[8 * l, 22, -4, 1.5], [13.6 * l, 18, -3, 1.7], [13.8 * l, 9, -3, 1.7], [9 * l, 3, -4, 1.5]], 8, 14, 1.3);
    m.de(C.noche).tubo([[-4.4, 25.4, -1, 1.1], [-4, 30, -1, 1.3], [4, 30, -1, 1.3], [4.4, 25.4, -1, 1.1]], 9, 16, 1, 0.04);
    m.de(C.rojo).caja([0, 13.6, 0], [12, 13.6, 7.4], 0.5, 26, 14, 0.55);
    // El cierre, que da la vuelta por arriba.
    m.de(C.crema).raya([[-9.4, 14], [-9.4, 20], [-5.6, 24.4], [0, 25.4], [5.6, 24.4], [9.4, 20], [9.4, 14]], 0.5, 22, 5);
    m.de(C.naranja).caja([0, 6.4, 6.4], [8.8, 5.6, 3.6], 0.4, 20, 10);
    m.de(C.durazno).caja([0, 10.2, 6.8], [9.1, 2, 3.7], 0.5, 20, 8);
    m.de(C.crema).bola([0, 8.6, 10.6], [1.2, 1.7, 0.9], 10, 6);
    m.carita(0, 18.6, { abre: 7.6 });
  },
  lentes(m: Molde) {
    for (const l of LADOS) {
      m.de(C.violeta).tubo([[14.6 * l, 11, 0, 1.5], [15.8 * l, 11, -6, 1.3], [15.4 * l, 9, -14, 1.1]], 8, 10, 1, 0.06);
      m.de(C.cielo).placa(corrido(tarjeta(7.4, 6.6, 5), 8.8 * l, 7.6), 1.2, 24, 0.7, 0, 6, 8.8 * l, 7.6);
      m.de(C.rosa).forma((u, v) => {
        const [x, y] = tarjeta(7.4, 6.8, 5)(u), a = TAU * v, r = 1 + (1.7 * Math.cos(a)) / Math.hypot(x, y);
        return [8.8 * l + x * r, 7.6 + y * r, 1.7 * Math.sin(a)];
      }, 32, 8);
    }
    m.de(C.rosa).tubo([[-2.6, 9.6, 0.4, 1.7], [0, 10.8, 1, 1.8], [2.6, 9.6, 0.4, 1.7]], 9, 7);
    m.de(C.blanco);
    for (const l of LADOS) m.grupo(() => { m.placa(tarjeta(0.8, 2.4, 0.8), 0.2, 14, 0.5, 0, 4); }, 8.8 * l + 3.8, 10.4, 0.95, [0, 0, -34]);
    m.carita(0, 7, { k: 1.25, abre: 14.1, boca: null, rubor: null });
  },
  paraguas(m: Molde) {
    m.de(C.cafe).tubo([[0, 24, 0, 1.1], [0, 10, 0, 1.1], [0, 3.4, 0, 1.2], [2.6, 0.6, 0, 1.3], [5.4, 2, 0, 1.3], [5.4, 4.6, 0, 1.2]], 9, 22);
    // Ocho gajos, que cuelgan entre una varilla y la otra.
    const tela = (baja: number): Forma => (u, v) => {
      const a = TAU * (u + 0.5 / 8), gajo = Math.abs(Math.sin(a * 4)), r = 16.6 * Math.cos((v * Math.PI) / 2) ** 0.8 * (1 - 0.05 * gajo * (1 - v)), y = 15.4 + 14 * Math.sin((v * Math.PI) / 2) + 2.6 * gajo * (1 - v) ** 3 - baja;
      return [r * Math.sin(TAU * u), y, r * Math.cos(TAU * u)];
    };
    m.de(C.rosa);
    const rosa = m.tinta;
    m.de(C.crema);
    const crema = m.tinta;
    m.superficie(tela(0), 48, 8, (i) => (Math.floor(((i + 3) % 48) / 6) % 2 ? rosa : crema));
    m.de(C.bordo).forma((u, v) => tela(0.5)(-u, v * 0.9), 32, 4);
    m.de(C.violeta).bola([0, 30.2, 0], [1.5, 1.9, 1.5], 10, 6);
    m.carita(0, 23.5, { k: 0.98, abre: 6.4 });
  },
};

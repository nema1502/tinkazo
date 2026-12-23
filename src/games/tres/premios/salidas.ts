/** El estante de las salidas: lo que se vive y no se lleva a casa. */
import { LADOS, TAU } from "../gente/malla";
import { aro, C, corazon, corrido, cuadro, doblada, almohada, elipse, estrella, ronda, tarjeta, type Molde, type Punto } from "./molde";

/** Una letra o un signo hecho con trazos. */
const trazos = (m: Molde, x: number, y: number, k: number, r: number, lista: readonly (readonly Punto[])[]): void => {
  for (const t of lista) m.raya(t.map(([a, b]) => [x + a * k, y + b * k]), r, t.length * 4, 6, 0.3);
};

export const SALIDAS = {
  entrada(m: Molde) {
    // Mordida arriba y abajo, por donde se corta.
    const medio: Punto[] = [[17, 0], [17, 6.6], [16.4, 8.6], [14.6, 9.4], [10, 9.4], [9.3, 7.6], [8, 6.7], [6.7, 6.7], [5.4, 7.6], [4.7, 9.4], [0, 9.4], [-7, 9.4], [-14.6, 9.4], [-16.4, 8.6], [-17, 6.6]], borde: Punto[] = [...medio, [-17, 0], ...medio.slice(1).reverse().map(([x, y]) => [x, -y] as const)];
    m.grupo(() => {
      m.de(C.naranja).forma(doblada(almohada(ronda(borde, 1), 2, 0.2, 0, -2, 0), ([x, y, z]) => [x, y, z + 0.007 * x * x]), borde.length, 10);
      m.de(C.crema);
      for (let i = -1; i <= 1; i++) m.calco(corrido(elipse(0.65, 1), 7.4, i * 3.4), 0.3, 9, 1);
      m.de(C.durazno).calco(corrido(tarjeta(9, 7.2, 1.8), -5.6, 0), 0.25, 28, 3);
      m.de(C.crema).calco(corrido(estrella(3), 12.6, 0), 0.9, 30);
      m.carita(-5.6, 1.4, { k: 1.1 });
    }, 0, 0, 0, [0, 0, 8]);
  },
  pizza(m: Molde) {
    const porcion: readonly Punto[] = [[12.6, 24], [7.4, 13], [2, 2], [0, 0], [-2, 2], [-7.4, 13], [-12.6, 24], [-6, 26], [0, 26.6], [6, 26]];
    m.grupo(() => {
      m.de(C.miel).placa(ronda(porcion, 0.4), 2.2, 40, 0.5, -0.8, 6, 0, 17);
      // El queso, que se estira por los costados.
      m.de(C.oro).placa(ronda([[11.6, 23.6], [7.6, 15], [6.8, 9.6], [4.6, 9.4], [1.6, 2.6], [0, 1.4], [-1.6, 2.6], [-5.4, 8.6], [-6.8, 13.6], [-11.6, 23.6], [0, 25]], 0.2), 2.4, 44, 0.45, 0.6, 8, 0, 17);
      m.de(C.cafe).tubo([[-13.6, 23.4, 0, 2.6], [-7, 26.6, 0.6, 3.3], [0, 27.6, 0.8, 3.5], [7, 26.6, 0.6, 3.3], [13.6, 23.4, 0, 2.6]], 12, 18, 1, 0.1);
      m.de(C.rojo);
      for (const [x, y, r] of [[-6.4, 20.4, 2.3], [6.6, 20.8, 2.2], [0.4, 6.8, 1.9]] as const) m.calco(corrido(elipse(r), x, y), 0.8, 16, 2);
      m.de(C.verde).calco(corrido(elipse(1.2, 0.7), 1.2, 22.4), 0.5, 10, 1);
      m.carita(0, 15.8, { abre: 6.4, rubor: C.naranja });
    }, 0, 0, 0, [0, 0, -9]);
  },
  cine(m: Molde) {
    m.de(C.crema);
    // Las pipocas: un montón parejo, con algunas más altas.
    for (let i = 0; i < 9; i++) m.bola([8.4 * Math.sin((TAU * i) / 9), 22.6 + (i % 2), 8.4 * Math.cos((TAU * i) / 9)], 3.5 - (i % 3) * 0.3, 9, 6);
    m.de(C.durazno);
    for (let i = 0; i < 5; i++) m.bola([4.6 * Math.sin((TAU * i) / 5 + 0.5), 26, 4.6 * Math.cos((TAU * i) / 5 + 0.5)], 3.2, 9, 6);
    m.de(C.crema).bola([0.6, 28.6, 0.6], 3.4, 10, 7);
    const crema = m.tinta;
    m.de(C.rojo);
    const rojo = m.tinta;
    m.superficie((u, v) => {
      const a = TAU * (u + 1 / 32), r = 8.2 + 3.5 * v + 0.3 * Math.cos(a * 8);
      return [r * Math.sin(a), 21 * v, r * Math.cos(a)];
    }, 48, 5, (i) => (Math.floor(((i + 1.5) % 48) / 3) % 2 ? crema : rojo));
    m.de(C.bordo).caja([0, 0.2, 0], [8.3, 0.7, 8.3], 0.8, 20, 4);
    m.de(C.crema).forma(aro([0, 21.2, 0], 11.7, 0.8, 1), 30, 6);
    m.calco(corrido(elipse(7.9, 6.1), 0, 10.3), 0.7, 28, 4, 0.45);
    m.carita(0, 11.6, { abre: 5.9 });
  },
  curso(m: Molde) {
    m.de(C.crema).caja([0, 9.6, 0], [11, 9.6, 9.6], 0.85, 24, 12);
    m.de(C.violeta).torno([[13.6, 9.8], [14, 10.6], [18.6, 10], [20, 9]], 24, 6);
    // El birrete: un cuadro de punta hacia adelante.
    m.grupo(() => { m.caja([0, 0, 0], [12.6, 1.4, 12.6], 0.2, 24, 8); }, 0, 21, 0, [0, 45, 0]);
    m.de(C.lila).bola([0, 22.6, 0], [1.9, 1, 1.9], 11, 5);
    m.de(C.oro).tubo([[0, 23, 0, 0.6], [7, 22.8, 5, 0.6], [12.6, 22, 7, 0.65], [13.2, 17, 7.4, 0.65], [13.2, 13.6, 7.4, 0.7]], 6, 16);
    m.torno([[8.6, 0], [8.8, 1.6], [12.4, 1.2], [13.8, 1.3], [14.2, 0]].map(([y, r]) => [y!, r!]), 12, 7);
    for (let i = m.pos.length - 13 * 8 * 3; i < m.pos.length; i += 3) {
      m.pos[i] = m.pos[i]! + 13.2;
      m.pos[i + 2] = m.pos[i + 2]! + 7.4;
    }
    m.carita(0, 9.4, { k: 1.1 });
  },
  credencial(m: Molde) {
    m.de(C.rosa).tubo([[-1, 24.6, 0.4, 1], [-6.4, 28.6, -0.6, 1.25], [-6.8, 33, -2, 1.3], [0, 36, -2.6, 1.3], [6.8, 33, -2, 1.3], [6.4, 28.6, -0.6, 1.25], [1, 24.6, 0.4, 1]], 8, 26, 0.5, 0.03);
    m.de(C.humo).caja([0, 23.8, 0.4], [2.3, 2, 1.6], 0.45, 12, 6);
    m.de(C.crema).placa(corrido(tarjeta(11.6, 11.4, 2.8), 0, 11.2), 1.9, 34, 0.35, 0, 8, 0, 11.2);
    m.de(C.violeta).caja([0, 17.8, 0], [11.9, 4.6, 2.3], 0.24, 22, 8);
    m.de(C.blanco);
    trazos(m, -6, 17.8, 1, 0.75, [[[-1.9, 2.6], [0, -2.6], [1.9, 2.6]]]);
    trazos(m, -0.6, 17.8, 1, 0.75, [[[0, 2.6], [0, 0], [0, -2.6]]]);
    trazos(m, 4.4, 17.8, 1, 0.75, [[[-1.2, 2.6], [-1.2, 0], [-1.2, -2.6]], [[-1.2, 2.5], [1.2, 2.5], [2.2, 1.1], [1.2, -0.3], [-1.2, -0.3]]]);
    m.carita(0, 7.6, { k: 1.05 });
  },
  mentoria(m: Molde) {
    m.grupo(() => {
      m.de(C.cielo).placa(tarjeta(11, 8, 4.6), 2.6, 30, 0.5, 0, 8);
      m.tubo([[5, -6, 0, 2.2], [7.4, -9.4, 0, 1.5], [9.4, -11.4, 0, 0.4]], 9, 6);
      m.de(C.blanco).renglon(2, 3.4, 6.4, 0.75);
    }, 5.6, 22, -4);
    m.de(C.rosa).placa(corrido(tarjeta(13, 9.4, 5), -3, 11.4), 3.6, 34, 0.5, 0.6, 10, -3, 11.4);
    m.tubo([[-8, 5, 0.6, 2.8], [-10.4, 1.4, 0.6, 1.9], [-12.6, -1.4, 0.6, 0.4]], 10, 7);
    m.carita(-3, 13, { k: 1.2 });
  },
  foto(m: Molde) {
    m.grupo(() => {
      m.de(C.crema).placa(corrido(tarjeta(13, 15.6, 1.8), 0, 15.6), 1.6, 32, 0.3, 0, 8, 0, 15.6);
      m.de(C.cielo).calco(corrido(tarjeta(10.8, 8.2, 1), 0, 20.6), 0.03, 28, 3);
      // Dos personas abrazadas, con el pelo de cada una.
      for (const [l, ropa, pelo] of [[-1, C.rosa, C.cacao], [1, C.naranja, C.tinta]] as const) {
        const x = 4 * l;
        m.de(ropa).calco(corrido(ronda([[4.6, -2.4], [4, 1.4], [0, 2.8], [-4, 1.4], [-4.6, -2.4]], 0.3), x, 15), 1, 20, 2, 0.15);
        m.de(pelo).calco(corrido(elipse(3.9, 4), x, 22.4), 1, 18, 2, 0.15);
        m.de(C.piel).calco(corrido(elipse(3.1, 3.2), x, 21.4), 1.2, 16, 2, 0.35);
        m.de(C.tinta);
        for (const o of LADOS) m.calco(corrido(elipse(0.42, 0.55), x + 1.1 * o, 21.8), 0.2, 7, 1);
        m.raya([[x - 0.8, 20.5], [x, 20], [x + 0.8, 20.5]], 0.2, 5, 4);
      }
      m.carita(0, 7.6, { k: 1.05, boca: -0.3 });
    }, 0, 0, 0, [0, 0, 6]);
    m.de(C.mentaClaro).grupo(() => { m.placa(tarjeta(4.6, 1.7, 0.4), 0.35, 16, 0.3, 0, 4); }, -1.6, 31, 1.6, [0, 0, 12]);
  },
  gimnasio(m: Molde) {
    m.de(C.humo).grupo(() => { m.torno([[-17, 0], [-16.8, 1.8], [16.8, 1.8], [17, 0]], 12, 8); }, 0, 0, 0, [0, 0, 90]);
    for (const l of LADOS) m.grupo(() => {
      m.de(C.violeta).torno([[7.6, 0], [7.6, 8.8], [8.4, 11.2], [10.8, 11.4], [12, 9.4], [12, 0]], 24, 12);
      m.de(C.lila).torno([[11.8, 0], [11.8, 6], [12.4, 7.8], [14.4, 7.8], [15.2, 6], [15.2, 0]], 20, 10);
    }, 0, 0, 0, [0, 0, -90 * l]);
    m.de(C.crema).caja([0, 0, 0], [8, 6.6, 6.6], 0.6, 20, 12, 0.7);
    m.carita(0, 1, { k: 0.98, abre: 6.6 });
  },
  viaje(m: Molde) {
    m.de(C.noche).tubo([[-5, 21, 0, 1.2], [-4.6, 25.6, 0, 1.4], [4.6, 25.6, 0, 1.4], [5, 21, 0, 1.2]], 9, 16, 1, 0.03);
    m.de(C.cafe).caja([0, 11, 0], [16.4, 11, 6.6], 0.3, 28, 12, 0.36);
    m.de(C.miel).caja([0, 11, 0], [16.7, 0.7, 6.9], 0.25, 28, 4, 0.36);
    m.de(C.cacao);
    for (const l of LADOS) m.caja([11.2 * l, 11, 0], [1.4, 11.3, 6.95], 0.25, 14, 8, 0.3);
    m.de(C.oro);
    for (const l of LADOS) m.calco(corrido(cuadro(1.7, 1.5, 0.4), 11.2 * l, 15.4), 0.8, 14);
    m.de(C.mentaClaro).calco(corrido(elipse(2.6), -5.4, 4.6), 0.4, 16);
    m.de(C.rosa).calco(corrido(corazon(2.6), 5.4, 4.2), 0.5, 26);
    m.carita(0, 15.4, { k: 1.05, rubor: C.naranja });
  },
};

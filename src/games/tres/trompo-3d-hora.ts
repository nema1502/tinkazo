import { Color } from "three";

/**
 * La luz de la cancha del trompo, que acompaña al juego: con el tema oscuro va de la hora de oro a la primera hora azul y, con el
 * claro, de la tarde a la hora de oro. Son dos horas del mismo lugar, con el sol del mismo lado. Las ventanas quedan como empiezan.
 */

export interface Hora {
  /** El cielo, del horizonte para arriba: a cuántos grados, y de qué color del lado del sol y del otro. */
  cielo: readonly (readonly [grados: number, alSol: number, alOtro: number])[];
  bruma: number;
  sol: number;
  resplandor: number;
  /** Cuánto se ven el disco del sol y su resplandor, y las ventanas prendidas de la ladera. */
  brilloSol: number;
  brilloResplandor: number;
  ventanas: number;
  luzCielo: number;
  luzSuelo: number;
  fuerzaCielo: number;
  luzSol: number;
  fuerzaSol: number;
  /** Con qué color se tiñe lo de lejos, que no recibe la luz: el nevado, los cerros y las nubes. Blanco es como está pintado. */
  velo: number;
  /** Qué tan marcadas son las sombras largas. */
  sombra: number;
}

/** Lo que no cambia con la hora: hacia dónde está el sol y de qué color está pintado el lugar. */
export interface Lugar {
  /** De qué lado viene la luz (0 es desde quien mira y 90 desde la derecha) y a qué altura, en grados. */
  solAz: number;
  solEl: number;
  tierra: number;
  barrida: number;
  lejos: number;
  tiza: number;
  polvo: number;
  nieve: number;
  nieveSombra: number;
  roca: number;
  rocaSombra: number;
  cerro: number;
  ladera: number;
  nube: number;
  /** Con las luces prendidas: los focos, las ventanas y la ciudad. */
  prendida: boolean;
}

type Tema = "claro" | "oscuro";

/** Cómo empieza cada juego. */
export const HORAS: Record<Tema, Hora & Lugar> = {
  oscuro: {
    cielo: [[-8, 0xffb45e, 0xe88a68], [0, 0xffc670, 0xf0956a], [2.2, 0xffa55c, 0xdb7468], [4.8, 0xee7560, 0xb4587a], [8, 0xb9527c, 0x7d4684], [13, 0x7a4488, 0x553a7c], [28, 0x3e2f6c, 0x352a62], [90, 0x1f1b46, 0x1f1b46]],
    bruma: 0xe28f6c, sol: 0xfff0b8, resplandor: 0xffb050, brilloSol: 1, brilloResplandor: 0.95, ventanas: 0.35,
    luzCielo: 0xcab4e4, luzSuelo: 0x94603c, fuerzaCielo: 1.5, luzSol: 0xffc489, fuerzaSol: 3.1, velo: 0xffffff, sombra: 1, solAz: 62, solEl: 33,
    tierra: 0xb08a5c, barrida: 0xdcb074, lejos: 0xa07850, tiza: 0xfff3dc, polvo: 0xe8b488,
    nieve: 0xffd3b0, nieveSombra: 0xa587b8, roca: 0x9a6a80, rocaSombra: 0x6b5282, cerro: 0x8a5a7c, ladera: 0x8f5f4c, nube: 0xff9f8a, prendida: true,
  },
  claro: {
    cielo: [[-8, 0xfff1d6, 0xf3efe2], [0, 0xfff1d6, 0xeef0e6], [2.2, 0xdcecec, 0xd3e8ef], [4.8, 0xb2daf0, 0xaad6f1], [8, 0x86c3ee, 0x7fbeec], [13, 0x5fade6, 0x59a8e3], [28, 0x3c8fd6, 0x3a8cd4], [90, 0x2a70bd, 0x2a70bd]],
    bruma: 0xe4e6de, sol: 0xfffbe0, resplandor: 0xfff0c0, brilloSol: 1, brilloResplandor: 0.8, ventanas: 0,
    luzCielo: 0xdcecff, luzSuelo: 0xc79a72, fuerzaCielo: 1.55, luzSol: 0xffeac2, fuerzaSol: 3, velo: 0xffffff, sombra: 1, solAz: 58, solEl: 42,
    tierra: 0xcb9a6c, barrida: 0xe6bd8c, lejos: 0xc39a74, tiza: 0xffffff, polvo: 0xf0d8b4,
    nieve: 0xffffff, nieveSombra: 0xb4cce6, roca: 0x8d9db4, rocaSombra: 0x6f86a6, cerro: 0x9db3b8, ladera: 0xb08a66, nube: 0xffffff, prendida: false,
  },
};

/** Cómo termina: la luz del golpe. */
export const AL_FINAL: Record<Tema, Hora> = {
  oscuro: {
    cielo: [[-8, 0xe08a60, 0x9a688c], [0, 0xf59a62, 0xa06c92], [2.2, 0xdc7a70, 0x85609a], [4.8, 0xa85f92, 0x63559e], [8, 0x6a509e, 0x474a9c], [13, 0x3f449a, 0x323f92], [28, 0x20307a, 0x1b2a70], [90, 0x0e1748, 0x0e1748]],
    bruma: 0x9a7096, sol: 0xffc090, resplandor: 0xff945c, brilloSol: 0.4, brilloResplandor: 0.7, ventanas: 0.35,
    luzCielo: 0xa4b4ff, luzSuelo: 0x7a5a6a, fuerzaCielo: 1.5, luzSol: 0xffb084, fuerzaSol: 2.2, velo: 0xb4a2dc, sombra: 0.7,
  },
  claro: {
    cielo: [[-8, 0xffdf9e, 0xf7d9b4], [0, 0xffe0a0, 0xf6d6b2], [2.2, 0xffd397, 0xe9cfc0], [4.8, 0xf7cca4, 0xc6cde0], [8, 0xc6cbdc, 0x9fc0ea], [13, 0x8db6e6, 0x7eaee6], [28, 0x5796da, 0x5292d8], [90, 0x3474c0, 0x3474c0]],
    bruma: 0xf2d3a8, sol: 0xfff3c4, resplandor: 0xffc870, brilloSol: 1, brilloResplandor: 1, ventanas: 0,
    luzCielo: 0xe0dcf4, luzSuelo: 0xc98f5e, fuerzaCielo: 1.5, luzSol: 0xffcf86, fuerzaSol: 3.3, velo: 0xffe3bc, sombra: 1,
  },
};

const A = new Color(), B = new Color();
const color = (a: number, b: number, k: number): number => A.setHex(a).lerp(B.setHex(b), k).getHex();
const numero = (a: number, b: number, k: number): number => a + (b - a) * k;

/** La luz de una hora entre la primera y la última: `k` va de 0 a 1 con el juego. */
export function horaDe(tema: Tema, k: number): Hora {
  const a = HORAS[tema], b = AL_FINAL[tema];
  return {
    cielo: a.cielo.map(([g, s, o], i) => [g, color(s, (b.cielo[i] as (typeof b.cielo)[number])[1], k), color(o, (b.cielo[i] as (typeof b.cielo)[number])[2], k)] as const),
    bruma: color(a.bruma, b.bruma, k), sol: color(a.sol, b.sol, k), resplandor: color(a.resplandor, b.resplandor, k),
    brilloSol: numero(a.brilloSol, b.brilloSol, k), brilloResplandor: numero(a.brilloResplandor, b.brilloResplandor, k), ventanas: numero(a.ventanas, b.ventanas, k),
    luzCielo: color(a.luzCielo, b.luzCielo, k), luzSuelo: color(a.luzSuelo, b.luzSuelo, k), fuerzaCielo: numero(a.fuerzaCielo, b.fuerzaCielo, k),
    luzSol: color(a.luzSol, b.luzSol, k), fuerzaSol: numero(a.fuerzaSol, b.fuerzaSol, k), velo: color(a.velo, b.velo, k), sombra: numero(a.sombra, b.sombra, k),
  };
}

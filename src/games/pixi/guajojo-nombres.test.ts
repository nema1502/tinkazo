import { describe, expect, it } from "vitest";
import { writeStory } from "../drama";
import { Noche, cabezasEn, entradaVacia, ordenDeLlegada, plazaDe } from "../tres/guajojo-3d-mapa";
import { corridaDe, llenarEntrada } from "./guajojo-entrada";
import { DURA_TURNO, cajaDeCara, elAveSeTapa, nombresDelTurno, turnosDeLaNoche, turnosDeMuchos, type Recuadro, type Turno, type TurnosDeNombres } from "./guajojo-nombres";
import { enPieEn, faseDe, planGuajojo, xDe, type Ciclo, type Datos } from "./guajojo-plan";
import { callanTras, salidaEn } from "./guajojo-salida";
import { azarDe, sembrar } from "./kit/azar";
import type { Contexto } from "./kit/tipos";

/** Tres filas de seis personas que se saltean, cada una con su cara y la ficha de su nombre arriba de la cabeza. */
const FILAS = 3, POR_FILA = 6, n = FILAS * POR_FILA, todas = Array.from({ length: n }, (_, i) => i);
const lugar = (i: number): { x: number; y: number } => ({ x: 100 + (i % POR_FILA) * 120 + (Math.floor(i / POR_FILA) % 2) * 60, y: 200 + Math.floor(i / POR_FILA) * 55 });
const cara = (i: number): Recuadro => ({ x: lugar(i).x - 18, y: lugar(i).y + 14, w: 36, h: 32 });
const ficha = (i: number): Recuadro => ({ x: lugar(i).x - 75, y: lugar(i).y - 30, w: 150, h: 30 });
const cruza = (a: Recuadro, b: Recuadro): boolean => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
/** Cuánto de `b` tapa `a`, de 0 a 1. */
const tapa = (a: Recuadro, b: Recuadro): number => (cruza(a, b) ? ((Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * (Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))) / (b.w * b.h) : 0);
const sala: Omit<Turno, "vivos"> = { caras: todas.map(cara), ficha, alPie: () => 110, vedas: [], ancho: 900, piso: 500 };
const caja = (p: { i: number; corre: number; baja: number }): Recuadro => ({ ...ficha(p.i), x: ficha(p.i).x + p.corre, y: ficha(p.i).y + p.baja });

describe("la cara del ave", () => {
  it("de noche ningún nombre la tapa, y desde que amanece tampoco empuja lejos el nombre de quien quedó en vela", () => {
    for (const fase of ["llamada", "lista", "canto", "silencio", "crac"]) expect(elAveSeTapa(fase, false), fase).toBe(true);
    const d = nocheDe(12, [4], 1);
    expect(faseDe(d, d.tAmanecer0 + 0.2).fase).toBe("amanecer");
    expect(elAveSeTapa(faseDe(d, d.tAmanecer0 + 0.2).fase, false)).toBe(false);
    expect(elAveSeTapa("amanecer", true)).toBe(false);
  });
});

describe("los nombres de un turno", () => {
  it("ninguna ficha le tapa la cara a otra persona ni pisa a otra ficha, y siempre hay alguna", () => {
    for (let k = 0; k < n; k++) {
      const van = nombresDelTurno([...todas.slice(k), ...todas.slice(0, k)], [], 8, sala);
      expect(van.length).toBeGreaterThan(0);
      expect(van.length).toBeLessThanOrEqual(8);
      for (const p of van) {
        for (const j of todas) if (j !== p.i && tapa(caja(p), cara(j)) > 0.151) throw new Error(`desde ${k}: el nombre de ${p.i} tapa a ${j}`);
        for (const q of van) if (q.i !== p.i) expect(cruza(caja(p), caja(q))).toBe(false);
      }
    }
  });

  it("si ninguno tiene lugar, a quien le falta ver el suyo le sale igual, donde menos tapa", () => {
    // Una ficha que ocupa toda la pantalla, sin lugar abajo: arriba de la primera fila no hay nadie, y arriba de la última están todos.
    const ancha = { ...sala, piso: 0, ficha: (i: number): Recuadro => ({ x: 0, y: lugar(i).y - 30, w: 900, h: 30 }) };
    expect(nombresDelTurno([12, 6], [], 8, ancha)).toEqual([]);
    expect(nombresDelTurno([12, 6, 0], [12, 6, 0], 1, ancha)).toEqual([{ i: 0, corre: 0, baja: 0 }]);
    expect(nombresDelTurno([12, 6], [12, 6], 8, ancha)).toHaveLength(1);
  });

  it("no tapa lo que no se tapa, ni se va de la pantalla", () => {
    const una = nombresDelTurno([2], [2], 8, { ...sala, caras: [], vedas: [{ x: 330, y: 160, w: 90, h: 50 }] });
    expect(una).toHaveLength(1);
    expect(cruza(caja(una[0]!), { x: 330, y: 160, w: 90, h: 50 })).toBe(false);
    const borde = nombresDelTurno([0], [0], 8, { ...sala, caras: [], ficha: () => ({ x: -40, y: 100, w: 150, h: 30 }) });
    expect(borde[0]?.corre).toBe(40);
  });

  it("con lugar de sobra salen todos hasta el tope, y sin nadie no sale ninguno", () => {
    const suelta = { ...sala, caras: [], ancho: 9999, ficha: (i: number): Recuadro => ({ x: i * 200, y: 0, w: 150, h: 30 }) };
    expect(nombresDelTurno([0, 1, 2, 3], [], 3, suelta).map((p) => p.i)).toEqual([0, 1, 2]);
    expect(nombresDelTurno([], [], 8, suelta)).toEqual([]);
    expect(nombresDelTurno([0], [0], 8, { ...suelta, ficha: () => null })).toEqual([]);
  });
});

/* ------------------------------------------------------------ con el plan de verdad */
const RONDA = "6e049991d7e23bdc566d3adfff08cd81798c644bc54dd5daa18eb0a8938b2829";
function nocheDe(cuantas: number, ganadores: number[], semilla: number): Datos {
  const rng = sembrar(semilla), ronda = RONDA.replace(/^.{8}/, semilla.toString(16).padStart(8, "0"));
  const c: Contexto = {
    nombres: Array.from({ length: cuantas }, (_, i) => `Persona ${i}`), ganadores, ronda, rng, idioma: "es", txt: (clave) => clave,
    azar: (etiqueta) => azarDe(ronda, etiqueta), historia: (actores, ganador) => writeStory(rng, actores, ganador),
  };
  return planGuajojo(c).datos;
}
const LARGO = "Daniela Gutierrez", PANTALLAS = [
  { w: 1280, h: 720, u: 1, tope: 8, piso: 614, contador: { x: 0, y: 92, w: 300, h: 80 } },
  { w: 390, h: 844, u: 390 / 420, tope: 5, piso: 726, contador: { x: 0, y: 110, w: 280, h: 80 } },
] as const;
type Pantalla = (typeof PANTALLAS)[number];
function armar(d: Datos, p: Pantalla): { noche: Noche; turnos: () => TurnosDeNombres } {
  const cantos = d.ciclos.length, noche = new Noche(plazaDe(ordenDeLlegada(d.x0, corridaDe(d)), p.w / p.h, cantos), cantos, d.x0.map((_, i) => (i % 2 ? 1 : -1)));
  noche.contar(cantos - 1, (c) => d.cicloDe.map((x) => x >= 0 && x < c));
  return { noche, turnos: () => turnosDeLaNoche(d, noche, d.x0.map(() => LARGO), p) };
}
const primero = (d: Datos): number => Math.floor((d.ciclos[0] as Ciclo).t0 / DURA_TURNO), ultimo = (d: Datos): number => Math.floor(((d.ciclos.at(-1) as Ciclo).t0 - 0.6) / DURA_TURNO);

describe("los nombres de la noche en vela", () => {
  for (const p of PANTALLAS) it(`a todos los que siguen en vela se les ve el nombre antes del último canto, en ${p.w} por ${p.h}`, () => {
    for (const cuantas of [8, 12, 18, 24]) for (let s = 1; s <= 12; s++) {
      const d = nocheDe(cuantas, [3, 5, 7].slice(0, 1 + (s % 3)), s), turnos = armar(d, p).turnos(), vistos = new Set<number>();
      for (let k = primero(d); k <= ultimo(d); k++) for (const q of turnos.en(k)) vistos.add(q.i);
      expect(enPieEn(d, (d.ciclos.at(-1) as Ciclo).t0).filter((i) => !vistos.has(i)), `con ${cuantas} y la semilla ${s}`).toEqual([]);
    }
  });

  it("casi ninguno le tapa la cara a otra persona: solo uno por turno, y solo mientras a alguien le falte ver el suyo", () => {
    for (const p of PANTALLAS) for (const cuantas of [12, 24]) for (let s = 1; s <= 6; s++) {
      const d = nocheDe(cuantas, [3], s), { noche, turnos } = armar(d, p), son = turnos(), vistos = new Set<number>(), e = entradaVacia(cuantas, [], [], d.ciclos.length);
      for (let k = primero(d); k <= ultimo(d); k++) {
        const t = k * DURA_TURNO, falta = enPieEn(d, t).some((i) => !vistos.has(i));
        llenarEntrada(e, d, t, -1, (i) => xDe(d, i, t));
        const { gente } = cabezasEn(e, noche, p.w, p.h);
        const tapan = son.en(k).filter((q) => {
          vistos.add(q.i);
          const g = gente[q.i]!, w = (11 * LARGO.length + 66) * p.u, h = 42 * p.u, r = { x: g.x + q.corre - w / 2, y: g.y + q.baja - h, w, h };
          return gente.some((o, j) => !!o && j !== q.i && tapa(r, cajaDeCara(o, e.gente[j]!.hace < 0)) > 0.151);
        });
        expect(tapan.length, `${cuantas} personas, semilla ${s}, turno ${k}`).toBeLessThanOrEqual(falta ? 1 : 0);
      }
    }
  });

  it("con mucha gente, a menos personas que antes se les pasa la noche sin ver su nombre, y ninguno sale mientras a alguien se le apaga la vela", () => {
    for (const cuantas of [30, 40, 69, 100, 200]) for (const tope of [5, 8]) {
      let sin = 0, antes = 0;
      for (let s = 1; s <= 8; s++) {
        const d = nocheDe(cuantas, [3], s), en = turnosDeMuchos(d, tope), desde = (d.ciclos[0] as Ciclo).t0, hasta = (d.ciclos.at(-1) as Ciclo).t0;
        const seLeyo = new Map<number, number>(), conLaFila = new Map<number, number>();
        for (let t = desde; t < hasta; t += 0.05) {
          const vivos = enPieEn(d, t), van = salidaEn(d, t, callanTras(cuantas)) ? [] : en(t).filter((i) => vivos.includes(i)), B = Math.max(1, Math.ceil(vivos.length / tope));
          expect(van.length).toBeLessThanOrEqual(tope);
          for (const i of van) seLeyo.set(i, (seLeyo.get(i) ?? 0) + 0.05);
          // Como era: por el lugar en la fila, sin parar nunca.
          vivos.forEach((i, j) => void (j % B === Math.floor(t / DURA_TURNO) % B && conLaFila.set(i, (conLaFila.get(i) ?? 0) + 0.05)));
        }
        // Se cuenta a quien lo tuvo a la vista medio segundo.
        const faltan = (m: Map<number, number>): number => Array.from({ length: cuantas }, (_, i) => i).filter((i) => (m.get(i) ?? 0) < 0.5).length;
        sin += faltan(seLeyo);
        antes += faltan(conLaFila);
      }
      expect.soft(sin, `con ${cuantas}, de a ${tope}: antes ${antes} de ${8 * cuantas}`).toBeLessThanOrEqual(antes);
    }
  });

  it("los turnos con mucha gente son los mismos aunque no se dibuje cada cuadro", () => {
    const d = nocheDe(69, [3], 2), seguido = turnosDeMuchos(d, 8), t = (d.ciclos.at(-1) as Ciclo).t0 - 1;
    for (let u = (d.ciclos[0] as Ciclo).t0; u < t; u += 0.1) seguido(u);
    expect(turnosDeMuchos(d, 8)(t)).toEqual(seguido(t));
    expect(seguido(t).length).toBeGreaterThan(0);
  });

  it("los nombres de un turno son los mismos aunque los de antes no se hayan dibujado", () => {
    for (const p of PANTALLAS) {
      const d = nocheDe(18, [3], 4), { turnos } = armar(d, p), seguido = turnos(), todos = Array.from({ length: ultimo(d) - primero(d) }, (_, k) => seguido.en(primero(d) + k));
      expect(todos.some((v) => v.length > 0)).toBe(true);
      for (const k of [3, 9, todos.length - 1]) expect(turnos().en(primero(d) + k)).toEqual(todos[k]);
    }
  });
});

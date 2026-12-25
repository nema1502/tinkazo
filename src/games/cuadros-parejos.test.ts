import { describe, expect, it } from "vitest";
import { Cadencia, CUADROS_DEL_MINIMO, darLosPasos, HUECO_MS, HUECO_SEGURO_MS, pasosDelCuadro, Repartidor, TOPE_AL_EMPEZAR_MS } from "./cuadros-parejos";
import { PASO_S, pasoIntermedio } from "./en-hora";

const suma = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);

describe("Cadencia: veinticuatro cuadros por segundo, parejos", () => {
  for (const hz of [60, 75, 120, 144]) {
    it(`en una pantalla de ${hz} Hz dibuja unas 24 veces por segundo, y nunca dos muy juntas ni muy lejos`, () => {
      const c = new Cadencia();
      const vuelta = 1000 / hz;
      const dibujados: number[] = [];
      for (let i = 0; i < hz * 10; i++) if (c.dibuja(i * vuelta)) dibujados.push(i * vuelta);
      expect(dibujados.length / 10).toBeGreaterThan(CUADROS_DEL_MINIMO - 0.6);
      expect(dibujados.length / 10).toBeLessThan(CUADROS_DEL_MINIMO + 0.6);
      const huecos = dibujados.slice(1).map((t, i) => t - (dibujados[i] as number));
      expect(Math.max(...huecos) - Math.min(...huecos)).toBeLessThanOrEqual(vuelta + 0.01);
    });
  }

  it("si el equipo no llega ni a 24, dibuja en todas las vueltas y no acumula deuda", () => {
    const c = new Cadencia();
    for (let i = 0; i < 100; i++) expect(c.dibuja(i * 90)).toBe(true);
    // Cuando se alivia, vuelve a la cadencia sin una ráfaga de cuadros pegados.
    let seguidos = 0;
    for (let i = 1; i <= 60; i++) if (c.dibuja(99 * 90 + i * (1000 / 60))) seguidos++;
    expect(seguidos).toBeLessThanOrEqual(CUADROS_DEL_MINIMO + 1);
  });
});

describe("pasosDelCuadro: el show dura lo mismo en todos los aparatos", () => {
  it("un cuadro que entra en un paso es un paso, igual que siempre", () => {
    expect(pasosDelCuadro(1000 / 64)).toEqual([1 / 64]);
    expect(pasosDelCuadro(1000 / 60)[0]).toBeCloseTo(1 / 60, 9);
    expect(pasosDelCuadro(0)).toEqual([0]);
    expect(pasosDelCuadro(-5)).toEqual([0]);
  });

  it("un cuadro lento se reparte en pasos de 0,05 s como mucho, y entre todos suman lo que tardó", () => {
    for (const ms of [55, 83, 120, 250, 640, HUECO_MS]) {
      const p = pasosDelCuadro(ms);
      expect(Math.max(...p), `${ms}`).toBeLessThanOrEqual(PASO_S + 1e-9);
      expect(suma(p), `${ms}`).toBeCloseTo(ms / 1000, 9);
    }
  });

  it("a 60, a 24, a 12 y a 6 cuadros por segundo, los mismos segundos de juego", () => {
    for (const porSegundo of [60, 24, 12, 6]) {
      let t = 0;
      for (let i = 0; i < 38 * porSegundo; i++) t += suma(pasosDelCuadro(1000 / porSegundo));
      expect(t, `${porSegundo}`).toBeCloseTo(38, 1);
    }
  });

  it("la pestaña que estuvo escondida no hace saltar el show", () => {
    expect(pasosDelCuadro(HUECO_MS + 1)).toEqual([PASO_S]);
    expect(pasosDelCuadro(60_000)).toEqual([PASO_S]);
  });
});

describe("Repartidor: un hueco suelto no es un equipo muy lento", () => {
  it("la pestaña que vuelve o la compu que se despierta: el show sigue donde estaba", () => {
    const r = new Repartidor();
    expect(r.pasos(16)).toEqual([0.016]);
    expect(r.pasos(40_000)).toEqual([PASO_S]);
    expect(r.pasos(16)).toEqual([0.016]);
    expect(r.pasos(3000)).toEqual([PASO_S]);
  });

  /** Los segundos de juego que da cada cuadro, uno atrás del otro. */
  const da = (...ms: number[]): number[] => {
    const r = new Repartidor();
    return ms.map((x) => suma(r.pasos(x)));
  };
  const cerca = (xs: readonly number[], esperado: readonly number[]): void => {
    expect(xs.length).toBe(esperado.length);
    xs.forEach((x, i) => expect(x, `cuadro ${i + 1}`).toBeCloseTo(esperado[i] as number, 6));
  };

  it("dos trabas largas seguidas: el show sigue donde estaba, las dos veces", () => {
    cerca(da(16, 2000, 16), [0.016, PASO_S, 0.016]);
    cerca(da(16, 3000, 3000, 16), [0.016, PASO_S, PASO_S, 0.016]);
    cerca(da(16, 1001, 4000, 16), [0.016, PASO_S, PASO_S, 0.016]);
  });

  it("un equipo que dibuja menos de una vez por segundo no estira el show: pierde solo los dos primeros", () => {
    cerca(da(...Array<number>(30).fill(1300)), [PASO_S, PASO_S, ...Array<number>(28).fill(1.3)]);
    // Hasta el que dibuja cada cuatro segundos va con el reloj desde el cuarto.
    for (const ms of [1100, 2000, 3000, HUECO_SEGURO_MS]) {
      cerca(da(...Array<number>(8).fill(ms)), [PASO_S, PASO_S, Math.min(ms, TOPE_AL_EMPEZAR_MS) / 1000, ...Array<number>(5).fill(ms / 1000)]);
    }
  });

  it("al empezar a repartir no entrega de golpe una traba entera", () => {
    expect(TOPE_AL_EMPEZAR_MS).toBeGreaterThanOrEqual(1300);
    expect(TOPE_AL_EMPEZAR_MS).toBeLessThanOrEqual(1500);
    cerca(da(3000, 3000, 3000, 16), [PASO_S, PASO_S, TOPE_AL_EMPEZAR_MS / 1000, 0.016]);
    // El tope es del primero que se reparte, aunque el tercero haya sido un hueco de los que nunca se reparten.
    cerca(da(5000, 5000, 5000, 3000, 3000), [PASO_S, PASO_S, PASO_S, TOPE_AL_EMPEZAR_MS / 1000, 3]);
    // Y los pasos siguen siendo los de siempre: ninguno pasa de 0,05 s.
    const r = new Repartidor();
    for (const ms of [3000, 3000, 3000, 3000]) expect(Math.max(...r.pasos(ms))).toBeLessThanOrEqual(PASO_S + 1e-9);
  });

  it("un cuadro normal vuelve la cuenta a cero", () => {
    cerca(da(2000, 2000, 16, 2000, 2000, 16), [PASO_S, PASO_S, 0.016, PASO_S, PASO_S, 0.016]);
    // También después de haber repartido: el que se alivia y se vuelve a trabar empieza de nuevo.
    cerca(da(1300, 1300, 1300, 1300, 16, 1300, 1300, 1300), [PASO_S, PASO_S, 1.3, 1.3, 0.016, PASO_S, PASO_S, 1.3]);
  });

  it("alternar uno de 900 y uno de 1.100 ms pierde los largos, como antes: el normal corta la cuenta", () => {
    cerca(da(900, 1100, 900, 1100, 900, 1100), [0.9, PASO_S, 0.9, PASO_S, 0.9, PASO_S]);
  });

  it("con la pestaña escondida el show espera, aunque el navegador siga dando cuadros sueltos, y al volver no salta", () => {
    const r = new Repartidor();
    for (let i = 0; i < 5; i++) expect(r.pasos(2000, true)).toEqual([PASO_S]);
    // Al volver, los dos primeros largos tampoco: los de la pestaña escondida no se cuentan.
    expect(r.pasos(2000)).toEqual([PASO_S]);
    expect(r.pasos(2000)).toEqual([PASO_S]);
    expect(r.pasos(HUECO_SEGURO_MS + 1)).toEqual([PASO_S]);
    // Esconderla en medio de los largos vuelve la cuenta a cero.
    const otro = new Repartidor();
    for (const [ms, oculta] of [[2000, false], [2000, false], [2000, true], [2000, false], [2000, false]] as const) expect(otro.pasos(ms, oculta)).toEqual([PASO_S]);
  });
});

describe("darLosPasos: los pasos de un cuadro, sin espiral", () => {
  /** Corre `pasos` donde cada uno cuesta `cuesta` ms de cálculo. */
  const correr = (pasos: readonly number[], cuesta: number): { dados: number[]; intermedios: boolean[]; ms: number } => {
    let ms = 0;
    const dados: number[] = [], intermedios: boolean[] = [];
    darLosPasos(pasos, (s) => {
      ms += cuesta;
      dados.push(s);
      intermedios.push(pasoIntermedio());
    }, () => ms);
    return { dados, intermedios, ms };
  };

  it("los da todos, en orden, y solo el último dibuja el 3D", () => {
    const pasos = pasosDelCuadro(250);
    const r = correr(pasos, 5);
    expect(r.dados).toEqual(pasos);
    expect(r.intermedios).toEqual([true, true, true, true, false]);
    expect(correr([0], 5).dados).toEqual([0]);
  });

  it("en un equipo lento donde el paso cuesta menos de lo que dura los da todos: el show no se estira", () => {
    const pasos = pasosDelCuadro(950);
    expect(correr(pasos, 45).dados).toEqual(pasos);
  });

  it("donde un paso cuesta más de lo que dura, un cuadro no pide más que el anterior: el tiempo se estabiliza", () => {
    let ms = 200;
    for (let i = 0; i < 30; i++) ms = correr(pasosDelCuadro(ms), 70).ms;
    expect(ms).toBeLessThanOrEqual(600);
    // Y el último paso, el que dibuja, va siempre.
    expect(correr(pasosDelCuadro(900), 500).intermedios).toEqual([true, false]);
  });
});

import { describe, expect, it } from "vitest";
import { LLAMA_SCALE, RACE_FINISH, RACE_SECONDS, WHEEL_SLICES, raceX, wheelRotation } from "./escenas";

/**
 * Las vistas previas muestran la acción y nunca un resultado (issue #116, revisión del pedido 465): el show no decide
 * nada, y una vista previa con un carril que gana siempre o una ruleta que frena siempre en el mismo gajo parece una
 * carrera arreglada. Estas pruebas miran las cuentas puras de la carrera y de la ruleta, sin dibujar.
 */

const LANES = [0, 1, 2];
const TURNS = [0, 1, 2, 3, 4, 5];
/** La punta del hocico de la llama: el dibujo mide 22 de la cola al hocico. */
const nose = (x: number): number => x + 22 * LLAMA_SCALE;
/** El carril que va adelante a los `t` segundos. */
const leader = (t: number, turn: number): number => LANES.reduce((best, lane) => (raceX(lane, t, turn) > raceX(best, t, turn) ? lane : best), 0);

describe("la carrera de la vista previa", () => {
  it("nadie llega a la meta, ni siquiera si la escena siguiera después del corte", () => {
    for (const turn of TURNS)
      for (let t = 0; t <= 30; t += 0.01)
        for (const lane of LANES) expect(nose(raceX(lane, t, turn)), `carril ${lane}, ${t.toFixed(2)} s`).toBeLessThan(RACE_FINISH - 30);
  });

  it("corren a la misma velocidad: largan parejas y llegan parejas al corte", () => {
    for (const turn of TURNS) {
      for (const t of [0, RACE_SECONDS]) {
        const xs = LANES.map((lane) => raceX(lane, t, turn));
        expect(Math.max(...xs) - Math.min(...xs), `${t} s`).toBeLessThan(0.01);
      }
    }
  });

  it("se pasan: cada carril va adelante el mismo tiempo y la punta cambia varias veces", () => {
    for (const turn of TURNS) {
      const time = [0, 0, 0];
      let changes = 0;
      let before = leader(0.001, turn);
      const step = 0.001;
      for (let t = step; t < RACE_SECONDS; t += step) {
        const now = leader(t, turn);
        time[now] = time[now]! + step;
        if (now !== before) changes++;
        before = now;
      }
      for (const lane of LANES) expect(time[lane]! / RACE_SECONDS, `carril ${lane}, vuelta ${turn}`).toBeCloseTo(1 / 3, 1);
      expect(changes, `vuelta ${turn}`).toBeGreaterThanOrEqual(5);
    }
  });

  it("la distancia entre la primera y la última se ve a mitad de carrera", () => {
    const xs = LANES.map((lane) => raceX(lane, RACE_SECONDS / 2, 0));
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(12);
  });

  it("de una apertura a la otra cambia quién arranca adelante", () => {
    expect(new Set([0, 1, 2].map((turn) => leader(1, turn))).size).toBe(3);
  });
});

describe("la ruleta de la vista previa", () => {
  /** El gajo que queda debajo del puntero, arriba. Los colores se repiten cada seis gajos. */
  const slice = (t: number, turn: number): number => {
    const width = (Math.PI * 2) / WHEEL_SLICES;
    const angle = (((-Math.PI / 2 - wheelRotation(t, turn)) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    return Math.floor(angle / width);
  };

  it("frena sin llegar a pararse: al corte todavía gira, así que no elige ningún gajo", () => {
    for (const turn of TURNS) {
      const speed = (wheelRotation(RACE_SECONDS + 0.05, turn) - wheelRotation(RACE_SECONDS - 0.05, turn)) / 0.1;
      expect(speed, `vuelta ${turn}`).toBeGreaterThan(0.4);
      expect(wheelRotation(0.1, turn) - wheelRotation(0, turn), "arranca rápido").toBeGreaterThan(speed * 0.1 * 5);
    }
  });

  it("no queda en el mismo color de una apertura a la otra", () => {
    const colors = TURNS.map((turn) => slice(RACE_SECONDS, turn) % 6);
    expect(new Set(colors).size).toBe(6);
  });
});

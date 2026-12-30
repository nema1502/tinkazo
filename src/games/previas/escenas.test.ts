import { describe, expect, it } from "vitest";
import {
  BOLILLAS_HOLE, BOLILLAS_PEOPLE, BOLILLAS_SHOTS, HOLE_RX, LLAMA_SCALE, RACE_FINISH, RACE_HORIZON, RACE_LANE_GAP, RACE_LANE_TOP,
  RACE_SECONDS, WHEEL_SLICES, bolillasMarbles, bolillasPeople, raceX, wheelRotation,
} from "./escenas";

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
  it("nadie llega a la meta: queda a más de un cuerpo, ni siquiera si la escena siguiera después del corte", () => {
    for (const turn of TURNS)
      for (let t = 0; t <= 30; t += 0.01)
        for (const lane of LANES) expect(nose(raceX(lane, t, turn)), `carril ${lane}, ${t.toFixed(2)} s`).toBeLessThan(RACE_FINISH - 22 * LLAMA_SCALE);
  });

  it("las llamas se ven grandes y no se tocan entre carriles, ni con los cerros, ni se salen del dibujo", () => {
    // El dibujo de la llama va de la oreja (2 por encima de su origen) a las patas (24 por debajo), y la línea del carril
    // va justo debajo de las patas.
    expect(LLAMA_SCALE).toBeGreaterThanOrEqual(0.95);
    expect(RACE_LANE_GAP - 26 * LLAMA_SCALE, "hueco entre una llama y la del carril de abajo").toBeGreaterThanOrEqual(4);
    expect(RACE_LANE_TOP - 2 * LLAMA_SCALE, "la oreja de arriba, debajo de los cerros").toBeGreaterThan(RACE_HORIZON);
    expect(RACE_LANE_TOP + 2 * RACE_LANE_GAP + 25 * LLAMA_SCALE, "la línea del último carril, dentro del dibujo").toBeLessThan(180);
  });

  it("siempre avanzan: la que afloja no se queda quieta ni retrocede", () => {
    const dt = 0.01;
    for (const turn of TURNS)
      for (let t = 0; t + dt <= RACE_SECONDS; t += dt)
        for (const lane of LANES) expect((raceX(lane, t + dt, turn) - raceX(lane, t, turn)) / dt, `carril ${lane}, ${t.toFixed(2)} s`).toBeGreaterThan(5);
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

  it("la distancia entre la primera y la última se ve a mitad de carrera: más de medio cuerpo", () => {
    const xs = LANES.map((lane) => raceX(lane, RACE_SECONDS / 2, 0));
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(11 * LLAMA_SCALE);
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

describe("Bolillas de la vista previa", () => {
  const inHole = (t: number, turn: number): number[] => bolillasMarbles(t, turn).filter((m) => !m.air && Math.hypot(m.x - BOLILLAS_HOLE.x, m.y - BOLILLAS_HOLE.y) < HOLE_RX / 2).map((m) => m.who);

  it("nada atraviesa nada, aunque la escena siguiera después del corte", () => {
    for (const turn of TURNS)
      for (let t = 0; t <= 30; t += 0.01) {
        const seen = bolillasMarbles(t, turn).filter((m) => !m.air);
        for (let i = 0; i < seen.length; i++)
          for (let j = i + 1; j < seen.length; j++) {
            const a = seen[i]!, b = seen[j]!;
            expect(Math.hypot(a.x - b.x, a.y - b.y), `vuelta ${turn}, ${t.toFixed(2)} s`).toBeGreaterThanOrEqual(a.r + b.r - 0.2);
          }
      }
  });

  it("cuenta la regla: la primera entra, la segunda la saca y se queda en su lugar, y la tercera no le da", () => {
    for (const turn of TURNS) {
      expect(inHole(1.6, turn)).toEqual([turn % BOLILLAS_PEOPLE]);
      expect(inHole(4.6, turn)).toEqual([(turn + 1) % BOLILLAS_PEOPLE]);
      expect(inHole(RACE_SECONDS, turn)).toEqual([(turn + 1) % BOLILLAS_PEOPLE]);
    }
  });

  it("no muestra un ganador: al corte alguien está en el hoyo y todavía hay tres sin tirar, aunque la escena siguiera", () => {
    for (const turn of TURNS)
      for (const t of [RACE_SECONDS, 30]) {
        const people = bolillasPeople(t, turn);
        expect(people.filter((p) => p.place === "bench"), `vuelta ${turn}, ${t} s`).toHaveLength(BOLILLAS_PEOPLE - BOLILLAS_SHOTS);
        expect(people.filter((p) => p.place === "hole")).toHaveLength(1);
        expect(people.filter((p) => p.place === "grass")).toHaveLength(BOLILLAS_SHOTS - 1);
      }
  });

  it("de una apertura a la otra queda otra persona en el hoyo", () => {
    expect(new Set(TURNS.map((turn) => inHole(RACE_SECONDS, turn)[0])).size).toBe(TURNS.length);
  });

  it("nadie desaparece ni se sale del dibujo, y quien ya tiró tiene la suya en la mano", () => {
    for (const turn of TURNS)
      for (let t = 0; t <= RACE_SECONDS; t += 0.05) {
        const people = bolillasPeople(t, turn), marbles = bolillasMarbles(t, turn);
        expect(new Set(marbles.map((m) => m.who)).size).toBe(BOLILLAS_PEOPLE);
        for (const m of [...marbles, ...people.map((p) => ({ x: p.x, y: p.y - 12, r: 12 }))]) expect(m.x > m.r && m.x < 320 - m.r && m.y > m.r && m.y < 180 - m.r, `${t.toFixed(2)} s`).toBe(true);
      }
    for (const m of bolillasMarbles(RACE_SECONDS, 0).filter((_, k) => k !== 1)) expect(m.air).toBe(true);
  });

  it("ya se mueve en el primer segundo", () => {
    const at = (t: number): string => bolillasMarbles(t, 0).map((m) => `${m.x.toFixed(1)} ${m.y.toFixed(1)}`).join();
    expect(at(0.3)).not.toBe(at(0.8));
  });
});

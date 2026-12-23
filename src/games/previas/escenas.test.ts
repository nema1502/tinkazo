import { describe, expect, it } from "vitest";
import {
  BOLILLAS_CENTER, BOLILLAS_RX, BOLILLAS_RY, BOLILLAS_SHOTS, LLAMA_SCALE, RACE_FINISH, RACE_HORIZON, RACE_LANE_GAP, RACE_LANE_TOP,
  RACE_SECONDS, STAIN_R, WHEEL_SLICES, bolillasMarbles, bolillasOwners, bolillasStains, raceX, wheelRotation,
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
  const inside = (p: { x: number; y: number }): boolean =>
    ((p.x - BOLILLAS_CENTER.x) / BOLILLAS_RX) ** 2 + ((p.y - BOLILLAS_CENTER.y) / BOLILLAS_RY) ** 2 <= 1;

  it("nada atraviesa nada: ni las canicas entre sí ni la de la mano, aunque la escena siguiera después del corte", () => {
    for (const turn of TURNS)
      for (let t = 0; t <= 30; t += 0.01) {
        const seen = bolillasMarbles(t, turn).filter((m) => m.alpha > 0.05);
        for (let i = 0; i < seen.length; i++)
          for (let j = i + 1; j < seen.length; j++) {
            const a = seen[i]!, b = seen[j]!;
            expect(Math.hypot(a.x - b.x, a.y - b.y), `vuelta ${turn}, ${t.toFixed(2)} s`).toBeGreaterThanOrEqual(a.r + b.r - 0.01);
          }
      }
  });

  it("no muestra un ganador: al corte quedan tres canicas adentro y nunca una sola, aunque la escena siguiera", () => {
    for (const turn of TURNS)
      for (const t of [RACE_SECONDS, 30]) {
        const left = bolillasMarbles(t, turn).filter((m) => m.who >= 0 && inside(m));
        expect(left, `vuelta ${turn}, ${t} s`).toHaveLength(6 - BOLILLAS_SHOTS);
      }
  });

  it("de una apertura a la otra salen otras canicas: ninguna queda siempre", () => {
    const left = TURNS.map((turn) => bolillasMarbles(RACE_SECONDS, turn).filter((m) => m.who >= 0 && inside(m)).map((m) => m.who));
    expect(new Set(left.map((l) => l.join())).size).toBe(TURNS.length);
    for (let i = 0; i < 6; i++) expect(left.every((l) => l.includes(i)), `canica ${i}`).toBe(false);
  });

  it("la de la mano entra desde afuera de la tiza y ya se mueve en el primer cuadro, y las que salen terminan afuera", () => {
    for (const turn of TURNS) {
      const start = bolillasMarbles(0, turn).find((m) => m.who === -1)!;
      const next = bolillasMarbles(0.1, turn).find((m) => m.who === -1)!;
      expect(inside(start)).toBe(false);
      expect(Math.hypot(next.x - start.x, next.y - start.y)).toBeGreaterThan(5);
      expect(bolillasMarbles(30, turn).filter((m) => m.who >= 0 && !inside(m))).toHaveLength(BOLILLAS_SHOTS);
    }
  });

  it("la que sale rebota en la tiza y vuelve a su dueño, que la levanta: queda en su mano y su color, delante de él", () => {
    for (const turn of TURNS) {
      const owners = bolillasOwners(RACE_SECONDS, turn), marbles = bolillasMarbles(RACE_SECONDS, turn), stains = bolillasStains(RACE_SECONDS, turn);
      expect(owners).toHaveLength(6);
      expect(owners.filter((p) => p.raised === 1).map((p) => p.who).sort()).toEqual(stains.map((s) => s.who).sort());
      expect(bolillasOwners(0, turn).every((p) => p.raised === 0)).toBe(true);
      for (const p of owners) {
        expect(inside(p)).toBe(false);
        expect(p.y).toBeGreaterThan(30);
        if (!p.raised) continue;
        const suya = marbles.find((m) => m.who === p.who)!, color = stains.find((s) => s.who === p.who)!;
        expect(Math.abs(suya.x - p.x)).toBeLessThan(1);
        expect(p.y - suya.y).toBeGreaterThan(20);
        // Delante es más cerca del círculo, y a sus pies.
        expect(color.y).toBeGreaterThan(p.y);
        expect(Math.hypot(color.x - p.x, color.y - p.y)).toBeLessThan(STAIN_R);
      }
      // Y llegó rebotando: antes de subir tocó la tiza.
      for (const s of stains) {
        let toca = 9;
        for (let t = 0; t < RACE_SECONDS; t += 0.01) {
          const m = bolillasMarbles(t, turn).find((x) => x.who === s.who)!;
          if (!m.air) toca = Math.min(toca, Math.abs(Math.hypot((m.x - BOLILLAS_CENTER.x) / BOLILLAS_RX, (m.y - BOLILLAS_CENTER.y) / BOLILLAS_RY) - 1));
        }
        expect(toca).toBeLessThan(0.03);
      }
    }
  });

  it("nadie desaparece: la que sale se queda a la vista y deja su color en la sal hasta el corte", () => {
    for (const turn of TURNS) {
      let before = 0;
      for (let t = 0; t <= RACE_SECONDS; t += 0.05) {
        const marbles = bolillasMarbles(t, turn).filter((m) => m.who >= 0), stains = bolillasStains(t, turn);
        expect(marbles.every((m) => m.alpha === 1), `vuelta ${turn}, ${t.toFixed(2)} s`).toBe(true);
        for (const m of marbles) expect(m.x > m.r && m.x < 320 - m.r && m.y > m.r && m.y < 180 - m.r).toBe(true);
        // El color sale cuando la suya ya cruzó, del otro lado de la tiza, y lo ya pintado no se va.
        for (const s of stains) {
          expect(inside(s)).toBe(false);
          expect(inside(marbles.find((m) => m.who === s.who)!)).toBe(false);
        }
        expect(stains.length).toBeGreaterThanOrEqual(before);
        before = stains.length;
      }
      expect(before).toBe(BOLILLAS_SHOTS);
      expect(bolillasStains(RACE_SECONDS, turn).every((s) => s.r === STAIN_R)).toBe(true);
    }
  });
});

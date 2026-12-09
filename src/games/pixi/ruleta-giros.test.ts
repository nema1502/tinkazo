import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { GIROS_MAX, MARCA_PRIMERO, extraRuleta, girosDeLaRuleta, segundosRuleta } from "./ruleta-giros";
import { T_CROWN, TIEMPOS_LUGAR, TIEMPOS_ULTIMO } from "./wheel-beats";

/**
 * Cuántas veces gira la ruleta y cuánto promete el selector (`ruleta-giros.ts`). La tabla es la del encargo del issue
 * 424: lo que dice el selector en Rápido, Normal y Épico, con la cuenta de la sala.
 */

type Ritmo = "rapido" | "normal" | "epico";
const RITMOS: readonly Ritmo[] = ["rapido", "normal", "epico"];

// Si el equipo tiene WebGL: sin él dibuja el motor anterior, que gira una vez.
const gl = vi.hoisted(() => ({ hay: true }));
vi.mock("../webgl", () => ({ hasWebGL: () => gl.hay }));

let state: typeof import("../../state");
beforeAll(async () => {
  // `state.ts` lee la dirección al cargarse, y esta prueba corre en Node.
  vi.stubGlobal("location", { search: "" });
  state = await import("../../state");
});
afterAll(() => vi.unstubAllGlobals());

/** Lo que dice el selector para la ruleta con esa cantidad de premios y de personas, fuera del stand. */
const promesa = (p: Ritmo, premios: number, personas: number): number =>
  segundosRuleta(state.PACES[p], girosDeLaRuleta(premios, personas, false)) + (state.conCuenta(p) ? state.CUENTA_SECONDS : 0);

describe("cuántas veces gira la ruleta", () => {
  it("una con un premio, en el stand y cuando ganan todos", () => {
    expect(girosDeLaRuleta(1, 18, false)).toBe(1);
    expect(girosDeLaRuleta(0, 18, false)).toBe(1);
    expect(girosDeLaRuleta(3, 18, true)).toBe(1);
    expect(girosDeLaRuleta(18, 18, false)).toBe(1);
    expect(girosDeLaRuleta(3, 3, false)).toBe(1);
    expect(girosDeLaRuleta(2, 2, false)).toBe(1);
  });

  it("si no, una por premio hasta tres", () => {
    expect(girosDeLaRuleta(2, 18, false)).toBe(2);
    expect(girosDeLaRuleta(3, 18, false)).toBe(3);
    expect(girosDeLaRuleta(2, 3, false)).toBe(2);
    for (const premios of [4, 5, 8, 12, 20]) expect(girosDeLaRuleta(premios, 200, false)).toBe(GIROS_MAX);
    expect(GIROS_MAX).toBe(3);
  });

  it("lo que suma la cadena: la marca del 1.º, los giros del medio y el último, que termina en la corona", () => {
    expect(extraRuleta(1)).toBe(0);
    expect(extraRuleta(2)).toBeCloseTo(13.8, 9);
    expect(extraRuleta(3)).toBeCloseTo(25.4, 9);
    expect(extraRuleta(2)).toBeCloseTo(MARCA_PRIMERO + TIEMPOS_ULTIMO.fin, 9);
    expect(extraRuleta(3)).toBeCloseTo(MARCA_PRIMERO + TIEMPOS_LUGAR.fin + TIEMPOS_ULTIMO.fin, 9);
  });
});

describe("lo que promete el selector", () => {
  const tabla: Record<string, [number, number, number]> = {
    "1 premio": [20, 41, 48],
    "2 premios": [34, 55, 62],
    "3 premios o más": [45, 66, 73],
  };

  it("con 1, 2 y 3 premios o más, en los tres ritmos y con la cuenta", () => {
    for (const [i, p] of RITMOS.entries()) {
      expect(promesa(p, 1, 18), p).toBe(tabla["1 premio"]?.[i]);
      expect(promesa(p, 2, 18), p).toBe(tabla["2 premios"]?.[i]);
      for (const premios of [3, 5, 8]) expect(promesa(p, premios, 18), `${p} ${premios}`).toBe(tabla["3 premios o más"]?.[i]);
      // Veinte premios con más de veinte personas giran tres veces; veinte de veinte, una.
      expect(promesa(p, 20, 60), p).toBe(tabla["3 premios o más"]?.[i]);
      expect(promesa(p, 20, 20), p).toBe(tabla["1 premio"]?.[i]);
    }
  });

  it("con tantos premios como personas, lo de un premio", () => {
    for (const [i, p] of RITMOS.entries()) for (const n of [2, 3, 8, 18]) expect(promesa(p, n, n), `${p} ${n}`).toBe(tabla["1 premio"]?.[i]);
  });

  it("lo que dice el selector para la ruleta sale de los premios del show (paceSeconds)", () => {
    const { app } = state;
    const nombres = Array.from({ length: 18 }, (_, i) => `Persona ${i + 1}`);
    app.game = "wheel";
    app.frozen = { names: nombres, listHash: "00", ts: 0, at: "", prize: "", round: 1, numWinners: 3 };
    try {
      // Antes de sortear, en el sorteo normal los premios se ven de a uno: lo de un premio.
      app.drawn = null;
      state.setPremiosEnShow(1);
      expect(state.paceSeconds("normal")).toBe(41);
      // En el ensayo y en una campaña van todos juntos: lo dicen con la cantidad sellada.
      state.setPremiosEnShow(() => app.frozen?.numWinners ?? 1);
      expect([state.paceSeconds("rapido"), state.paceSeconds("normal"), state.paceSeconds("epico")]).toEqual([45, 66, 73]);
      // Con el resultado manda el resultado: de a uno con Siguiente premio, todos juntos sin él (el celular, Ver de nuevo).
      app.drawn = { beacon: { round: 1, randomness: "00", signature: "00" }, winners: [1, 2, 3], revelados: 1 };
      expect(state.paceSeconds("normal")).toBe(41);
      app.drawn = { beacon: { round: 1, randomness: "00", signature: "00" }, winners: [1, 2, 3] };
      expect(state.paceSeconds("normal")).toBe(66);
      app.drawn = { beacon: { round: 1, randomness: "00", signature: "00" }, winners: [1, 2] };
      expect(state.paceSeconds("normal")).toBe(55);
      // Ver de nuevo repite los lugares que la sala ya vio: un giro por cada uno, y promete eso.
      state.setRepeticion(true);
      app.drawn = { beacon: { round: 1, randomness: "00", signature: "00" }, winners: [1, 2, 3], revelados: 2 };
      expect(state.paceSeconds("normal")).toBe(55);
      app.drawn = { beacon: { round: 1, randomness: "00", signature: "00" }, winners: [1, 2, 3], revelados: 3 };
      expect(state.paceSeconds("normal")).toBe(66);
      app.drawn = { beacon: { round: 1, randomness: "00", signature: "00" }, winners: [1, 2, 3], revelados: 1 };
      expect(state.paceSeconds("normal")).toBe(41);
      state.setRepeticion(false);
      app.drawn = { beacon: { round: 1, randomness: "00", signature: "00" }, winners: [1, 2, 3], revelados: 3 };
      expect(state.paceSeconds("normal")).toBe(41);
      // Sin WebGL dibuja el motor anterior, que gira una vez; y el celular sin la marca de la cadena, también.
      app.drawn = { beacon: { round: 1, randomness: "00", signature: "00" }, winners: [1, 2, 3] };
      gl.hay = false;
      expect(state.paceSeconds("normal")).toBe(41);
      gl.hay = true;
      state.setCadenaEnElShow(false);
      expect(state.paceSeconds("normal")).toBe(41);
      state.setCadenaEnElShow(true);
      expect(state.paceSeconds("normal")).toBe(66);
      // Otro juego, lo de siempre.
      app.game = "trompo";
      expect(state.paceSeconds("normal")).toBe(41);
    } finally {
      gl.hay = true;
      state.setCadenaEnElShow(true);
      state.setRepeticion(false);
      state.setPremiosEnShow(1);
      app.frozen = null;
      app.drawn = null;
      app.game = "race";
    }
  });

  it("la escena fija con tres premios, sin tarjeta ni cuenta, dura cerca de lo prometido", () => {
    // El primer giro, estirado como el de un premio (con el tope de estiramiento en Épico), la cadena y el sostén del cartel.
    const SOSTEN = 3;
    const esperado: Record<Ritmo, [number, number]> = { rapido: [45.4, 45], normal: [63.4, 63], epico: [67.1, 70] };
    for (const p of RITMOS) {
      state.forzarRitmo(p);
      state.setCardSeconds(0);
      state.setGameLength(T_CROWN, SOSTEN);
      const real = T_CROWN * state.paceFactor() + extraRuleta(3) + SOSTEN;
      expect(real, p).toBeCloseTo(esperado[p][0], 1);
      expect(segundosRuleta(state.PACES[p], 3), p).toBe(esperado[p][1]);
      // Dentro del 20 % que aceptan los auditores.
      expect(Math.abs(real - esperado[p][1]) / esperado[p][1]).toBeLessThan(0.2);
    }
    state.forzarRitmo(null);
    state.setGameLength(0);
  });
});

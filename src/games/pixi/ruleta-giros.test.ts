import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ENTRE_TINKAZOS, FLECHAS_MAX, extraRuleta, flechasDeLaRuleta, horasDeLaRuleta, segundosRuleta } from "./ruleta-giros";
import { T_CROWN, T_LOCK } from "./wheel-beats";
import { OLA, T_TINC } from "./wheel-historia";

/**
 * Cuántas flechas lleva la ruleta, a qué hora es cada tinkazo y cuánto promete el selector (`ruleta-giros.ts`) en Rápido, Normal y
 * Épico, con la cuenta de la sala.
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
  segundosRuleta(state.PACES[p], flechasDeLaRuleta(premios, personas, false)) + (state.conCuenta(p) ? state.CUENTA_SECONDS : 0);

describe("cuántas flechas lleva la ruleta", () => {
  it("una con un premio, en el stand y cuando ganan todos", () => {
    for (const [premios, personas, stand] of [[1, 18, false], [0, 18, false], [3, 18, true], [18, 18, false], [3, 3, false], [2, 2, false]] as const) expect(flechasDeLaRuleta(premios, personas, stand)).toBe(1);
  });

  it("de dos a diez, una por premio, y con más, o si gana más de la mitad de la gente, las tres del podio", () => {
    for (let k = 2; k <= FLECHAS_MAX; k++) expect(flechasDeLaRuleta(k, 60, false)).toBe(k);
    for (const k of [11, 12, 40]) expect(flechasDeLaRuleta(k, 200, false)).toBe(3);
    expect(flechasDeLaRuleta(2, 3, false)).toBe(2);
    expect(flechasDeLaRuleta(3, 4, false)).toBe(3);
    expect(flechasDeLaRuleta(6, 12, false)).toBe(6);
    expect(flechasDeLaRuleta(7, 12, false)).toBe(3);
  });

  it("los tinkazos van del último lugar al primero, con menos de un segundo entre cada uno, y suman menos de dos en total", () => {
    for (const personas of [5, 12, 60, 200]) for (let premios = 1; premios < Math.min(personas, 41); premios++) for (const f of [0.5, 0.77, 1.79, 2.2]) {
      const flechas = flechasDeLaRuleta(premios, personas, false), h = horasDeLaRuleta(premios, flechas, f), caso = `${premios} de ${personas}`;
      expect(h.tinkazos[0]).toBe(T_TINC);
      expect((h.corona - T_CROWN) * f, caso).toBeCloseTo(extraRuleta(flechas), 9);
      expect(extraRuleta(flechas)).toBeLessThan(2);
      h.tinkazos.forEach((x, i) => i && expect((x - (h.tinkazos[i - 1] as number)) * f, caso).toBeLessThanOrEqual(ENTRE_TINKAZOS + 1e-9));
      // El del primer lugar es el último, y el golpe va justo cuando su ola llega a los cerros.
      expect(h.de(0)).toBe(h.tinkazos.at(-1));
      expect(h.corona - h.de(0)).toBeCloseTo(OLA, 9);
      for (let k = 1; k < premios; k++) {
        expect(h.de(k), caso).toBeLessThanOrEqual(h.de(k - 1));
        expect(h.de(k)).toBeGreaterThan(T_LOCK);
        expect(h.tinkazos).toContain(h.de(k));
      }
    }
  });

  it("con un premio, las horas de siempre", () => {
    expect(horasDeLaRuleta(1, 1, 1.79)).toMatchObject({ tinkazos: [T_TINC], corona: T_CROWN });
    expect([1, 2, 3, 4, 10].map(extraRuleta)).toEqual([0, 0.8, 1.6, 1.6, 1.6]);
  });
});

describe("lo que promete el selector", () => {
  const tabla: Record<string, [number, number, number]> = {
    "1 premio": [20, 41, 48],
    "2 premios": [21, 42, 49],
    "3 premios o más": [22, 43, 50],
  };

  it("con 1, 2 y 3 premios o más, en los tres ritmos y con la cuenta", () => {
    for (const [i, p] of RITMOS.entries()) {
      expect(promesa(p, 1, 18), p).toBe(tabla["1 premio"]?.[i]);
      expect(promesa(p, 2, 18), p).toBe(tabla["2 premios"]?.[i]);
      for (const premios of [3, 5, 8]) expect(promesa(p, premios, 18), `${p} ${premios}`).toBe(tabla["3 premios o más"]?.[i]);
      // Veinte premios con más de veinte personas llevan tres flechas; veinte de veinte, una.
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
      expect([state.paceSeconds("rapido"), state.paceSeconds("normal"), state.paceSeconds("epico")]).toEqual([22, 43, 50]);
      // Con el resultado manda el resultado: de a uno con Siguiente premio, todos juntos sin él (el celular, Ver de nuevo).
      app.drawn = { beacon: { round: 1, randomness: "00", signature: "00" }, winners: [1, 2, 3], revelados: 1 };
      expect(state.paceSeconds("normal")).toBe(41);
      app.drawn = { beacon: { round: 1, randomness: "00", signature: "00" }, winners: [1, 2, 3] };
      expect(state.paceSeconds("normal")).toBe(43);
      app.drawn = { beacon: { round: 1, randomness: "00", signature: "00" }, winners: [1, 2] };
      expect(state.paceSeconds("normal")).toBe(42);
      // Ver de nuevo repite los lugares que la sala ya vio: una flecha por cada uno, y promete eso.
      state.setRepeticion(true);
      app.drawn = { beacon: { round: 1, randomness: "00", signature: "00" }, winners: [1, 2, 3], revelados: 2 };
      expect(state.paceSeconds("normal")).toBe(42);
      app.drawn = { beacon: { round: 1, randomness: "00", signature: "00" }, winners: [1, 2, 3], revelados: 3 };
      expect(state.paceSeconds("normal")).toBe(43);
      app.drawn = { beacon: { round: 1, randomness: "00", signature: "00" }, winners: [1, 2, 3], revelados: 1 };
      expect(state.paceSeconds("normal")).toBe(41);
      state.setRepeticion(false);
      app.drawn = { beacon: { round: 1, randomness: "00", signature: "00" }, winners: [1, 2, 3], revelados: 3 };
      expect(state.paceSeconds("normal")).toBe(41);
      // Sin WebGL dibuja el motor anterior, con una sola flecha; y el celular que ve los premios de a uno, también.
      app.drawn = { beacon: { round: 1, randomness: "00", signature: "00" }, winners: [1, 2, 3] };
      gl.hay = false;
      expect(state.paceSeconds("normal")).toBe(41);
      gl.hay = true;
      state.setCadenaEnElShow(false);
      expect(state.paceSeconds("normal")).toBe(41);
      state.setCadenaEnElShow(true);
      expect(state.paceSeconds("normal")).toBe(43);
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

  it("promete lo del juego que se juega: con más premios que agujeros el sapo sale en la ruleta, y una ruleta con más de 200, en la carrera", () => {
    const { app } = state;
    for (const p of RITMOS) {
      expect(state.segundosDelShow(p, "sapo", 60, 13), p).toBe(state.segundosDelShow(p, "wheel", 60, 13));
      expect(state.segundosDelShow(p, "sapo", 60, 12), p).not.toBe(state.segundosDelShow(p, "wheel", 60, 12));
      expect(state.segundosDelShow(p, "wheel", 260, 3), p).toBe(state.segundosDelShow(p, "race", 260, 3));
      // Sin gente todavía, igual.
      expect(state.segundosDelShow(p, "sapo", null, 13), p).toBe(state.segundosDelShow(p, "wheel", null, 13));
    }
    app.game = "sapo";
    app.frozen = { names: Array.from({ length: 60 }, (_, i) => `Persona ${i + 1}`), listHash: "00", ts: 0, at: "", prize: "", round: 1, numWinners: 13 };
    try {
      state.setPremiosEnShow(13);
      expect(state.paceSeconds("normal")).toBe(43);
      // De a uno también es la ruleta, porque el sorteo entero tiene trece premios: una flecha en cada show.
      state.setPremiosEnShow(1);
      expect(state.paceSeconds("normal")).toBe(state.segundosDelShow("normal", "wheel", 60, 1));
      app.frozen.numWinners = 3;
      app.frozen.names = Array.from({ length: 260 }, (_, i) => `Persona ${i + 1}`);
      app.game = "wheel";
      expect(state.paceSeconds("normal")).toBe(state.segundosDelShow("normal", "race", 260, 1));
    } finally {
      state.setPremiosEnShow(1);
      app.frozen = null;
      app.game = "race";
    }
  });

  it("antes de sellar promete lo que se está armando, y con la lista sellada ya no pregunta", () => {
    const { app } = state;
    let armado: import("../../state").SorteoPorArmar | null = { juego: "wheel", personas: 18, premios: 3 };
    state.setSorteoPorArmar(() => armado);
    try {
      expect(state.paceSeconds("normal")).toBe(43);
      armado = { ...armado, premios: 1 };
      expect(state.paceSeconds("normal")).toBe(41);
      // Sin nada que elegir, como siempre.
      armado = null;
      app.game = "trompo";
      expect(state.paceSeconds("normal")).toBe(state.segundosDelShow("normal", "trompo", null, 1));
      armado = { juego: "wheel", personas: 18, premios: 3 };
      app.game = "wheel";
      app.frozen = { names: Array.from({ length: 18 }, (_, i) => `Persona ${i + 1}`), listHash: "00", ts: 0, at: "", prize: "", round: 1, numWinners: 3 };
      expect(state.paceSeconds("normal")).toBe(41);
    } finally {
      state.setSorteoPorArmar(null);
      app.frozen = null;
      app.game = "race";
    }
  });

  it("la escena fija con tres premios, sin tarjeta ni cuenta, dura cerca de lo prometido", () => {
    // El giro, estirado como el de un premio (con el tope de estiramiento en Épico), los tinkazos de más y el sostén del cartel.
    const SOSTEN = 3;
    const esperado: Record<Ritmo, [number, number]> = { rapido: [21.6, 22], normal: [39.6, 40], epico: [43.3, 47] };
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

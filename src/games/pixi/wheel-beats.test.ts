import { describe, expect, it } from "vitest";
import { MIN_STRETCH } from "../../estiramiento";
import { MARCA_PRIMERO, extraRuleta } from "./ruleta-giros";
import { COMPLETO, ENTRE_LINEAS_S, FALSA, LINEA_TRAS_UN_NOMBRE, T_BRAKE, T_CREEP, T_CROWN, T_HOLD, T_LOCK, T_SETTLE, T_SPIN, T_WIND, TIEMPOS_LUGAR, TIEMPOS_ULTIMO, beatFor, cameraBeats, lineaTrasElAmague, type TiemposGiro } from "./wheel-beats";
import { paradaMinima } from "./wheel-motion";

describe.each([false, true])("cameraBeats (falsa=%s)", (falsa) => {
  const beats = cameraBeats(falsa);
  const shakes = beats.filter((b) => b.kind === "shake");

  it("has exactly one shake", () => {
    expect(shakes).toHaveLength(1);
  });

  it("shakes only once the real winner is locked, never at the false stop", () => {
    const s = shakes[0]!;
    expect(s.at).toBeGreaterThanOrEqual(T_LOCK);
    expect(s.strength).toBeGreaterThan(0);
    for (const b of beats) if (b.at < T_LOCK) expect(b.kind).not.toBe("shake");
    // no shake while the decoy is still showing
    expect(s.at).toBeGreaterThan(T_HOLD + FALSA);
  });

  it("is time-ordered, finite and has no shake pair closer than 1 s", () => {
    for (let i = 0; i < beats.length; i++) {
      const b = beats[i]!;
      expect(Number.isFinite(b.at)).toBe(true);
      expect(Number.isFinite(b.strength)).toBe(true);
      if (i > 0) expect(b.at).toBeGreaterThanOrEqual(beats[i - 1]!.at);
    }
    for (let i = 1; i < shakes.length; i++) expect(shakes[i]!.at - shakes[i - 1]!.at).toBeGreaterThanOrEqual(1);
  });

  it("crown carries the shake", () => {
    expect(shakes[0]!.at).toBe(T_CROWN);
    expect(beatFor(falsa, "crown")?.kind).toBe("shake");
  });
});

describe("tease beat", () => {
  it("exists only in the falsa arc, is not a shake, and sits at the false stop", () => {
    const tease = cameraBeats(true).filter((b) => b.reason === "tease");
    expect(tease).toHaveLength(1);
    expect(tease[0]!.kind).not.toBe("shake");
    expect(tease[0]!.at).toBe(T_HOLD + FALSA);
    expect(cameraBeats(false).some((b) => b.reason === "tease")).toBe(false);
  });

  it("lock beat is not a shake in either arc", () => {
    for (const f of [false, true]) expect(beatFor(f, "lock")?.kind).not.toBe("shake");
  });
});

describe("los tramos de cada giro (issue 424)", () => {
  it("el giro de siempre son las constantes de hoy, con los mismos valores", () => {
    expect([T_WIND, T_SPIN, T_BRAKE, T_CREEP, T_HOLD, T_SETTLE, T_LOCK, T_CROWN, FALSA]).toEqual([1.2, 2.6, 4.2, 10.0, 14.4, 15.6, 16.8, 17.6, 0.75]);
    expect(COMPLETO).toEqual({ wind: 1.2, spin: 2.6, brake: 4.2, creep: 10.0, hold: 14.4, settle: 15.6, lock: 16.8, marca: 17.6, fin: 17.6, falsa: 0.75 });
  });

  it.each([
    ["COMPLETO", COMPLETO],
    ["TIEMPOS_LUGAR", TIEMPOS_LUGAR],
    ["TIEMPOS_ULTIMO", TIEMPOS_ULTIMO],
  ] as [string, TiemposGiro][])("%s va en orden y la parada falsa termina antes de la traba", (_n, ti) => {
    const orden = [0, ti.wind, ti.spin, ti.brake, ti.creep, ti.hold, ti.settle, ti.lock, ti.marca, ti.fin];
    for (let i = 1; i < orden.length; i++) expect(orden[i] as number).toBeGreaterThanOrEqual(orden[i - 1] as number);
    expect(ti.falsa).toBeGreaterThan(0);
    expect(ti.hold + ti.falsa).toBeLessThan(ti.lock);
  });

  it("en los giros de lugar el amague termina 0,8 s antes de la traba, y la marca llega medio segundo después", () => {
    for (const ti of [TIEMPOS_LUGAR, TIEMPOS_ULTIMO]) {
      expect(ti.lock - (ti.hold + ti.falsa)).toBeCloseTo(0.8, 9);
      expect(ti.settle).toBeCloseTo(ti.hold + ti.falsa, 9);
      expect(ti.marca - ti.lock).toBeCloseTo(0.5, 9);
    }
    // El último es igual hasta el último tramo.
    for (const k of ["wind", "spin", "brake", "creep", "formaFalsa", "arrastreMinimo"] as const) expect(TIEMPOS_ULTIMO[k]).toBe(TIEMPOS_LUGAR[k]);
  });

  it("se traban o amagan al 65 % del último tramo, como el giro de siempre", () => {
    // Lo que queda para después de trabarse decide cuántas veces pasa al gajo siguiente: con menos, el último nombrado
    // ganaba más que en el primer giro (`wheel-lugares.test.ts`).
    const resto = (ti: TiemposGiro): number => (ti.lock - ti.hold) / (ti.lock - ti.creep);
    for (const ti of [TIEMPOS_LUGAR, TIEMPOS_ULTIMO]) expect(resto(ti)).toBeCloseTo(resto(COMPLETO), 2);
  });

  it("la línea de que se movió sale 0,3 s reales o más después de la de la parada, con cualquier ritmo", () => {
    // Vuelta 7 de la revisión: en el giro de siempre eran 0,5 s de juego fijos, que con el estiramiento mínimo daban 0,275 s
    // reales, por debajo de lo que el auditor exigente da por pisado. El giro de siempre va en segundos de juego, que el
    // selector nunca acorta por debajo de `MIN_STRETCH`, y los giros de lugar en segundos reales, donde la línea de la
    // parada puede esperar `LINEA_TRAS_UN_NOMBRE` después de trabarse.
    expect(lineaTrasElAmague(COMPLETO) * MIN_STRETCH).toBeGreaterThanOrEqual(ENTRE_LINEAS_S - 1e-12);
    expect(paradaMinima(COMPLETO) * MIN_STRETCH).toBeGreaterThanOrEqual(ENTRE_LINEAS_S - 1e-12);
    for (const ti of [TIEMPOS_LUGAR, TIEMPOS_ULTIMO]) {
      expect(lineaTrasElAmague(ti)).toBeGreaterThanOrEqual(ENTRE_LINEAS_S);
      expect(paradaMinima(ti)).toBeGreaterThanOrEqual(LINEA_TRAS_UN_NOMBRE + ENTRE_LINEAS_S);
    }
  });

  it("el fin de los giros de lugar es lo que suma la cadena", () => {
    expect(extraRuleta(2)).toBeCloseTo(MARCA_PRIMERO + TIEMPOS_ULTIMO.fin, 9);
    expect(extraRuleta(3)).toBeCloseTo(MARCA_PRIMERO + TIEMPOS_LUGAR.fin + TIEMPOS_ULTIMO.fin, 9);
    expect(TIEMPOS_LUGAR.fin).toBeLessThanOrEqual(11.6);
    expect(TIEMPOS_ULTIMO.fin).toBeLessThanOrEqual(12.0);
  });

  it("la agenda de la cámara no cambia", () => {
    expect(cameraBeats(false)).toEqual([
      { at: 16.8, kind: "punch", strength: 0.05, reason: "lock" },
      { at: 17.6, kind: "shake", strength: 12, reason: "crown" },
    ]);
    expect(cameraBeats(true)).toEqual([
      { at: T_HOLD + FALSA, kind: "push", strength: 0.05, reason: "tease" },
      { at: 16.8, kind: "punch", strength: 0.05, reason: "lock" },
      { at: 17.6, kind: "shake", strength: 12, reason: "crown" },
    ]);
  });
});

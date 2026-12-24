import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ANTES_DEL_TOC, CROAC, EN_EL_AGUA, EN_EL_BORDE, LLUEVE, PUNTAS, SILENCIO, cantoDe, esperaDe, fiestaDeLaFuente, gestoCoronada, gestoRanita, lugarEnLaFuente, tamDeLaFuente,
  type ArgollaEnLaMesa, type GuionDelCoro, type TiroParaElCoro,
} from "./sapo-coro";
import { SAPO_MAX, holeLayout } from "./sapo-plan";
import { AFTER_FINAL, WOBBLE } from "./sapo-tiempos";

/**
 * El coro del sapo: las ranitas actúan lo que ya pasó o lo que toda la sala ve. Quién se queda con la argolla no entra en ninguna
 * cuenta, y ninguna queda abajo de una argolla que anda por la madera.
 */

const L = holeLayout(SAPO_MAX);
const NADA: ArgollaEnLaMesa = () => null;
const tiro = (start: number, dura: number, resto: Partial<TiroParaElCoro>): TiroParaElCoro => ({ start, land: start + 1, end: start + 1 + dura, kind: "miss", ...resto });
const guion = (tiros: TiroParaElCoro[]): GuionDelCoro => ({ agujeros: L.holes, nace: L.holes.map((_, s) => 2 + s * 0.03), tiros, baile: WOBBLE });
const G = guion([
  tiro(4, 0.8, { pega: { x: 0.2, y: 0.9 } }),
  tiro(6.3, 1.3, { kind: "near", pega: { x: 1.15, y: 0.1 }, borde: 3 }),
  { start: 10.4, land: 12.6, end: 12.6 + AFTER_FINAL, kind: "hit" },
]);

describe("qué hace cada ranita de la mesa", () => {
  it("antes de que llegue su nombre no está, y después se asoma con un rebote", () => {
    for (let s = 0; s < 12; s++) {
      expect(gestoRanita(s, G.nace[s]! - 0.01, G, NADA)).toMatchObject({ sube: 0, garganta: 0 });
      expect(gestoRanita(s, 3.4, G, NADA).sube).toBeGreaterThan(0.98);
    }
  });

  it("canta en cada espera, en ronda, y con cada una entra más fuerte. En el vuelo se calla y mira la argolla", () => {
    const fuerza = [3.2, 6, 9.2].map((desde) => Math.max(...Array.from({ length: 60 }, (_, i) => cantoDe(0, desde + i * 0.01, esperaDe(G, desde + i * 0.01)))));
    expect(fuerza[0]).toBeGreaterThan(0.5);
    expect(fuerza[2]).toBeGreaterThan(fuerza[0]!);
    // En ronda: no cantan todas a la vez, y siempre hay alguna.
    for (let t = 3.2; t < 3.8; t += 0.05) {
      const canta = L.holes.map((_, s) => gestoRanita(s, t, G, NADA).garganta > 0.25).filter(Boolean).length;
      expect(canta, String(t)).toBeGreaterThan(0);
      expect(canta, String(t)).toBeLessThan(12);
    }
    const argolla = { x: 0.8, y: 1.1, alto: 0.9 };
    for (let s = 0; s < 12; s++) expect(gestoRanita(s, 4.6, G, () => argolla)).toMatchObject({ garganta: 0, mira: { x: 0.8, y: 1.1 } });
  });

  it("con el golpe en la madera están todas abajo, y vuelven en ronda: la más cercana, última", () => {
    const vuelve = L.holes.map((h, s) => {
      expect(gestoRanita(s, 5 - ANTES_DEL_TOC - 0.01, G, NADA).baja).toBe(0);
      expect(gestoRanita(s, 5, G, NADA).baja).toBe(1);
      let t = 5;
      while (gestoRanita(s, t, G, NADA).baja > 0.5) t += 0.01;
      return { t, d: Math.hypot(h.x - 0.2, h.y - 0.9) };
    }).sort((a, b) => a.d - b.d);
    expect(vuelve[0]!.t).toBeGreaterThan(vuelve[11]!.t + 0.2);
    for (const v of vuelve) expect(v.t).toBeLessThan(5.8);
  });

  it("la que tiene la argolla bailando en su borde sigue abajo con los ojos enormes, y sale cuando se fue", () => {
    const cae = 7.3;
    for (let t = cae; t < cae + WOBBLE; t += 0.05) {
      const g = gestoRanita(3, t, G, NADA);
      expect(g.baja).toBe(1);
      if (t > cae + 0.1) expect(g.ojos).toBeGreaterThan(1.6);
    }
    expect(gestoRanita(3, cae + 1.4, G, NADA)).toMatchObject({ baja: 0, ojos: 1 });
    // Las otras ya volvieron.
    expect(gestoRanita(9, cae + 0.7, G, NADA).baja).toBe(0);
  });

  it("ninguna está arriba con una argolla a menos de 0,30 sobre la madera, aunque pase rápido", () => {
    // Una argolla que rueda por el borde del círculo de agujeros, a nueve unidades por segundo.
    const pasa: ArgollaEnLaMesa = (t) => (t < 20 || t > 20.5 ? null : { x: -1.5 + 9 * (t - 20) * 0.7, y: 0.78, alto: 0.02 });
    for (let t = 20; t <= 20.5; t += 1 / 60) {
      const p = pasa(t)!;
      L.holes.forEach((h, s) => {
        if (Math.hypot(h.x - p.x, h.y - p.y) < 0.25) expect(gestoRanita(s, t, guion([]), pasa).baja, `${s} a ${t}`).toBeGreaterThan(0.95);
      });
    }
    expect(gestoRanita(0, 20.2, guion([]), pasa).baja).toBe(0);
  });

  it("en el último tiro hay silencio, todas se ponen en puntas de pie a la vez, y ninguna hace algo distinto", () => {
    for (let t = 10.4 - SILENCIO + 0.02; t < 12.6; t += 0.07) {
      const g = L.holes.map((_, s) => gestoRanita(s, t, G, NADA));
      for (const x of g) {
        expect(x.garganta).toBe(0);
        expect(x.sube).toBeCloseTo(g[0]!.sube, 9);
        expect(x.baja).toBe(0);
      }
    }
    expect(gestoRanita(5, 11.5, G, NADA).sube).toBeCloseTo(PUNTAS, 6);
  });

  it("el gesto no recibe a quién le toca: ni la cuenta ni lo que sabe de los tiros lo dicen", () => {
    const src = readFileSync(new URL("./sapo-coro.ts", import.meta.url), "utf8");
    const cuentas = src.slice(src.indexOf("export interface TiroParaElCoro"), src.indexOf("/* ====", src.indexOf("export function gestoRanita")));
    expect(cuentas).not.toMatch(/targetSlot|winner|ganador|coronad/i);
    expect(src).not.toMatch(/Math\.random|Date\.now|performance\.now/);
    const juego = readFileSync(new URL("./sapo.ts", import.meta.url), "utf8");
    // El calor del golpe es solo de la corona: la caída y la lluvia van antes, y con ese calor el festejo se adelantaba.
    const conElGolpe = [...juego.matchAll(/S\.say\(.*, 1\);/g)].map((m) => m[0]);
    expect(conElGolpe).toHaveLength(1);
    expect(conElGolpe[0]).toContain("winnersLabel(");
    expect(juego).toContain('const puestas = tosses.filter((o) => o.th.kind === "hit" && tAll >= o.land);');
  });

  it("los gestos no dan saltos entre un cuadro y el siguiente", () => {
    for (let s = 0; s < 12; s++) {
      let antes = gestoRanita(s, 2.9, G, NADA);
      for (let t = 2.9 + 1 / 60; t < 14; t += 1 / 60) {
        const g = gestoRanita(s, t, G, NADA);
        expect(Math.abs(g.sube - antes.sube), `sube ${s} ${t}`).toBeLessThan(0.12);
        expect(Math.abs(g.baja - antes.baja), `baja ${s} ${t}`).toBeLessThan(0.25);
        antes = g;
      }
    }
  });
});

describe("con la corona puesta", () => {
  it("se hunde del peso, canta con la garganta más grande que ella y encendida, toma aire en silencio y con el golpe canta otra vez", () => {
    expect(gestoCoronada(0.17, -1).sube).toBeLessThan(0.6);
    expect(gestoCoronada(CROAC + 0.15, -1).garganta).toBeGreaterThan(1.6);
    expect(gestoCoronada(CROAC + 0.15, -1).luz).toBeGreaterThan(0.95);
    expect(gestoCoronada(2.35, -1).garganta).toBeLessThan(0.05);
    expect(gestoCoronada(2.7, 0.2).garganta).toBeGreaterThan(1.8);
    expect(gestoCoronada(0, -1).corona).toBe(0);
    expect(gestoCoronada(0.4, -1).corona).toBe(1);
    expect(LLUEVE).toBeGreaterThan(CROAC);
  });
});

describe("la fuente", () => {
  it("con doscientas, cada una tiene su lugar: primero en el agua, después en el borde y el resto en el piso, y ninguna adentro de otra", () => {
    for (const total of [1, 6, 24, 48, 79, 120, 199]) {
      const P = Array.from({ length: total }, (_, k) => lugarEnLaFuente(k, total)), t = tamDeLaFuente(total);
      expect(P.filter((p) => p.donde === "agua")).toHaveLength(Math.min(total, EN_EL_AGUA));
      expect(P.filter((p) => p.donde === "borde")).toHaveLength(Math.max(0, Math.min(total - EN_EL_AGUA, EN_EL_BORDE)));
      P.forEach((p, i) => {
        const r = Math.hypot(p.x, p.z);
        if (p.donde === "agua") {
          expect(r).toBeGreaterThan(0.26 + t * 0.5);
          expect(r + t).toBeLessThan(0.9);
        }
        for (let j = i + 1; j < total; j++) expect(Math.hypot(p.x - P[j]!.x, p.z - P[j]!.z), `${total}: ${i} y ${j}`).toBeGreaterThan(t * 1.55);
      });
    }
  });

  it("no usa un lugar del piso que no esté libre", () => {
    const libre = (x: number, z: number): boolean => z > 0.4 && x > -1.2;
    for (let k = EN_EL_AGUA + EN_EL_BORDE; k < 199; k++) {
      const p = lugarEnLaFuente(k, 199, libre);
      expect(libre(p.x, p.z)).toBe(true);
    }
  });

  it("la fiesta es función de la hora, y sigue mientras se la mire", () => {
    for (let k = 0; k < 40; k++) for (const x of [0, 1.3, 9, 120]) {
      const f = fiestaDeLaFuente(k, x);
      expect(f).toEqual(fiestaDeLaFuente(k, x));
      expect(f.canta).toBeGreaterThanOrEqual(0);
      expect(f.salta).toBeLessThanOrEqual(1);
    }
    const lejos = Array.from({ length: 200 }, (_, i) => fiestaDeLaFuente(3, 60 + i * 0.05));
    expect(Math.max(...lejos.map((f) => f.canta))).toBeGreaterThan(0.8);
  });
});

import { describe, expect, it } from "vitest";
import { CATALOGO } from "../../../vestidor/codigo";
import { festejar } from "./festejos";
import { postura, type Postura } from "./poses";

const T = Array.from({ length: 120 }, (_, i) => i * 0.05), gana = (t: number): Postura => postura("gana", t, 0.3);
const con = (cual: string | undefined, t: number): Postura => { const p = gana(t); festejar(p, cual, t); return p; };
const numeros = (x: unknown): number[] => (typeof x === "number" ? [x] : typeof x === "object" && x !== null ? Object.values(x).flatMap(numeros) : []);
const MUEVEN = CATALOGO.festejo.filter((f) => f !== "trofeo");

describe("cómo festeja quien gana", () => {
  it("con el premio en alto y nada más, o sin elegir, queda como siempre", () => {
    for (const t of T) for (const cual of ["trofeo", undefined, "", "constructor", "no existe"]) expect(con(cual, t)).toEqual(gana(t));
  });

  it("cada festejo se mueve distinto, y siempre igual en el mismo momento", () => {
    expect(MUEVEN.length).toBeGreaterThan(1);
    const vistos = MUEVEN.map((f) => JSON.stringify(T.map((t) => con(f, t))));
    expect(new Set([...vistos, JSON.stringify(T.map(gana))]).size).toBe(MUEVEN.length + 1);
    expect(MUEVEN.map((f) => JSON.stringify(T.map((t) => con(f, t))))).toEqual(vistos);
  });

  it("mueve solo las piernas y el cuerpo: el premio y la cara quedan en su lugar", () => {
    for (const f of MUEVEN) for (const t of T) {
      const { piernas: _a, cuerpo: _b, y: _c, estira: _d, ...queda } = con(f, t), { piernas: _e, cuerpo: _f, y: _g, estira: _h, ...antes } = gana(t);
      expect(queda).toEqual(antes);
    }
  });

  it("nadie se hunde, ni vuela, ni pega un tirón entre un cuadro y el otro", () => {
    for (const f of MUEVEN) for (let t = 0; t < 6; t += 1 / 60) {
      const p = con(f, t), q = con(f, t + 1 / 60), n = numeros([p.piernas, p.cuerpo, p.y, p.estira]), m = numeros([q.piernas, q.cuerpo, q.y, q.estira]);
      expect(n.every(Number.isFinite)).toBe(true);
      expect(p.y - gana(t).y).toBeGreaterThanOrEqual(0);
      expect(p.y - gana(t).y).toBeLessThan(9);
      for (let i = 0; i < n.length; i++) expect(Math.abs(n[i]! - m[i]!), `${f} en ${t.toFixed(2)}`).toBeLessThan(1.2);
    }
  });
});

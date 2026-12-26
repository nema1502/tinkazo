import { describe, expect, it } from "vitest";
import { nombresDelJuego } from "../nombres";
import { crearGuion } from "../pixi/kit/guion";
import { ctxDe, nombresDe } from "./carrera-prueba";
import { planCarrera, type Datos } from "./carrera-show";

/**
 * Lo que dice el relator de la carrera, con reglas y no palabra por palabra: la huella (`carrera-huella.test.ts`) cuida dónde está cada llama, y
 * una frase se puede escribir mejor sin mover a nadie.
 */
const CANTIDADES = [9, 12, 18, 24, 30, 40, 60];
/** Lo menos que se lee una línea, en segundos del plan. */
const SE_LEE = 0.9;
const rondas = CANTIDADES.flatMap((n) => [1, 2, 3, 4, 5, 6].map((s) => [n, s] as const));

/** Lo que sale de verdad, con la cola del guion a 60 cuadros por segundo, y a quiénes nombra cada línea. */
function dicho(n: number, semilla: number): { d: Datos; lineas: { t: number; texto: string; nombra: number[] }[] } {
  const plan = planCarrera(ctxDe(n, semilla)), d = plan.datos as Datos, g = crearGuion(plan.guion), cortos = nombresDelJuego(nombresDe(n));
  for (let i = 0; i / 60 <= d.tCrown; i++) g.avanzar(i / 60, { decir: () => undefined, hacer: () => undefined });
  // El más largo primero: «Elena Condori 2» no nombra también a Elena Condori.
  const orden = cortos.map((c, i) => ({ c, i })).sort((a, b) => b.c.length - a.c.length);
  return { d, lineas: g.dichas().map(({ t, texto }) => {
    let queda = texto;
    const nombra: number[] = [];
    for (const { c, i } of orden) if (queda.includes(c)) {
      nombra.push(i);
      queda = queda.replaceAll(c, "");
    }
    return { t, texto, nombra };
  }) };
}

describe("lo que dice el relator de la carrera", () => {
  it("en el instante en que una llama se echa nombra a esa persona, y a nadie más", () => {
    for (const [n, s] of rondas) {
      const { d, lineas } = dicho(n, s);
      for (const e of d.tiempos.echadas) {
        const l = lineas.filter((x) => x.t <= e.t + 0.05).at(-1);
        expect(l?.nombra, `${n} ronda ${s} a los ${e.t}: ${l?.texto}`).toEqual([e.quien]);
        expect(Math.abs((l?.t ?? 0) - e.t)).toBeLessThan(0.05);
      }
    }
  });
  it("ninguna línea dura menos de lo que tarda en leerse", () => {
    for (const [n, s] of rondas) {
      const { d, lineas } = dicho(n, s);
      lineas.forEach((l, i) => expect((lineas[i + 1]?.t ?? d.tCrown) - l.t, `${n} ronda ${s}: ${l.texto}`).toBeGreaterThanOrEqual(SE_LEE - 0.04));
    }
  });
});

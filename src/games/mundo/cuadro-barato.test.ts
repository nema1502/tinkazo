// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import type { Beacon } from "../../state";

/** Lo que el mundo sin WebGL calcula en cada cuadro, contado: es lo que corre donde el aparato no da para más. */
const m = vi.hoisted(() => ({ respuestas: 0, elecciones: 0 }));
vi.mock("../pixi/guajojo-plan", async (original) => {
  const de = await original<typeof import("../pixi/guajojo-plan")>();
  return {
    ...de,
    planGuajojo: (ctx: Parameters<typeof de.planGuajojo>[0]) => {
      const plan = de.planGuajojo(ctx);
      return { ...plan, respuestas: (t: number) => (m.respuestas++, plan.respuestas(t)) };
    },
  };
});
vi.mock("./ronda", async (original) => {
  const de = await original<typeof import("./ronda")>();
  return { ...de, seVen: (...a: Parameters<typeof de.seVen>) => (m.elecciones++, de.seVen(...a)) };
});

const beacon: Beacon = { round: 77, randomness: "5ab3c1d2".repeat(8), signature: "00" };
const nombres = (n: number): string[] => Array.from({ length: n }, (_, i) => `Persona ${i + 1}`);

describe("un cuadro del mundo cuesta poco", () => {
  it("al plan del juego se le pregunta por décima de segundo, no en cada cuadro, también con quienes tiemblan", async () => {
    const [{ rondaDelJuego }, { dudanEn }, { sembrar }] = await Promise.all([import("./de-los-juegos"), import("./ronda"), import("../pixi/kit/azar")]);
    const r = await rondaDelJuego("guajojo", nombres(40), [3], beacon, sembrar(7));
    m.respuestas = 0;
    for (let i = 0; i < 60; i++) {
      const t = 5 + i / 60;
      expect(r.siguen(t)).toContain(3);
      dudanEn(r, t, 7);
    }
    // Dos preguntas por décima: por ahora y por un rato después.
    expect(m.respuestas).toBeLessThanOrEqual(24);
  });

  it("si no entran todos, a quiénes se ve se elige otra vez solo cuando sale alguien", async () => {
    HTMLCanvasElement.prototype.getContext = () => null;
    const { crearMundo } = await import("./vista");
    const donde = document.body.appendChild(document.createElement("div"));
    const mundo = crearMundo(donde, { juego: "sapo", nombres: nombres(200), ganadores: [3], oscuro: true, semilla: 7 });
    const todos = nombres(200).map((_, i) => i);
    m.elecciones = 0;
    for (let i = 0; i < 60; i++) mundo.poner({ siguen: todos });
    expect(m.elecciones).toBe(1);
    const antes = donde.querySelectorAll(".mundo-p").length;
    expect(antes).toBeLessThan(200);
    mundo.poner({ siguen: todos.slice(0, 5) });
    expect(m.elecciones).toBe(2);
    mundo.soltar();
  });
});

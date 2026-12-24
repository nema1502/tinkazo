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

  it("el respaldo dice cada frase del Guajojó a la misma hora que el 3D, menos a quién mira el ave, que acá no se ve", async () => {
    const [{ rondaDelJuego }, { sembrar, azarDe }, { conLaFraseALaVista }, { planGuajojo }, { TEXTOS }, { writeStory }] = await Promise.all([import("./de-los-juegos"), import("../pixi/kit/azar"), import("../pixi/guajojo-salida"), import("../pixi/guajojo-plan"), import("../pixi/guajojo-textos"), import("../drama")]);
    for (let s = 1; s <= 8; s++) {
      const quienes = nombres(12), r = await rondaDelJuego("guajojo", quienes, [3], beacon, sembrar(s)), rng = sembrar(s);
      const ctx = {
        nombres: quienes, ganadores: [3], ronda: beacon.randomness, rng, idioma: "es" as const, azar: (e: string) => azarDe(beacon.randomness, `guajojo:${e}`), historia: (a: number, g: number) => writeStory(rng, a, g),
        txt: (clave: string, ...args: readonly unknown[]): string => { const v = (TEXTOS.es as Record<string, unknown>)[clave]; return typeof v === "function" ? (v as (...a: readonly unknown[]) => string)(...args) : String(v); },
      };
      const en3D = conLaFraseALaVista(planGuajojo(ctx), ctx).guion.filter((l) => l.texto !== undefined).map((l) => `${l.t.toFixed(3)} ${String(l.texto)}`), aca = r.lineas.map((l) => `${l.t.toFixed(3)} ${String(l.texto)}`);
      expect(aca.length).toBeGreaterThan(8);
      for (const l of aca) expect(en3D).toContain(l);
      expect(en3D.some((l) => /cierran los ojos!$/.test(l))).toBe(true);
      expect(aca.some((l) => /cierran los ojos!$/.test(l))).toBe(false);
      expect(aca.some((l) => /durmi/.test(l))).toBe(true);
    }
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

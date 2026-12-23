// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { app, forzarRitmo, paceFactor, segundosDelShow, setCardSeconds, setGameLength, conCuenta, CUENTA_SECONDS, PACES, type Pace } from "../../state";
import { writeStory } from "../drama";
import { WINNER_HOLD } from "../overlay";
import { tiemposDelGolpe } from "./foco";
import { azarDe, sembrar } from "./kit/azar";
import type { Contexto } from "./kit/tipos";
import { planToborochi } from "./toborochi-plan";

/** Lo que promete el selector para El Toborochi contra lo que dura su plan, estirado con la misma cuenta que usa el show. */
const TARJETA = 3.5, RITMOS: readonly Pace[] = ["rapido", "normal", "epico"];
const RONDA = "6e049991d7e23bdc566d3adfff08cd81798c644bc54dd5daa18eb0a8938b2829";

function dura(n: number, premios: number, semilla: number, ritmo: Pace): number {
  const rng = sembrar(semilla), ronda = (Math.imul(semilla, 2654435761) >>> 0).toString(16).padStart(8, "0") + RONDA.slice(8);
  const ctx: Contexto = {
    nombres: Array.from({ length: n }, (_, i) => `Persona ${i + 1}`), ganadores: Array.from({ length: premios }, (_, i) => i), ronda, rng, idioma: "es",
    txt: (clave) => clave, azar: (etiqueta) => azarDe(ronda, etiqueta), historia: (actores, ganador) => writeStory(rng, actores, ganador),
  };
  const plan = planToborochi(ctx), fijo = WINNER_HOLD + tiemposDelGolpe(plan.arco, plan.alCoronar?.golpeEn).placa;
  forzarRitmo(ritmo);
  setCardSeconds(TARJETA);
  setGameLength(plan.duracion, fijo, plan.normal ?? null);
  return plan.duracion * paceFactor() + fijo + TARJETA + (conCuenta(ritmo) ? CUENTA_SECONDS : 0);
}

afterEach(() => {
  forzarRitmo(null);
  setCardSeconds(0);
  setGameLength(0);
  app.frozen = null;
});

it("lo que promete es lo que dura, con cualquier cantidad de gente, en los tres ritmos y con varios premios", () => {
  for (const n of [2, 3, 8, 18, 42, 60, 65, 120, 250])
    for (const premios of [1, 3]) {
      if (premios >= n) continue;
      for (const p of RITMOS) {
        const dice = segundosDelShow(p, "toborochi", n, premios);
        // Cada ronda cuenta otra historia y las hay un poco más largas: tres segundos es lo que mueven.
        for (let s = 1; s <= 12; s++) expect(Math.abs(dura(n, premios, s, p) - dice), `${p}, ${n} personas, ${premios} premios, ronda ${s}: dice ${dice}`).toBeLessThan(3);
      }
    }
});

it("donde llega a lo de siempre, promete lo de siempre", () => {
  for (const n of [3, 8, 60, 250]) expect(segundosDelShow("normal", "toborochi", n, 1), `con ${n}`).toBe(PACES.normal + CUENTA_SECONDS);
  expect(segundosDelShow("rapido", "toborochi", null, 1)).toBe(PACES.rapido);
});

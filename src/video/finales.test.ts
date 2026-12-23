// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { ARCS, writeStory } from "../games/drama";
import { ctxDe } from "../games/llamas/carrera-prueba";
import { planCarrera } from "../games/llamas/carrera-show";
import { planBolillas, adentro } from "../games/pixi/bolillas-plan";
import { TEXTOS as TEXTOS_BOLILLAS } from "../games/pixi/bolillas-textos";
import { decisivo, soloPremiados } from "../games/pixi/decisivo";
import { azarDe, sembrar } from "../games/pixi/kit/azar";
import type { Contexto } from "../games/pixi/kit/tipos";
import { optsForArc, planThrows } from "../games/pixi/sapo-plan";
import { decisivoDelSapo, finalDelSapo, tiemposDeTiros, tragoDelPunado } from "../games/pixi/sapo-tiempos";
import { enElArbolEn, planToborochi } from "../games/pixi/toborochi-plan";
import { TEXTOS as TEXTOS_TOBOROCHI } from "../games/pixi/toborochi-textos";
import { T_CREEP, T_CROWN } from "../games/pixi/wheel-beats";
import { planGiro, ruedaDe } from "../games/pixi/wheel-lugares";
import { planosDe, type FinalDelJuego } from "./tomas";

/** El final de cada juego con sus planes de verdad: lo que el video muestra no se lleva a nadie con premio ni dice quién gana. */

const SEMILLAS = Array.from({ length: 8 }, (_, i) => i * 7919 + 3);
function premiosDe(n: number, k: number, semilla: number): number[] {
  const r = sembrar(semilla * 31 + n), todos = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [todos[i], todos[j]] = [todos[j] as number, todos[i] as number]; }
  return todos.slice(0, Math.min(k, n));
}
function contexto(n: number, ganadores: number[], semilla: number, textos: Record<string, unknown>): Contexto {
  const rng = sembrar(semilla), ronda = Array.from({ length: 8 }, (_, i) => ((semilla * 2654435761 + i * 40503) >>> 0).toString(16).padStart(8, "0")).join("");
  return {
    nombres: Array.from({ length: n }, (_, i) => `Persona ${i + 1}`), ganadores, ronda, rng, idioma: "es",
    txt: (clave, ...args) => { const v = textos[clave]; return typeof v === "function" ? (v as (...a: unknown[]) => string)(...args) : typeof v === "string" ? v : clave; },
    azar: (etiqueta) => azarDe(ronda, etiqueta), historia: (actores, ganador) => writeStory(rng, actores, ganador),
  };
}
/** Los ratos del juego que se ven en el video, y la hora de la foto. */
function seVe(juego: Parameters<typeof planosDe>[0], j: FinalDelJuego): { ratos: [number, number][]; foto: number } {
  const ratos = planosDe(juego, j, true).map((p): [number, number] => [p.desde, p.desde + p.velocidad * p.dura]);
  ratos.forEach(([a, b], i) => { expect(a).toBeGreaterThanOrEqual((ratos[i - 1]?.[1] ?? 0) - 1e-9); expect(b).toBeGreaterThanOrEqual(a - 1e-9); });
  return { ratos, foto: ratos.at(-1)?.[1] ?? 0 };
}

describe("el final que se ve en el video", () => {
  it("Toborochi: en la foto no se fue nadie que gana ni se encendió ninguna, y sigue arriba alguien que no gana", () => {
    for (const n of [3, 8, 18, 60]) for (const k of [1, 2, 3, 6, 8]) for (const s of SEMILLAS) {
      const ganadores = premiosDe(n, k, s), plan = planToborochi(contexto(n, ganadores, s, TEXTOS_TOBOROCHI.es)), d = plan.datos, caso = `n=${n} k=${k} s=${s}`;
      const { foto } = seVe("toborochi", { decisivo: plan.decisivo ?? 0, corona: plan.duracion, ...plan.video });
      if (k < n) expect(soloPremiados(enElArbolEn(d, foto), new Set(ganadores)), caso).toBe(false);
      for (const t of d.tPremio) expect(t, caso).toBeGreaterThan(foto);
      // Con uno, el colibrí ya está frente a la primera que visita y todavía no se decidió.
      if (k === 1) { expect(foto).toBeGreaterThan(d.tColibri0); expect(foto).toBeLessThan(plan.duracion - 1); }
    }
  });

  it("Sapo: la foto es con la última argolla en el aire, y ninguna cayó ni se ve para dónde va", () => {
    for (const n of [3, 8, 12]) for (const k of [1, 2, 3, 6, 8]) for (const s of SEMILLAS) for (const arco of ARCS) {
      const slots = premiosDe(n, k, s), throws = planThrows(n, slots, sembrar(s), optsForArc(arco), true), linea = tiemposDeTiros(throws, slots.length - 1, 4, n);
      const tiros = throws.map((th, i) => ({ kind: th.kind, ...(linea.tiros[i] as (typeof linea.tiros)[number]) })), caso = `n=${n} k=${k} s=${s}`, ultimo = tiros.at(-1);
      const { foto } = seVe("sapo", { decisivo: decisivoDelSapo(tiros), corona: linea.corona, ...finalDelSapo(tiros) });
      expect(foto, caso).toBeGreaterThan((ultimo?.start ?? 0) + 0.3);
      for (const t of tiros) if (t.kind === "hit") expect(foto, caso).toBeLessThan(t.land - 0.3);
      if (slots.length > 1) for (const t of tiros) if (t.kind === "hit") expect(foto, caso).toBeLessThanOrEqual(t.start + t.flight * tragoDelPunado(t.flight).escupe + 1e-9);
    }
  });

  it("Bolillas: la foto es antes de que aparezca la última mano, con alguien que no gana todavía adentro", () => {
    for (const n of [2, 3, 8, 18, 60]) for (const k of [1, 2, 3, 6]) for (const s of SEMILLAS) {
      const ganadores = premiosDe(n, k, s), plan = planBolillas(contexto(n, ganadores, s, TEXTOS_BOLILLAS.es)), d = plan.datos, caso = `n=${n} k=${k} s=${s}`, premiados = new Set(ganadores);
      const { foto } = seVe("bolillas", { decisivo: plan.decisivo ?? 0, corona: plan.duracion, ...plan.video }), ultimo = d.tiros.at(-1);
      expect(foto, caso).toBeLessThan(ultimo ? ultimo.tMano - 1 : d.casi.t);
      if (k < n) for (let t = 0; t <= foto; t += 0.1) expect(soloPremiados(adentro(d, t), premiados), `${caso} t=${t}`).toBe(false);
    }
  });

  it("Carrera: la que va primera en la foto pierde más veces de las que gana", { timeout: 60_000 }, () => {
    for (const n of [2, 6, 12, 40]) {
      let primera = 0;
      const veces = 40;
      for (let s = 0; s < veces; s++) {
        const plan = planCarrera({ ...ctxDe(n, s * 7919 + 3), ganadores: [s % n] }), { foto } = seVe("race", { decisivo: plan.decisivo ?? 0, corona: plan.duracion });
        if (plan.datos.vivas(foto)[0] === plan.datos.campeona) primera++;
      }
      expect(primera / veces, `n=${n}`).toBeLessThan(0.5);
    }
  });

  it("Ruleta: el gajo que está bajo la flecha en la foto no es el que gana, y la rueda todavía gira", () => {
    for (const n of [2, 6, 12, 24, 60]) {
      const rueda = ruedaDe(n), { foto } = seVe("wheel", { decisivo: decisivo(T_CREEP), corona: T_CROWN });
      let gana = 0;
      const veces = 400;
      for (let s = 0; s < veces; s++) {
        const p = planGiro({ rng: sembrar(s * 31 + 5), rueda, ganador: s % n }), en = (t: number): number => Math.floor(p.startSeg + p.mov.pos(t));
        expect(p.mov.speed(foto)).toBeGreaterThan(0.5);
        if (en(foto) === en(T_CROWN)) gana++;
      }
      expect(gana / veces, `n=${n}`).toBeLessThan(0.1);
    }
  });
});

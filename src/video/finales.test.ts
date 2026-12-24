// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { ARCS, writeStory } from "../games/drama";
import { ctxDe } from "../games/llamas/carrera-prueba";
import { planCarrera } from "../games/llamas/carrera-show";
import { planBolillas, adentro } from "../games/pixi/bolillas-plan";
import { TEXTOS as TEXTOS_BOLILLAS } from "../games/pixi/bolillas-textos";
import { decisivo as momentoDecisivo, soloPremiados } from "../games/pixi/decisivo";
import { enPieEn, finalDelGuajojo, planGuajojo } from "../games/pixi/guajojo-plan";
import { clavadaEn, conLaFraseALaVista, cuandoSeVe, sustoEn } from "../games/pixi/guajojo-salida";
import { TEXTOS as TEXTOS_GUAJOJO } from "../games/pixi/guajojo-textos";
import { azarDe, sembrar } from "../games/pixi/kit/azar";
import type { Contexto } from "../games/pixi/kit/tipos";
import { optsForArc, planThrows } from "../games/pixi/sapo-plan";
import { decisivoDelSapo, finalDelSapo, tiemposDeTiros, tragoDelPunado } from "../games/pixi/sapo-tiempos";
import { enElArbolEn, planToborochi } from "../games/pixi/toborochi-plan";
import { TEXTOS as TEXTOS_TOBOROCHI } from "../games/pixi/toborochi-textos";
import { T_CREEP, T_CROWN } from "../games/pixi/wheel-beats";
import { finalDeLaRuleta, planGiro, ruedaDe } from "../games/pixi/wheel-lugares";
import { CUADROS_POR_SEGUNDO } from "./tipos";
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
/** Los ratos del juego que se ven en el video, hasta cuándo se leen nombres, y la hora del último cuadro, que es la foto. */
function seVe(juego: Parameters<typeof planosDe>[0], j: FinalDelJuego): { ratos: [number, number][]; foto: number; nombres: number } {
  const planos = planosDe(juego, j, true), ratos = planos.map((p, i): [number, number] => [p.desde, p.desde + p.velocidad * (p.dura - (i === planos.length - 1 ? 1 / CUADROS_POR_SEGUNDO : 0))]);
  ratos.forEach(([a, b], i) => { expect(a).toBeGreaterThanOrEqual((ratos[i - 1]?.[1] ?? 0) - 1e-9); expect(b).toBeGreaterThanOrEqual(a - 1e-9); });
  return { ratos, foto: ratos.at(-1)?.[1] ?? 0, nombres: Math.max(0, ...planos.flatMap((p, i) => (p.nombres ? [ratos[i]?.[1] ?? 0] : []))) };
}

const pisa = (ratos: readonly [number, number][], a: number, b: number): boolean => ratos.some(([x, y]) => x < b - 1e-6 && y > a + 1e-6);

describe("el final que se ve en el video", () => {
  it("Toborochi: en la foto no se fue nadie que gana ni se encendió ninguna, y sigue arriba alguien que no gana", () => {
    for (const n of [3, 8, 18, 60]) for (const k of [1, 2, 3, 6, 8]) for (const s of SEMILLAS) {
      const ganadores = premiosDe(n, k, s), plan = planToborochi(contexto(n, ganadores, s, TEXTOS_TOBOROCHI.es)), d = plan.datos, caso = `n=${n} k=${k} s=${s}`;
      const { ratos, foto, nombres } = seVe("toborochi", { decisivo: plan.decisivo ?? 0, corona: plan.duracion, ...plan.video });
      if (k < n) expect(soloPremiados(enElArbolEn(d, foto), new Set(ganadores)), caso).toBe(false);
      for (const t of d.tPremio) expect(t, caso).toBeGreaterThan(foto);
      // Cuando quedan solo quienes ganan algo, ya no se lee ningún nombre.
      if (k < n) for (let t = 0; t <= nombres; t += 0.1) expect(soloPremiados(enElArbolEn(d, t), new Set(ganadores)), `${caso} t=${t}`).toBe(false);
      // Con uno, el colibrí ya está frente a la primera que visita y todavía no se decidió.
      if (k === 1) { expect(foto).toBeGreaterThan(d.tColibri0); expect(foto).toBeLessThan(plan.duracion - 1); }
      // Con varios, en todo lo que se ve queda en el árbol alguien que no gana, y la foto es en la última ráfaga.
      if (k > 1 && k < n) {
        for (const [a, b] of ratos) for (let t = a; t <= b; t += 0.05) expect(soloPremiados(enElArbolEn(d, t), new Set(ganadores)), `${caso} t=${t}`).toBe(false);
        expect(soloPremiados(enElArbolEn(d, foto), new Set(ganadores)), caso).toBe(false);
        expect(foto, caso).toBeGreaterThan(d.olas.filter((o) => o.cae.length).at(-1)?.t0 ?? Infinity);
      }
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
      // Ninguna canica acaba de estallar contra otra: la foto es antes del golpe, con todas enteras.
      for (const t of d.tiros) expect(foto > t.t - 0.02 && foto < t.t + 0.6, caso).toBe(false);
      expect(foto, caso).toBeLessThan(ultimo ? ultimo.tMano - 1 : d.casi.t);
      if (k < n) for (let t = 0; t <= foto; t += 0.1) expect(soloPremiados(adentro(d, t), premiados), `${caso} t=${t}`).toBe(false);
    }
  });

  it("Guajojó: la foto es con los ojos abriéndose, en el último silencio donde queda en pie alguien que no gana, y hasta ahí nadie que gane se nota", () => {
    for (const n of [3, 8, 18, 30]) for (const k of [1, 2, 3, 8]) for (const s of SEMILLAS) {
      const ganadores = premiosDe(n, k, s), ctx = contexto(n, ganadores, s, TEXTOS_GUAJOJO.es), delPlan = planGuajojo(ctx), plan = conLaFraseALaVista(delPlan, ctx), d = plan.datos, premiados = new Set(ganadores), ultimo = k === 1 || k >= n ? d.ciclos.at(-1) : d.ciclos.find((c) => soloPremiados(enPieEn(d, c.t1 + 0.3), premiados)), caso = `n=${n} k=${k} s=${s} ${d.arco}`;
      expect(delPlan.video, caso).toEqual(finalDelGuajojo(d, ganadores));
      expect(plan.video, caso).toMatchObject({ foto: delPlan.video!.foto, sinNombres: delPlan.video!.sinNombres });
      const { ratos, foto, nombres } = seVe("guajojo", { decisivo: plan.decisivo ?? 0, corona: plan.duracion, ...plan.video });
      expect(foto, caso).toBeGreaterThan(ultimo?.tSil0 ?? Infinity);
      // Todavía no miró a nadie. Con varios premios la mirada pasa igual por todos los que siguen en vela, así que llegar a uno no dice
      // nada: ahí todavía no se duerme nadie.
      if (ultimo?.primero === undefined) expect(foto, caso).toBeLessThan((ultimo?.mirada[0]?.t1 ?? 0) - 0.1);
      else expect(foto, caso).toBeLessThan(Math.min(ultimo.tCrac0, ...ultimo.tCae) - 1);
      for (const g of ganadores) if ((d.sienta[g] ?? Infinity) < foto) expect(pisa(ratos, (d.sienta[g] ?? 0) - 0.1, (d.sienta[g] ?? 0) + 0.5), caso).toBe(false);
      if (k < n) for (const [a, b] of [...ratos, [foto, foto]] as const) for (let t = a; t <= b; t += 0.05) expect(soloPremiados(enPieEn(d, t), premiados), `${caso} t=${t}`).toBe(false);
      // El susto es siempre de alguien que gana: ese rato no se ve, a la hora en que la escena lo muestra. Tampoco la luz encima de quien
      // se duerme con premio. En el último silencio la mirada pasa igual por todas.
      for (const [a, b] of ratos) for (let t = a; t <= Math.min(b, d.ciclos.at(-1)!.tSil0); t += 0.03) for (const g of ganadores) {
        expect(clavadaEn(d, g, t), `${caso} t=${t.toFixed(2)}`).toBeLessThan(0.02);
        expect(sustoEn(d, g, t), `${caso} t=${t.toFixed(2)}`).toBeLessThan(0.02);
      }
      if (d.arco === "susto") for (const c of d.ciclos) if (c.c === Math.max(0, d.ciclos.length - 2) && !c.practica && !c.ultimo) for (const e of c.tambaleos) if (e.quien === c.destacado?.quien) expect(pisa(ratos, cuandoSeVe(c, e.t0), cuandoSeVe(c, e.t0) + e.t1 - e.t0), caso).toBe(false);
      if (k < n) for (let t = 0; t <= nombres; t += 0.1) expect(soloPremiados(enPieEn(d, t), new Set(ganadores)), `${caso} t=${t}`).toBe(false);
    }
  });

  it("Carrera: en la foto, quien gana puede ir en cualquier puesto, con uno o con varios premios", { timeout: 60_000 }, () => {
    for (const [n, k, veces] of [[2, 1, 40], [3, 1, 36], [12, 1, 30], [12, 3, 12]] as const) {
      const puestos = Array.from({ length: 8 }, () => 0);
      let corren = 0;
      for (let s = 0; s < veces; s++) {
        const ganadores = Array.from({ length: k }, (_, i) => (s + i * 5) % n), plan = planCarrera({ ...ctxDe(n, s * 7919 + 3), ganadores }), { foto } = seVe("race", { decisivo: plan.decisivo ?? 0, corona: plan.duracion }), van = plan.datos.vivas(foto);
        expect(foto).toBeLessThanOrEqual(plan.decisivo ?? 0);
        corren = van.length;
        for (const g of ganadores) { const p = van.indexOf(g); if (p >= 0) puestos[p] = (puestos[p] ?? 0) + 1 / k / veces; }
      }
      // Ningún puesto dice mucho más que el azar, ni solo ni entre los tres de adelante.
      for (const [p, x] of puestos.entries()) expect(x, `n=${n} k=${k}, puesto ${p + 1}`).toBeLessThan(1 / corren + 0.13);
      if (corren > 3) expect((puestos[0] ?? 0) + (puestos[1] ?? 0) + (puestos[2] ?? 0), `n=${n} k=${k}, los tres primeros`).toBeLessThan(3 / corren + 0.18);
    }
  });

  it("Ruleta: en la foto la flecha está sobre la clavija, entre dos gajos, la rueda todavía gira y ninguno es el que gana", () => {
    for (const n of [2, 6, 12, 24, 60]) {
      const rueda = ruedaDe(n);
      let gana = 0;
      const veces = 400;
      for (let s = 0; s < veces; s++) {
        const p = planGiro({ rng: sembrar(s * 31 + 5), rueda, ganador: s % n }), { foto } = seVe("wheel", { decisivo: momentoDecisivo(T_CREEP), corona: T_CROWN, ...finalDeLaRuleta(p) }), en = p.startSeg + p.mov.pos(foto), clavija = Math.round(en);
        expect(Math.abs(en - clavija), `n=${n} s=${s}`).toBeLessThan(0.04);
        expect(p.mov.speed(foto)).toBeGreaterThan(0.5);
        const para = Math.floor(p.startSeg + p.mov.pos(T_CROWN));
        if (para === clavija || para === clavija - 1) gana++;
      }
      expect(gana / veces, `n=${n}`).toBeLessThan(0.1);
    }
  });
});

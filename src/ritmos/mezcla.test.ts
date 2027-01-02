// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { armarBanda, musicaPorPartes, tocarEnBanda } from "../music";
import { contextoDeMentira } from "../music-traza";
import { ContextoFalso } from "../sonidos/audio-falso";
import { ACORDES, type AcordeId, type Consola, type Golpe, type Percusion } from "../sonidos/carrera";
import { RITMOS, type RitmoId } from "./elegidos";
import { perfilMezcla, TRIM_MEZCLA } from "./mezcla";
import { COMPASES_DE_LA_MUESTRA, nivelDelCompas as nivelDe } from "./muestra";
import { arregloEn8Bits } from "./ocho-bits";
import { COMPASES, EN_UN_JUEGO, fuerza } from "./partitura";
import { anotando, renglon } from "./render";
import { TABLAS } from "./tablas";
import { queSuena, TIMBRES } from "./tambores";

/** La mezcla: las voces de la consola con los tambores de la banda. */
const RONDA = 0x0a110a;
const nivelDelCompas = (c: number): number => nivelDe(c, true);
const pasosDe = (r: RitmoId): number => COMPASES[TABLAS[r].compas].compas;
const dura = (r: RitmoId): number => 60 / TABLAS[r].pulso / COMPASES[TABLAS[r].compas].pulso;
const VOCES = ["arpegio", "bajo", "tuba", "melodia", "segunda", "barrido", "corte"];

function toca(r: RitmoId, cueros: boolean, nivel: (compas: number) => number = nivelDelCompas, compases = COMPASES_DE_LA_MUESTRA, gracia = 0): { paso: number; g: Golpe }[] {
  const { vuelta, paso } = arregloEn8Bits(TABLAS[r], RONDA, cueros), P = pasosDe(r);
  return Array.from({ length: compases * P }, (_, n) => {
    const a = ACORDES[vuelta[Math.floor(n / P) % vuelta.length] as AcordeId];
    return paso({ nivel: nivel(Math.floor(n / P)), paso: n, dura: dura(r), raiz: a.raiz, cuerdas: a.cuerdas, motivo: [], gracia }).map((g) => ({ paso: n, g }));
  }).flat();
}

describe("la mezcla", () => {
  it.each(RITMOS)("%s: canta lo mismo que en 8 bits, y ningún golpe es de la consola", (r) => {
    const voces = (x: { paso: number; g: Golpe }[], corre: number): string[] => x.filter(({ g }) => g.k === "consola" && VOCES.includes(g.de)).map(({ paso, g }) => renglon({ ...g, t: 0 }, paso + (g.t - ((g as Consola).de === "corte" ? 0 : corre)) / dura(r)));
    // Todo cae con el mazo del bombo, seis milisegundos después.
    expect(voces(toca(r, true), 0.006)).toEqual(voces(toca(r, false), 0));
    expect(toca(r, true).filter(({ g }) => g.k === "consola" && !VOCES.includes(g.de))).toEqual([]);
  });

  it.each(RITMOS)("%s: cada tambor cae donde dice la tabla, y dos golpes seguidos nunca son la misma mano", (r) => {
    const P = pasosDe(r), todo = toca(r, true, () => 0.55, 8), de = (voz: string): { hora: number; g: Percusion }[] => todo.filter(({ g }) => (g.k === "percusion" ? g.de === voz : g.k === voz)).map(({ paso, g }) => ({ hora: paso + g.t / dura(r), g: g as Percusion }));
    for (const f of TABLAS[r].filas) {
      if (/^(rasgueo|bajo|tuba)/.test(f.voz) || (f.desde ?? 0) > 0.55) continue;
      const suenan = de(f.voz).map((x) => x.hora);
      for (let c = 0; c < 8; c++) [...(c === 7 && f.cierre ? f.cierre : f.compases[c % f.compases.length]!)].forEach((x, i, fila) => {
        const hora = c * P + (i * P) / fila.length;
        // El mazo llega al parche unos milisegundos después, y cada instrumento tiene los suyos.
        if (fuerza(x)) expect(suenan.some((h) => h >= hora && (h - hora) * dura(r) < 0.02), `${f.voz}, compás ${c}, celda ${i}`).toBe(true);
      });
    }
    const variantes = de("bombo").map(({ g }) => queSuena("bombo", g.v, g.lugar).variante);
    variantes.slice(1).forEach((v, i) => expect(v, `golpe ${i}`).not.toBe(variantes[i]));
    expect(TIMBRES.bombo.variantes).toBeGreaterThan(2);
  });

  it.each(RITMOS)("%s: descansa dos compases, y la subida se duplica y termina en silencio", (r) => {
    const P = pasosDe(r), d = dura(r), todo = toca(r, true), en = (c: number, voz: string): number[] => todo.filter((x) => Math.floor(x.paso / P) === c && x.g.k === "percusion" && x.g.de === voz).map((x) => (x.paso - c * P) * d + x.g.t);
    for (const c of [12, 13]) expect([...en(c, "bombo"), ...en(c, "cajon-grave")]).toEqual([]);
    const golpes = (c: number): number => en(c, "redoble").length / ((c === 19 ? P * d - 0.4 : P * d) / d);
    expect(golpes(19)).toBeGreaterThan(1.5 * golpes(18));
    for (const x of todo) if (Math.floor(x.paso / P) === 19 && !(x.g.k === "consola" && x.g.de === "corte")) expect((x.paso - 19 * P) * d + x.g.t).toBeLessThan(P * d - 0.4 + 0.02);
  });

  it.each(RITMOS)("%s: a 44.100 y a 48.000 suena lo mismo", (r) => {
    const tocada = (sampleRate: number): { partitura: string[]; eventos: string[] } => {
      const c = contextoDeMentira(), partitura: string[] = [], ctx = new Proxy(c.ctx, { get: (t, k) => (k === "sampleRate" ? sampleRate : (t as unknown as Record<PropertyKey, unknown>)[k]) });
      musicaPorPartes(ctx, ctx.destination, { seed: RONDA, perfil: anotando(perfilMezcla(TABLAS[r]), (paso, g) => void partitura.push(renglon(g, paso * dura(r) + g.t))), segundos: 12, nivel: (t) => 0.1 + t / 15 })(Infinity);
      return { partitura, eventos: c.eventos };
    };
    const a = tocada(44100), b = tocada(48000), horas = (e: string[]): string[] => e.filter((x) => / (?:start|stop) /.test(x)).map((x) => x.replace(/^\S+ /, "").split(" ").slice(0, 2).join(" "));
    expect(a.partitura.length).toBeGreaterThan(60);
    expect(b.partitura).toEqual(a.partitura);
    expect(horas(b.eventos)).toEqual(horas(a.eventos));
  });

  it("los tambores y las palmas salen por la mesa de la consola: el silencio de antes del golpe los calla a todos", () => {
    const ctx = new ContextoFalso(), perfil = perfilMezcla(TABLAS.marinera);
    ctx.sampleRate = 8000;
    const banda = { ...armarBanda(ctx.comoContexto, ctx.destination as unknown as AudioNode, 1, 1), perfil }, alBus = (): number => ctx.nodos.filter((n) => n.conectado.includes(banda.bus)).length, antes = alBus();
    const golpes = toca("marinera", true, () => 0.9, 2).map((x) => x.g);
    expect(new Set(golpes.map((g) => g.k))).toEqual(new Set(["consola", "percusion", "palmas"]));
    for (const g of golpes) tocarEnBanda(perfil.mesa!(banda, g), g, 1 + g.t);
    perfil.remate!(banda, 5);
    expect(ctx.fuentes.length).toBeGreaterThan(20);
    expect(alBus() - antes).toBe(1);
  });

  it("en un equipo al que le cuesta toca más simple, y dentro de un juego va más bajo", () => {
    for (const r of RITMOS) {
      const cuantas = (gracia: number): number => toca(r, true, () => 0.7, 8, gracia).reduce((s, { g }) => s + ((g as Consola).notas?.length ?? 1), 0);
      expect(cuantas(1), r).toBeLessThan(cuantas(0));
      expect(perfilMezcla(TABLAS[r]).trim).toBeCloseTo(TRIM_MEZCLA[r] * EN_UN_JUEGO, 9);
    }
  });
});

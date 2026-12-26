import { describe, expect, it } from "vitest";
import { writeStory } from "../drama";
import { conMarcador, geoDe } from "./toborochi-arbol";
import { azarDe, sembrar } from "./kit/azar";
import { anchoMarcador } from "./kit/marcador";
import type { Contexto } from "./kit/tipos";
import { planToborochi, type Datos } from "./toborochi-plan";
import { TEXTOS } from "./toborochi-textos";
import { lugarEnElToborochi, vinetasDelToborochi } from "./toborochi-vineta";

/** La viñeta de quien queda colgando de un hilo. */
const hex = (s: number): string => Array.from({ length: 8 }, (_, i) => ((s * 2654435761 + i * 40503) >>> 0).toString(16).padStart(8, "0")).join("");
function datos(n: number, semilla: number): Datos {
  const ronda = hex(semilla), rng = sembrar(parseInt(ronda.slice(0, 8), 16)), dic = TEXTOS.es as Record<string, string | ((...a: unknown[]) => string)>;
  const ctx: Contexto = {
    nombres: Array.from({ length: n }, (_, i) => `Persona ${i + 1}`), ganadores: [Math.floor(azarDe(ronda, "gana") * n)], ronda, rng, idioma: "es",
    txt: (clave, ...a) => { const v = dic[clave]; return typeof v === "function" ? v(...a) : (v ?? clave); }, azar: (e) => azarDe(ronda, `toborochi:${e}`), historia: (a, g) => writeStory(rng, a, g),
  };
  return planToborochi(ctx).datos;
}

describe("la viñeta del Toborochi", () => {
  it("la lleva quien cuelga de su hilo, a la hora del plan, y el hecho dice la verdad: si se fue o si se quedó", () => {
    let hay = 0, van = 0, quedan = 0;
    for (const n of [3, 5, 8, 12, 18, 30, 60]) for (let s = 1; s <= 60; s++) for (const estira of [0.8, 1.3]) {
      const d = datos(n, s), v = vinetasDelToborochi(d, "normal", estira);
      for (const x of v) {
        hay++;
        const [p] = x.pasos, h = d.hilos.find((q) => q.quien === p!.quien);
        expect(h).toBeDefined();
        expect(x.pasos).toHaveLength(1);
        const cae = d.tCae[p!.quien] ?? Infinity;
        if (p!.clase === "sale") {
          van++;
          expect(p!.t / estira).toBeCloseTo(cae);
        } else {
          quedan++;
          // Cuando se festeja que se quedó, sigue en el árbol, y no se cae mientras se la ve.
          expect(cae * estira).toBeGreaterThan(x.hecho);
        }
        expect(x.cierra).toBeLessThanOrEqual(d.tQuedan0 * estira + 1e-9);
      }
    }
    expect(Math.min(hay, van, quedan)).toBeGreaterThan(20);
  });
  it("no delata: en dos mil rondas le toca a quien gana lo mismo que a cualquiera de quienes siguen en el árbol", () => {
    for (const n of [5, 12]) {
      let suma = 0, varianza = 0, rondas = 0;
      for (let s = 1; s <= 2000; s++) {
        const d = datos(n, s);
        for (const x of vinetasDelToborochi(d, "normal", 1).slice(0, 1)) {
          // Contra quienes seguían cuando se la nombró: el plan la sortea entre todas.
          const h = d.hilos.find((q) => q.quien === x.pasos[0]!.quien)!, siguen = d.tCae.filter((c) => (c ?? Infinity) > h.t0).length + (d.tCae.length < n ? n - d.tCae.length : 0), p = 1 / siguen;
          suma += (x.pasos[0]!.quien === d.ganador ? 1 : 0) - p;
          varianza += p * (1 - p);
          rondas++;
        }
      }
      expect(rondas).toBeGreaterThan(800);
      expect(Math.abs(suma / Math.sqrt(varianza)), `con ${n}`).toBeLessThan(3.3);
    }
  });
  for (const [w, h] of [[1920, 1080], [1366, 768], [1280, 720], [844, 390], [390, 844], [360, 640]] as const) it(`en ${w} por ${h} entra, y no pisa ninguna flor ni el contador`, () => {
    for (const n of [3, 8, 12, 18, 30]) {
      const retrato = h > w * 1.1, k = retrato ? Math.min(w / 420, h / 900) : h / 720, p = { w, h, k, retrato, top: w <= 520 ? 100 : 82, bottom: h - (w <= 520 ? 118 : 106) }, g = geoDe(conMarcador(p, n), n);
      const l = lugarEnElToborochi(g, p, n, anchoMarcador("Quedan 12 de 12", k), retrato ? 16 : Math.max(14, 0.026 * h));
      if (!l) expect.fail(`con ${n} no entra`);
      expect(l.caja.x1).toBeLessThanOrEqual(w + 0.5);
      expect(l.caja.y1).toBeLessThanOrEqual(h + 0.5);
      if (!retrato && n <= 18) expect(l.x).toBeGreaterThan(w / 2);
      for (const s of g.sitios) expect(s.x > l.caja.x0 - g.r && s.x < l.caja.x1 + g.r && s.y > l.caja.y0 - g.r && s.y < l.caja.y1 + g.r, `con ${n}, la flor de ${s.x},${s.y}`).toBe(false);
    }
  });
});

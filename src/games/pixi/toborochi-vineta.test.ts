import { describe, expect, it } from "vitest";
import { writeStory } from "../drama";
import { conMarcador, enElPiso, geoDe, puntoDe } from "./toborochi-arbol";
import { lugaresEnLaRonda } from "./toborochi-bajada";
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
  it("abre igual para quien se va y para quien se queda: verla aparecer no dice cómo termina", () => {
    for (const ritmo of ["rapido", "normal", "epico"] as const) {
      const antes = { sale: new Map<string, number>(), aguanta: new Map<string, number>() };
      for (const n of [5, 8, 12, 18, 30, 60]) for (let s = 1; s <= 120; s++) {
        const d = datos(n, s);
        for (const x of vinetasDelToborochi(d, ritmo, 1.1)) {
          const p = x.pasos[0]!, h = d.hilos.find((q) => q.quien === p.quien)!, clave = (h.t0 * 1.1 - x.abre).toFixed(3), suyo = antes[p.clase as "sale" | "aguanta"];
          suyo.set(clave, (suyo.get(clave) ?? 0) + 1);
          // Lo que pasa se llega a ver.
          expect(x.cierra - x.hecho).toBeGreaterThanOrEqual(0.4);
        }
      }
      expect([...antes.sale.values()].reduce((a, b) => a + b, 0), ritmo).toBeGreaterThan(10);
      expect([...antes.sale.keys()].sort(), ritmo).toEqual([...antes.aguanta.keys()].sort());
    }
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
  for (const [w, h] of [[1920, 1080], [1366, 768], [1280, 720], [844, 390], [390, 844], [360, 640], [768, 1024]] as const) it(`en ${w} por ${h} entra, y no pisa el contador, ni a nadie en el árbol, ni a quien ya bajó al pasto`, () => {
    let enElPasto = 0;
    for (const n of [3, 8, 12, 18, 30]) for (let s = 1; s <= 20; s++) {
      const d = datos(n, s), v = vinetasDelToborochi(d, "normal", 1), que = `con ${n}, ronda ${s}`;
      if (!v.length) continue;
      const retrato = h > w * 1.1, k = retrato ? Math.min(w / 420, h / 900) : h / 720, p = { w, h, k, retrato, top: w <= 520 ? 100 : 82, bottom: h - (w <= 520 ? 118 : 106) }, g = geoDe(conMarcador(p, n), n);
      const l = lugarEnElToborochi(d, { desde: v[0]!.abre, hasta: v.at(-1)!.cierra }, g, p, anchoMarcador("Quedan 12 de 12", k), retrato ? 16 : Math.max(14, 0.026 * h));
      if (!l) expect.fail(`${que} no entra`);
      expect(l.caja.x1, que).toBeLessThanOrEqual(w + 0.5);
      expect(l.caja.y1, que).toBeLessThanOrEqual(h + 0.5);
      const pisa = (x: number, y: number, medio: number, sube: number): boolean => x + medio > l.caja.x0 && x - medio < l.caja.x1 && y > l.caja.y0 && y - sube < l.caja.y1;
      // Quien sigue en el árbol cuando abre la primera: su flor entera.
      d.lugar.forEach((q, i) => { const f = puntoDe(g, q); if ((d.tCae[i] as number) > v[0]!.abre && pisa(f.x, f.y + g.r, g.r, 2 * g.r)) expect.fail(`${que}, la flor de ${i}`); });
      // Y quien ya bajó antes de que se vaya la última, de los pies a la cabeza.
      const ronda = lugaresEnLaRonda(d, g), r = g.r * enElPiso(g, ronda.filter(Boolean).length);
      ronda.forEach((q, i) => {
        if (!q || (d.tCae[i] as number) > v.at(-1)!.cierra) return;
        enElPasto++;
        if (pisa(q.x, q.y, 0.7 * r, 2.1 * r)) expect.fail(`${que}, en el pasto ${i}`);
      });
    }
    expect(enElPasto).toBeGreaterThan(100);
  });
});

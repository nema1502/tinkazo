import { describe, expect, it } from "vitest";
import { writeStory } from "../drama";
import { entradaVacia, type EntradaGuajojo } from "../tres/guajojo-3d-mapa";
import { llenarEntrada } from "./guajojo-entrada";
import { miradaDe, planGuajojo, xDe, type Datos } from "./guajojo-plan";
import { CLAVA, SOPLO, alasEn, clavadaEn, horaDeLaMirada, miradaALaVista, nombradosEn } from "./guajojo-salida";
import { azarDe, sembrar } from "./kit/azar";
import type { Contexto } from "./kit/tipos";

/**
 * Que se entienda a quién se le apaga la vela, por qué y que ya no juega: lo que la escena recibe en cada tiempo de la salida. Y que
 * nada de eso cuente antes de tiempo quién gana.
 */
const RONDA = "6e049991d7e23bdc566d3adfff08cd81798c644bc54dd5daa18eb0a8938b2829";
function datos(n: number, ganadores: number[], semilla: number): Datos {
  const rng = sembrar(semilla), ronda = RONDA.replace(/^.{8}/, semilla.toString(16).padStart(8, "0"));
  const ctx: Contexto = {
    nombres: Array.from({ length: n }, (_, i) => `Persona ${i + 1}`), ganadores, ronda, rng, idioma: "es",
    txt: (clave) => clave, azar: (etiqueta) => azarDe(ronda, etiqueta), historia: (actores, ganador) => writeStory(rng, actores, ganador),
  };
  return planGuajojo(ctx).datos;
}
const CASOS = [2, 3, 4, 12, 40].flatMap((n) => [1, 2, 3, 4, 5, 6].map((s) => ({ n, s, d: datos(n, [(s * 5) % n], s) })));
const en = (d: Datos, t: number): EntradaGuajojo => {
  const e = entradaVacia(d.n, [], [], d.ciclos.length);
  llenarEntrada(e, d, t, -1, (i) => xDe(d, i, t));
  return e;
};

describe("la salida de alguien en el Guajojó", () => {
  it("cuando se apaga una vela, la mirada está clavada en esa persona, y desde antes: se ve a quién le toca", () => {
    for (const { n, s, d } of CASOS) for (const c of d.ciclos) c.victimas.forEach((i, j) => {
      const cae = c.tCae[j]!, e = en(d, cae - 0.02);
      expect(e.gente[i]!.clavada, `${n} personas, semilla ${s}`).toBeGreaterThan(0.95);
      expect(e.gente[i]!.cabecea).toBeLessThan(0.05);
      expect(clavadaEn(d, i, cae - 0.35), `${n} personas, semilla ${s}`).toBeGreaterThan(0.4);
      if (c.victimas.length <= e.rayos.length) {
        const r = e.rayos.slice(0, e.cuantosRayos).find((q) => q.i === i);
        expect(r).toMatchObject({ luz: 1 });
        // El soplo llega a la vela en el mismo instante en que el plan la apaga.
        expect(r!.va).toBeGreaterThan(0.95);
        expect(r!.soplo).toBeGreaterThan(0.85);
        expect(r!.soplo).toBeLessThan(1);
      }
    });
  });

  it("primero abre las alas y después pega el aletazo, y las cierra antes de volver a cantar", () => {
    for (const { d } of CASOS) for (const c of d.ciclos) {
      if (!c.victimas.length) {
        expect(alasEn(d, c.tCrac0)).toEqual({ abre: 0, bate: 0 });
        continue;
      }
      const cae = c.tCae[0]!;
      expect(alasEn(d, c.tSil0 + 0.2).abre).toBeLessThan(0.01);
      expect(alasEn(d, cae - 0.3).abre).toBeGreaterThan(0.6);
      expect(alasEn(d, cae - 0.31).bate).toBeLessThan(-0.7);
      expect(alasEn(d, cae - 0.1).bate).toBeGreaterThan(0.7);
      expect(alasEn(d, c.t1 + 0.25).abre).toBe(0);
    }
  });

  it("la pasada llega a las dos puntas y nunca vuelve para atrás, y quien aguanta cabecea cuando la alcanza", () => {
    for (const { d } of CASOS) for (const c of d.ciclos) {
      let antes = -Infinity;
      for (let t = c.tSil0; t < c.t1; t += 0.03) {
        const h = horaDeLaMirada(d, t);
        expect(h).toBeGreaterThanOrEqual(antes);
        antes = h;
        expect(miradaALaVista(d, t)?.abierto).toBe(miradaDe(d, t)?.abierto);
      }
      if (c.ultimo || !c.victimas.length) continue;
      expect(miradaALaVista(d, c.tCrac0 - CLAVA)!.x).toBeCloseTo(c.mirada.at(-1)!.x1, 5);
      for (const w of c.tambaleos.filter((x) => !x.cae)) {
        let hay = 0;
        for (let t = c.tSil0; t < c.t1; t += 0.03) hay = Math.max(hay, en(d, t).gente[w.quien]!.cabecea + en(d, t).gente[w.quien]!.clavada);
        expect(hay).toBeGreaterThan(0.5);
      }
    }
  });

  it("en el último silencio, hasta el soplo, la mirada se clava igual en las dos y el ave no hace nada distinto", () => {
    for (const n of [2, 5, 12]) for (let s = 1; s <= 12; s++) {
      const gana = (s * 5) % n, d = datos(n, [gana], s), c = d.ciclos.at(-1)!, tope = c.tCrac0 - 0.55;
      const mas = (i: number): number => {
        let m = 0;
        for (let t = c.tSil0; t < tope; t += 0.02) m = Math.max(m, clavadaEn(d, i, t));
        return m;
      };
      expect(mas(gana), `${n} personas, semilla ${s}`).toBeGreaterThan(0.95);
      expect(mas(d.rival), `${n} personas, semilla ${s}`).toBeGreaterThan(0.95);
      const alas = new Set<string>();
      for (let t = c.tSil0 + 1.1; t < tope - 0.2; t += 0.05) alas.add(JSON.stringify(alasEn(d, t)));
      expect(alas.size).toBe(1);
      expect(nombradosEn(c, c.tCrac0, 1.8)).toEqual([]);
    }
  });

  it("en el último silencio el rayo que se clava en quien gana es igual al que se clava en quien se duerme", () => {
    for (const n of [2, 5, 12]) for (let s = 1; s <= 12; s++) {
      const gana = (s * 5) % n, d = datos(n, [gana], s), c = d.ciclos.at(-1)!, sopla = c.tCae[0]! - SOPLO;
      // Cada vez que se detiene en alguien, medio segundo desde que llega y hasta el soplo: cuántos rayos hay, hacia quién y cómo son.
      const hasta = Math.min(12, ...c.tambaleos.map((w) => Math.floor((sopla - w.t0 - 0.02) / 0.04)));
      const paradas = c.tambaleos.map((w) => Array.from({ length: hasta }, (_, k) => {
        const e = en(d, w.t0 + 0.02 + 0.04 * k), r = e.rayos.slice(0, e.cuantosRayos).filter((q) => q.i === w.quien);
        return r.map((q) => [q.va.toFixed(3), q.luz.toFixed(3), q.soplo]);
      }));
      expect(paradas[0]!.flat().length, `${n} personas, semilla ${s}`).toBeGreaterThan(3);
      for (const p of paradas) expect(p, `${n} personas, semilla ${s}`).toEqual(paradas[0]);
    }
  });

  it("con muchos, los nombres que se leen son siempre los mismos", () => {
    for (const { d } of CASOS) for (const c of d.ciclos) {
      const vistos = new Set<number>();
      for (let t = c.tSil0; t < c.t1 + 2; t += 0.02) for (const i of nombradosEn(c, t, 1.3, 3)) vistos.add(i);
      expect([...vistos].sort((a, b) => a - b)).toEqual(c.victimas.slice(0, 3).sort((a, b) => a - b));
    }
  });

  it("los rayos nunca son más de los que se pueden dibujar", () => {
    for (const { d } of CASOS) for (let t = 0; t < d.tAmanecer0; t += 0.05) expect(en(d, t).cuantosRayos).toBeLessThanOrEqual(6);
  });

  it("nadie que siga en vela tiene un rayo encima cuando sale el soplo: queda claro quién se durmió y quién no", () => {
    for (const { d } of CASOS) for (const c of d.ciclos) if (c.victimas.length) {
      const e = en(d, c.tCae.at(-1)! + 0.05);
      e.gente.forEach((p) => { if (p.hace < 0) expect(p.clavada).toBeLessThan(0.05); });
      for (let k = 0; k < e.cuantosRayos; k++) expect(c.victimas).toContain(e.rayos[k]!.i);
    }
  });
});

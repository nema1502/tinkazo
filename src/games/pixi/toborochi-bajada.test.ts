// @vitest-environment node
import { describe, expect, it } from "vitest";
import { writeStory } from "../drama";
import { aMundo, distanciaDe } from "../tres/toborochi-3d-mapa";
import { azarDe, sembrar } from "./kit/azar";
import { conMarcador, enElPiso, geoDe, rondaDe } from "./toborochi-arbol";
import { lugarDeQuienNoSalio, tarimaDeUno } from "./toborochi-bajada";
import { planToborochi, type Datos } from "./toborochi-plan";

/** Quien llegó al final y no salió: con el golpe baja a la ronda, y se lo ve entero al lado de los demás. */

const RONDA = "6e049991d7e23bdc566d3adfff08cd81798c644bc54dd5daa18eb0a8938b2829";
const planDe = (n: number, s: number): Datos => {
  const rng = sembrar(s), ronda = ((s * 2654435761) >>> 0).toString(16).padStart(8, "0") + RONDA.slice(8);
  return planToborochi({ nombres: Array.from({ length: n }, (_, i) => `Persona ${i + 1}`), ganadores: [s % n], ronda, rng, idioma: "es", txt: (c) => c, azar: (e) => azarDe(ronda, e), historia: (a, g) => writeStory(rng, a, g) }).datos;
};
const PANTALLAS = [{ w: 1366, h: 768, k: 1.07, top: 82, bottom: 640 }, { w: 390, h: 844, k: 0.93, top: 100, bottom: 726 }, { w: 844, h: 390, k: 0.55, top: 50, bottom: 330 }];

describe("a dónde baja quien llegó al final y no salió", () => {
  it.each(PANTALLAS)("en $w por $h entra en la pantalla, no queda detrás de quien ganó y no pisa a nadie", (p) => {
    for (const n of [2, 3, 6, 12, 24, 60]) for (let s = 1; s <= 5; s++) {
      const d = planDe(n, s), g = geoDe(conMarcador(p, n), n), caso = `${n} personas, ronda ${s}`, otros = d.arriba.filter((i) => !d.ganan.includes(i)), r = g.r * enElPiso(g, n - d.arriba.length);
      for (const i of otros) {
        const a = lugarDeQuienNoSalio(d, g, i);
        expect(a.x - r, caso).toBeGreaterThan(0);
        expect(a.x + r, caso).toBeLessThan(g.w);
        expect(Math.abs(a.x - g.cx), caso).toBeGreaterThan(1.5 * r);
        for (const l of rondaDe(g, n - d.arriba.length)) expect(Math.hypot(l.x - a.x, l.y - a.y), caso).toBeGreaterThan(r);
        expect(lugarDeQuienNoSalio(d, g, i)).toEqual(a);
      }
    }
  });

  it.each(PANTALLAS)("en $w por $h queda afuera de la tarima de quien ganó, y nunca delante", (p) => {
    for (let n = 2; n <= 24; n++) for (let s = 1; s <= 6; s++) {
      const d = planDe(n, s), g = geoDe(conMarcador(p, n), n), caso = `${n} personas, ronda ${s}`, bajaron = n - d.arriba.length, tarima = tarimaDeUno(g, bajaron), medio = 0.27 * 2.1 * g.r * enElPiso(g, bajaron);
      for (const i of d.arriba.filter((q) => !d.ganan.includes(q))) {
        const a = lugarDeQuienNoSalio(d, g, i), m = aMundo(g, distanciaDe(g.h), a.x, a.y, 0);
        expect(Math.hypot(m.X - g.cx, m.Z - tarima.z), caso).toBeGreaterThan(tarima.radio + medio);
        expect(m.Z, caso).toBeLessThanOrEqual(tarima.z);
      }
    }
  });
});

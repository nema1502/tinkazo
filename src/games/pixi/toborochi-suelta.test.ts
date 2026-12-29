// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { writeStory } from "../drama";
import { azarDe, sembrar } from "./kit/azar";
import type { Contexto } from "./kit/tipos";
import { dondeEsta } from "./toborochi";
import { conMarcador, geoDe, type Pant } from "./toborochi-arbol";
import { planToborochi, vientoEn, type Datos } from "./toborochi-plan";

const RONDA = "6e049991d7e23bdc566d3adfff08cd81798c644bc54dd5daa18eb0a8938b2829";
function plan(n: number, semilla: number): Datos {
  const rng = sembrar(semilla), ronda = semilla.toString(16).padStart(8, "0") + RONDA.slice(8);
  const c: Contexto = {
    nombres: Array.from({ length: n }, (_, i) => `Persona ${i + 1}`), ganadores: [semilla % n], ronda, rng, idioma: "es", txt: (clave) => clave,
    azar: (etiqueta) => azarDe(ronda, etiqueta), historia: (actores, ganador) => writeStory(rng, actores, ganador),
  };
  return planToborochi(c).datos;
}
const PANTALLAS: Pant[] = [{ w: 1366, h: 768, k: 1.07, top: 82, bottom: 640 }, { w: 390, h: 844, k: 0.93, top: 100, bottom: 726 }];

describe("la flor que se suelta", () => {
  it("sigue en el mismo lugar, igual de girada y del mismo tamaño: nada pega un salto en el primer instante", () => {
    let sueltan = 0;
    for (const p of PANTALLAS) for (const n of [8, 24, 60]) for (let s = 1; s <= 4; s++) {
      const d = plan(n, s), g = geoDe(conMarcador(p, n), n);
      d.tCae.forEach((cae, i) => {
        if (!Number.isFinite(cae)) return;
        const en = (t: number): ReturnType<typeof dondeEsta> => dondeEsta(d, g, i, t, vientoEn(d, t), { x: g.cx, y: g.suelo }, 0.8), antes = en(cae - 1e-5), justo = en(cae + 1e-5), caso = `${p.w}, ${n} personas, semilla ${s}, la de ${i}`;
        expect(Math.abs(justo.rot - antes.rot), `${caso}: el giro`).toBeLessThan(0.01);
        expect(Math.hypot(justo.x - antes.x, justo.y - antes.y) / g.r, `${caso}: el lugar`).toBeLessThan(0.02);
        // Y sigue sin saltos hasta que llega.
        const dura = d.durCaida[i]!;
        for (let k = 0, rot = justo.rot; k < 60 * dura; k++) {
          const q = en(cae + (k + 1) / 60);
          expect(Math.abs(q.rot - rot), `${caso}, a ${k} cuadros`).toBeLessThan(0.25);
          rot = q.rot;
        }
        sueltan++;
      });
    }
    expect(sueltan).toBeGreaterThan(100);
  });
});

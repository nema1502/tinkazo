import { describe, expect, it } from "vitest";
import { writeStory } from "../drama";
import { azarDe, sembrar } from "./kit/azar";
import type { Contexto } from "./kit/tipos";
import { planToborochi, tPosa, type Datos } from "./toborochi-plan";
import { aguantanEn, AVISA, seLeenLosDeArriba, seNombran, seVanEn, sueltaEn } from "./toborochi-salida";

/** Que se vea venir quién se suelta del árbol, y que su nombre lo acompañe hasta el pasto. Sin decir nada de quien sigue arriba. */
const RONDA = "6e049991d7e23bdc566d3adfff08cd81798c644bc54dd5daa18eb0a8938b2829";
function datos(n: number, ganadores: number[], semilla: number): Datos {
  const rng = sembrar(semilla), ronda = RONDA.replace(/^.{8}/, semilla.toString(16).padStart(8, "0"));
  const ctx: Contexto = {
    nombres: Array.from({ length: n }, (_, i) => `Persona ${i + 1}`), ganadores, ronda, rng, idioma: "es",
    txt: (clave) => clave, azar: (etiqueta) => azarDe(ronda, etiqueta), historia: (actores, ganador) => writeStory(rng, actores, ganador),
  };
  return planToborochi(ctx).datos;
}

describe("la salida de alguien en el Toborochi", () => {
  it("la flor se afloja antes de soltarse, a la vista, y solo la de quien se va", () => {
    for (const n of [3, 4, 12, 40]) for (let s = 1; s <= 6; s++) {
      const d = datos(n, [(s * 5) % n], s);
      d.tCae.forEach((cae, i) => {
        if (!Number.isFinite(cae)) {
          for (let t = 0; t < d.tPico; t += 0.1) expect(sueltaEn(d, i, t)).toBe(0);
          return;
        }
        expect(sueltaEn(d, i, cae - AVISA - 0.01)).toBe(0);
        expect(sueltaEn(d, i, cae - 0.2)).toBe(1);
        expect(sueltaEn(d, i, cae)).toBe(0);
        // Se la nombra desde que se le afloja la flor, mientras baja y un rato ya en el pasto.
        for (const t of [cae - 0.3, cae + 0.1, tPosa(d, i) - 0.05, tPosa(d, i) + 0.3]) expect(seVanEn(d, t)).toContain(i);
      });
    }
  });

  it("van en el orden en que se sueltan, y cuando nadie se va no hay nadie", () => {
    const d = datos(12, [5], 3);
    for (let t = 0; t < d.tPico; t += 0.07) {
      const van = seVanEn(d, t);
      expect(van).toEqual([...van].sort((a, b) => d.tCae[a]! - d.tCae[b]! || a - b));
      for (const i of van) expect(d.ganan).not.toContain(i);
    }
    expect(seVanEn(d, 0.5)).toEqual([]);
    expect(seVanEn(d, d.tPico)).toEqual([]);
  });

  it("quien se engancha más abajo se nombra mientras dura el susto, y nadie más", () => {
    let vistos = 0;
    for (let s = 1; s <= 30; s++) {
      const d = datos(6, [s % 6], s), e = d.engancha;
      if (!e) continue;
      vistos++;
      expect(aguantanEn(d, e.t + 0.3)).toContain(e.quien);
      expect(aguantanEn(d, e.t + 1.2)).not.toContain(e.quien);
      for (let t = 0; t < d.tPico; t += 0.1) for (const i of aguantanEn(d, t)) expect(i === e.quien || d.hilos.some((h) => h.quien === i)).toBe(true);
    }
    expect(vistos).toBeGreaterThan(0);
  });

  it("los nombres de quienes siguen arriba se callan solo mientras se confunden con el de quien se suelta, y vuelven mientras baja", () => {
    let vuelven = 0;
    for (const n of [3, 4, 12]) for (let s = 1; s <= 12; s++) {
      const d = datos(n, [(s * 5) % n], s), caen = d.tCae.filter(Number.isFinite);
      for (const cae of caen) for (const u of [-AVISA + 0.01, -0.2, 0, 0.35]) expect(seLeenLosDeArriba(d, cae + u)).toBe(false);
      let seguido = 0;
      for (let t = 0; t < d.tPico; t += 0.02) {
        const seLeen = seLeenLosDeArriba(d, t);
        if (seLeen && d.tCae.some((cae, i) => t > cae && t < tPosa(d, i))) vuelven++;
        // Cuando aparecen, se quedan un rato: nada parpadea.
        if (!seLeen && seguido) expect(seguido).toBeGreaterThan(0.6);
        seguido = seLeen ? seguido + 0.02 : 0;
      }
    }
    expect(vuelven).toBeGreaterThan(0);
  });

  it("con mucha gente en un celular se nombra de a una persona, y con poca o en una pantalla ancha, hasta tres", () => {
    expect([seNombran(40, true), seNombran(12, true), seNombran(40, false)]).toEqual([1, 3, 3]);
  });
});

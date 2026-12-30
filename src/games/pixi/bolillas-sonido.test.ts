import { describe, expect, it } from "vitest";
import { problemasDeTono } from "./kit/sonido";
import { SILENCIO, VENTANA, cuantasNotas, eventosDe, sonidosDe } from "./bolillas-sonido";
import { planDePrueba } from "./bolillas-de-prueba";

/** El sonido de Bolillas, sin audio: qué suena, a qué hora, y que no diga quién gana. */
describe("lo que suena", () => {
  const casos = [2, 5, 12, 30, 200].flatMap((n) => [false, true].map((apurado) => planDePrueba(n, 1, 3, apurado).datos));

  it("todo cabe en la voz del estadio, cada sonido tiene su clave, y con el estadio mudo no suena nada", () => {
    for (const d of casos) {
      const xs = sonidosDe(d);
      expect(new Set(xs.map((x) => x.ev.clave)).size).toBe(xs.length);
      for (const { t, ev } of xs) {
        expect(problemasDeTono(ev.grado, ev.cat, { ...(ev.vol === undefined ? {} : { vol: ev.vol }), ...(ev.dur === undefined ? {} : { dur: ev.dur }) }), ev.clave).toEqual([]);
        expect(eventosDe(d, t + 0.001, true)).toContainEqual(ev);
        expect(eventosDe(d, t + VENTANA + 0.001, true)).not.toContainEqual(ev);
        expect(eventosDe(d, t + 0.001, false)).toEqual([]);
      }
    }
  });

  it("cada tiro tiene el ¡tink! del dedo, y el que saca a otra, el clic que se oye en un teléfono con su golpe grave", () => {
    const d = planDePrueba(12, 1, 2).datos, xs = sonidosDe(d);
    d.tiros.forEach((x, i) => {
      expect(xs.find((y) => y.ev.clave === `tink:${i}`)?.t).toBe(x.tTira);
      const choque = xs.find((y) => y.ev.clave === `choque:${i}`);
      if (x.como === "saca" || x.como === "vueltas") {
        expect(choque?.t).toBe(x.t);
        expect(choque?.ev).toMatchObject({ cat: "climax" });
        expect(choque?.ev.vol).toBeGreaterThanOrEqual(0.08);
        expect(xs.some((y) => y.ev.clave === `golpe:${i}`)).toBe(true);
      } else expect(choque).toBeUndefined();
    });
  });

  it("quien se va deja una nota, cada una más alta que la anterior", () => {
    const d = planDePrueba(12).datos, notas = sonidosDe(d).filter((x) => x.ev.clave.startsWith("nota:")).map((x) => x.ev.grado);
    expect(notas).toHaveLength(cuantasNotas(d));
    notas.forEach((g, i) => i && expect(g).toBeGreaterThan(notas[i - 1] as number));
  });

  it("antes de que una caiga hay silencio, y nada de lo que suena dice cuál de las dos es", () => {
    for (const d of casos) {
      const calla = d.final.tCae - SILENCIO * d.E;
      expect(sonidosDe(d).filter((x) => x.t > calla && x.t < d.final.tCae)).toEqual([]);
      const otro = { ...d, ganador: d.rival, ganadores: [d.rival], final: { ...d.final, pierde: d.ganador } };
      expect(sonidosDe(otro)).toEqual(sonidosDe(d));
    }
  });
});

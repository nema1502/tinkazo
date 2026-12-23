import { describe, expect, it } from "vitest";
import { writeStory } from "../drama";
import { planGuajojo, xDe, zDe } from "./guajojo-plan";
import { azarDe, sembrar } from "./kit/azar";
import type { Contexto } from "./kit/tipos";

/**
 * La historia del Guajojó cambió (la noche en vela) y lo que pasa no: con un ganador, los mismos hechos a la misma hora, las
 * mismas salidas y el mismo final que antes, número por número. Las huellas se sacaron del plan de antes de contar la historia nueva.
 */
const RONDA = "6e049991d7e23bdc566d3adfff08cd81798c644bc54dd5daa18eb0a8938b2829";

function contexto(n: number, ganadores: number[], semilla: number): Contexto {
  const rng = sembrar(semilla), ronda = RONDA.replace(/^.{8}/, semilla.toString(16).padStart(8, "0"));
  return {
    nombres: Array.from({ length: n }, (_, i) => `Persona ${i + 1}`), ganadores, ronda, rng, idioma: "es",
    txt: (clave) => clave, azar: (etiqueta) => azarDe(ronda, etiqueta), historia: (actores, ganador) => writeStory(rng, actores, ganador),
  };
}

/** Todo lo que decide el plan y cuándo, sin las palabras. */
function huella(n: number): string {
  let h = 0x811c9dc5;
  const suma = (x: unknown): void => {
    for (const c of JSON.stringify(x, (_k, v: unknown) => (typeof v === "number" ? (Number.isFinite(v) ? +v.toFixed(6) : "nunca") : v))) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
  };
  for (let s = 1; s <= 12; s++) {
    const p = planGuajojo(contexto(n, [(s * 5) % n], s)), d = p.datos;
    suma([p.duracion, p.arco, p.decisivo, p.normal, p.marcadorApagado, d.ganador, d.rival, d.tLista0, d.tLista1, d.tAmanecer0, d.sienta, d.cicloDe, d.orden]);
    suma(d.ciclos.map((c) => [c.c, c.ultimo, c.practica, c.corto, c.t0, c.tSil0, c.tCrac0, c.t1, c.victimas, c.tCae, c.notas, c.mirada, c.tambaleos, c.destacado ?? null, c.primero ?? null]));
    suma(p.guion.map((l) => [l.t, l.calor ?? null, l.prioridad ?? null, l.palabra ?? null, l.hecho ?? null, l.texto !== undefined]));
    for (let q = 0; q <= 20; q++) {
      const t = (p.duracion * q) / 20, r = p.respuestas(t);
      suma([p.marcador(t), r.adelante.quienes, r.paso, d.sienta.map((_, i) => [xDe(d, i, t), zDe(d, i, t)])]);
    }
  }
  return h.toString(16).padStart(8, "0");
}

describe("la noche en vela cuenta lo mismo que antes, a la misma hora", () => {
  it.each([[2, "2b7b8329"], [3, "dd1e7440"], [5, "02ed51f2"], [8, "f630dba9"], [12, "052495ff"], [18, "623cd484"], [30, "bb51d4c6"], [60, "433f6c87"], [65, "3760ee0b"], [200, "9d4d3b16"]])("con %i personas", (n, antes) => {
    expect(huella(n)).toBe(antes);
  });
});

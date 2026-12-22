import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { writeStory } from "../drama";
import { azarDe, sembrar } from "./kit/azar";
import { NOMBRE_SALIDA, nombresDe, nombresQueSalen, planBolillas, type Datos } from "./bolillas-plan";
import { TEXTOS } from "./bolillas-textos";

const RONDA = "6e049991d7e23bdc566d3adfff08cd81798c644bc54dd5daa18eb0a8938b2829";

/** El contexto que arma el kit, con un azar sembrado y los textos del juego (como en los otros suites de bolillas). */
function contexto(n: number, ganadores = [Math.min(n - 1, 3)]): Parameters<typeof planBolillas>[0] {
  const rng = sembrar(7);
  return {
    nombres: Array.from({ length: n }, (_, i) => `Persona ${i + 1}`),
    ganadores,
    ronda: RONDA,
    rng,
    idioma: "es",
    txt: (clave) => {
      const v = (TEXTOS.es as Record<string, string>)[clave];
      return v ?? clave;
    },
    azar: (etiqueta) => azarDe(RONDA, etiqueta),
    historia: (actores, ganador) => writeStory(rng, actores, ganador),
  };
}

/** Un plan real, como el que corre la escena. */
const datosDe = (n: number, ganadores?: number[]): Datos => planBolillas(contexto(n, ganadores)).datos;

const fuente = (f: string): string => readFileSync(new URL(`./${f}`, import.meta.url), "utf8");
/** La fuente sin comentarios: para mirar el código y no los avisos. */
const codigo = (f: string): string => fuente(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

describe("bolillas: el nombre pegado a la canica (la regla del niño)", () => {
  it("cada canica lleva su nombre desde que entra rodando hasta que cruza la tiza, toda la troya", () => {
    for (const n of [2, 8, 12, 18, 60]) {
      const d = datosDe(n);
      for (let t = 0; t <= d.duracion + 0.5; t += 0.1) {
        const esperados = d.canicas.filter((i, slot) => {
          if (t < (d.entradas[slot]?.t ?? 0)) return false;
          const tiro = d.tiros.find((x) => x.slot === slot);
          return !tiro || t < tiro.t + tiro.salida.vuelo;
        });
        expect(nombresDe(d, t), `con ${n} a los ${t.toFixed(1)}`).toEqual(esperados);
      }
      // A mitad de la troya hay nombres (hasta el 13 de diciembre de 2026 no había ninguno), y la que gana tiene el suyo.
      const medio = ((d.tiros[0]?.t ?? d.tTroya) + d.casi.t) / 2;
      expect(nombresDe(d, medio).length, `con ${n}`).toBeGreaterThan(0);
      expect(nombresDe(d, d.duracion), `con ${n}`).toContain(d.ganador);
    }
  });

  it("todas las canicas tienen su nombre antes del primer tiro, y la que entra lo trae desde el primer cuadro", () => {
    for (const n of [3, 8, 12, 18]) {
      const d = datosDe(n);
      const antes = (d.tiros[0]?.tMano ?? d.tTroya) - 0.6;
      expect(nombresDe(d, antes).sort((a, b) => a - b), `con ${n}`).toEqual([...d.canicas].sort((a, b) => a - b));
      d.entradas.forEach((en, slot) => {
        expect(nombresDe(d, en.t - 0.01), `con ${n}`).not.toContain(d.canicas[slot]);
        expect(nombresDe(d, en.t + 0.01), `con ${n}`).toContain(d.canicas[slot]);
      });
    }
  });

  it("con cuatro premios o más también: los nombres no esperan a que queden tres", () => {
    const d = datosDe(12, [0, 1, 2, 3, 4]);
    const medio = ((d.tiros[0]?.t ?? d.tTroya) + d.casi.t) / 2;
    expect(nombresDe(d, medio).length).toBeGreaterThan(3);
    for (const g of d.ganadores) expect(nombresDe(d, d.duracion)).toContain(g);
  });

  it("el de la que sale se queda donde cruzó la tiza, se apaga, y nunca es el de quien gana", () => {
    for (const n of [8, 18]) {
      const d = datosDe(n);
      for (const tiro of d.tiros) {
        const cruza = tiro.t + tiro.salida.vuelo;
        expect(nombresQueSalen(d, cruza - 0.01).some((x) => x.persona === tiro.diana), `con ${n}: antes de cruzar va pegado a su canica`).toBe(false);
        const recien = nombresQueSalen(d, cruza + 0.05).find((x) => x.persona === tiro.diana);
        expect(recien, `con ${n}`).toBeDefined();
        expect(recien?.donde).toEqual(tiro.salida.tiza);
        expect(recien?.velo).toBe(1);
        // Se tacha enseguida, como los de la grilla: una canica que sigue puede estar al lado, y sin la raya parecía el nombre de ella.
        expect(recien?.tacha ?? 1).toBeLessThan(0.5);
        expect(nombresQueSalen(d, cruza + 0.4).find((x) => x.persona === tiro.diana)?.tacha, `con ${n}`).toBe(1);
        expect(nombresQueSalen(d, cruza + NOMBRE_SALIDA + 0.01).some((x) => x.persona === tiro.diana), `con ${n}: se apaga`).toBe(false);
      }
      for (let t = 0; t <= d.duracion + 2; t += 0.1) expect(nombresQueSalen(d, t).some((x) => x.persona === d.ganador)).toBe(false);
    }
  });
});

describe("bolillas: los nombres en la escena", () => {
  it("van del lado donde no tapan a nadie, y la coronación retira el de quien gana (S12)", () => {
    const f = codigo("bolillas.ts");
    expect(f).toMatch(/ladosDe\(/);
    expect(f).toMatch(/nombresDe\(d, t\)/);
    expect(f).toMatch(/if \(k\.coronado && i === d\.ganador\) continue;/);
    expect(f).toMatch(/nombresQueSalen\(d, t\)/);
  });

  it("con más de doce, la grilla de la tanda previa muestra a todos desde el primer cuadro", () => {
    const f = codigo("bolillas.ts");
    expect(f).toMatch(/plan\.datos\.oleadas\.length \? armarGrilla\(/);
    const d = datosDe(18);
    expect(d.oleadas.length).toBeGreaterThan(0);
    expect(d.tGrilla).toBeGreaterThan(d.oleadas.at(-1)?.t ?? 0);
    // Las canicas entran recién cuando se va la grilla.
    for (const en of d.entradas) expect(en.t).toBeGreaterThanOrEqual(d.tGrilla);
  });
});

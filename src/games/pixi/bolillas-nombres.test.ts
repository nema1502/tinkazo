import { describe, expect, it } from "vitest";
import { writeStory } from "../drama";
import { planNombres } from "../nombres";
import { azarDe, sembrar } from "./kit/azar";
import { haciaAdentro, ladosDe, lugarDelNombre, type CanicaConNombre, type Zona } from "./bolillas-nombres";
import { CANICA_R, planBolillas } from "./bolillas-plan";
import { TEXTOS } from "./bolillas-textos";

const RONDA = "6e049991d7e23bdc566d3adfff08cd81798c644bc54dd5daa18eb0a8938b2829";
const siembraDe = (n: number, semilla: number): { x: number; y: number }[] => {
  const rng = sembrar(semilla);
  return planBolillas({
    nombres: Array.from({ length: n }, (_, i) => `Persona ${i}`), ganadores: [0], ronda: RONDA, rng, idioma: "es",
    txt: (clave) => (TEXTOS.es as unknown as Record<string, string>)[clave] ?? clave,
    azar: (etiqueta) => azarDe(RONDA, etiqueta),
    historia: (actores, ganador) => writeStory(rng, actores, ganador),
  }).datos.posiciones;
};

const encima = (a: Zona, b: Zona): number =>
  Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));

/** Las pantallas: el círculo (centro y unidad), la zona libre y lo que mide un nombre ahí. */
const PANTALLAS = [
  { nombre: "proyector", cx: 640, cy: 348, e: 239, zona: { x0: 8, y0: 82, x1: 1272, y1: 610 }, w: 158, h: 35 },
  { nombre: "celular", cx: 195, cy: 413, e: 178, zona: { x0: 4, y0: 100, x1: 386, y1: 720 }, w: 106, h: 35 },
];

describe("de qué lado va cada nombre", () => {
  it("con una canica sola va arriba, y si arriba no hay lugar, abajo", () => {
    const zona = { x0: 0, y0: 0, x1: 400, y1: 400 };
    expect(ladosDe([{ x: 200, y: 200, r: 20, w: 100, h: 30 }], zona, 4)).toEqual([{ sx: 0, sy: -1 }]);
    expect(ladosDe([{ x: 200, y: 20, r: 20, w: 100, h: 30 }], zona, 4)).toEqual([{ sx: 0, sy: 1 }]);
  });

  it("no pisa lo que no se tapa, como el contador", () => {
    const c = { x: 200, y: 100, r: 20, w: 100, h: 30 };
    const [l] = ladosDe([c], { x0: 0, y0: 0, x1: 400, y1: 400 }, 4, [{ x0: 100, y0: 40, x1: 300, y1: 79 }]);
    expect(l?.sy).not.toBe(-1);
  });

  it("un nombre que no molesta se queda en el lado que tenía en el turno de antes", () => {
    const zona = { x0: 0, y0: 0, x1: 900, y1: 600 };
    const cs = [{ x: 200, y: 300, r: 20, w: 100, h: 30 }, { x: 600, y: 300, r: 20, w: 100, h: 30 }];
    const derecha = { sx: 1, sy: 0 };
    expect(ladosDe(cs, zona, 4, [], [derecha, undefined])).toEqual([derecha, { sx: 0, sy: -1 }]);
    // Si ahí tapa a otra canica, se corre.
    expect(ladosDe([cs[0] as CanicaConNombre, { x: 290, y: 300, r: 20, w: 100, h: 30 }], zona, 4, [], [derecha, undefined])[0]).not.toEqual(derecha);
  });

  it("con el cartel a la vista, el nombre que iba arriba pasa a donde entra, y no tapa a la canica del primero, que va sin nombre", () => {
    const zona = { x0: 4, y0: 320, x1: 1362, y1: 662 };
    const primera = { x: 743, y: 430, r: 20, w: 0, h: 0 };
    const [l, sinNombre] = ladosDe([{ x: 743, y: 355, r: 20, w: 160, h: 40 }, primera], zona, 5);
    expect(sinNombre).toEqual({ sx: 0, sy: -1 });
    const q = lugarDelNombre({ x: 743, y: 355, r: 20, w: 160, h: 40 }, l ?? { sx: 0, sy: 0 }, 5);
    expect(q.y - 20).toBeGreaterThanOrEqual(zona.y0);
    expect(encima({ x0: q.x - 80, x1: q.x + 80, y0: q.y - 20, y1: q.y + 20 }, { x0: 723, x1: 763, y0: 410, y1: 450 })).toBe(0);
  });

  it("el de la última va por dentro del círculo", () => {
    expect(haciaAdentro({ x: 0.1, y: -0.9 }).sy).toBe(1);
    expect(haciaAdentro({ x: 0.1, y: 0.9 }).sy).toBe(-1);
  });

  it.each(PANTALLAS)("en $nombre, con dos a doce canicas, casi ningún nombre tapa a otro ni a una canica ajena", ({ cx, cy, e, zona, w, h }) => {
    let tapados = 0;
    let total = 0;
    for (const n of [2, 5, 8, 12]) {
      for (let semilla = 1; semilla <= 12; semilla++) {
        const cs: CanicaConNombre[] = siembraDe(n, semilla).map((p) => ({ x: cx + p.x * e, y: cy + p.y * e, r: CANICA_R * e, w, h }));
        const lados = ladosDe(cs, zona, 4);
        expect(ladosDe(cs, zona, 4)).toEqual(lados);
        const cajas = cs.map((c, i) => {
          const q = lugarDelNombre(c, lados[i] as (typeof lados)[number], 4);
          return { x0: q.x - w / 2, x1: q.x + w / 2, y0: q.y - h / 2, y1: q.y + h / 2 };
        });
        cajas.forEach((a, i) => {
          total++;
          expect(encima(a, zona)).toBeGreaterThan(0.9 * w * h);
          // Ninguna canica queda debajo de un nombre: a lo sumo un tercio.
          const canica = cs.reduce((m, c, j) => (j === i ? m : Math.max(m, encima(a, { x0: c.x - c.r, x1: c.x + c.r, y0: c.y - c.r, y1: c.y + c.r }) / (4 * c.r * c.r))), 0);
          const nombre = cajas.reduce((m, b, j) => (j === i ? m : Math.max(m, encima(a, b) / (w * h))), 0);
          if (canica > 1 / 3 || nombre > 0.1) tapados++;
        });
      }
    }
    expect(tapados / total).toBeLessThan(0.03);
  });
});

describe("lo que dice cada nombre", () => {
  it.each([
    ["apellidos parecidos y uno repetido", ["Ana Paz", "Ana Pérez", "Ana Paz"]],
    ["los números que ya traía la lista", ["Sol Vargas", "Sol Vargas 10", "Sol Vargas 11"]],
    ["el mismo apellido con otro segundo nombre", ["Florentina María Fernández", "Florentina Victoria Fernández"]],
    ["la misma tilde escrita de dos maneras", ["Ana Ávila", "Ana A\u0301vila"]],
  ])("dos canicas nunca dicen lo mismo, con el apellido o con la inicial: %s", (_, parecidos) => {
    // Con cuatro juegan todos en el círculo. Con dieciocho y doscientos, los nombres pasan antes por la lista del cielo.
    for (const n of [4, 18, 200]) {
      const { formas } = planNombres([...parecidos, ...Array.from({ length: n - parecidos.length }, (_, i) => `Equipo${i}`)]);
      for (const nivel of [2, 3]) expect(new Set(formas.map((f) => (f[nivel - 1] as string).normalize("NFC").toLowerCase())).size, `con ${n}`).toBe(n);
    }
  });
});

import { describe, expect, it } from "vitest";
import { writeStory } from "../drama";
import { azarDe, sembrar } from "./kit/azar";
import { validarGuion } from "./kit/guion";
import { problemasDeRespuestas } from "./kit/respuestas";
import type { Contexto } from "./kit/tipos";
import { marcarStand } from "../../ensayo-modo";
import { conMarcador, geoDe, rondaDe, type Pant } from "./toborochi-arbol";
import { LUZ_CUELLO, LUZ_PANZA, crecenEn, enElArbolEn, lugarFinal, luzDelArbol, planToborochi } from "./toborochi-plan";
import { TEXTOS } from "./toborochi-textos";

/**
 * El Toborochi con un premio y con varios. Con uno, los números del plan son los de siempre: la huella de trescientas rondas se
 * anotó antes de contar la historia nueva.
 */

const RONDA = "6e049991d7e23bdc566d3adfff08cd81798c644bc54dd5daa18eb0a8938b2829";
const contexto = (n: number, ganadores: number[], semilla: number, idioma: "es" | "en" = "es"): Contexto => {
  const rng = sembrar(semilla), ronda = ((semilla * 2654435761) >>> 0).toString(16).padStart(8, "0") + RONDA.slice(8);
  return {
    nombres: Array.from({ length: n }, (_, i) => `Persona ${i + 1}`), ganadores, ronda, rng, idioma,
    txt: (clave, ...args) => {
      const v = (TEXTOS[idioma] as Record<string, string | ((...a: unknown[]) => string)>)[clave];
      return typeof v === "function" ? v(...args) : (v ?? clave);
    },
    azar: (etiqueta) => azarDe(ronda, etiqueta),
    historia: (actores, ganador) => writeStory(rng, actores, ganador),
  };
};
const plan = (n: number, ganadores: number[], semilla: number): ReturnType<typeof planToborochi> => planToborochi(contexto(n, ganadores, semilla));

const LISTAS = [2, 3, 5, 8, 12, 18, 30, 60, 65, 200];
/** Los números de una ronda: qué pasa, a quién y cuándo. */
const numeros = (n: number, semilla: number): string => {
  const p = plan(n, [(semilla * 7) % n], semilla), d = p.datos;
  return JSON.stringify([
    p.duracion, p.decisivo, p.marcadorApagado, p.arco, d.ganador, d.rival, d.ladoGanador, d.tTandas, d.tOla0, d.tQuedan0, d.tColibri0, d.tPico, d.tCalla, d.lejos, d.sinNombres,
    d.olas, d.calmas.map((c) => [c.j, c.t0, c.t1]), d.tCae, d.causa, d.durCaida, d.vuelo, d.hilos, d.engancha, d.visitas.map((v) => [v.quien, v.llega, v.sale, v.lado]), d.lugar.map((l) => [l.u, l.v, l.rama]),
    [0.1, 0.4, 0.7, 0.9, 1].map((q) => p.marcador(p.duracion * q)),
  ], (_, v: unknown) => (typeof v === "number" ? Math.round(v * 1e6) / 1e6 : v));
};
const huella = (texto: string): string => {
  let a = 0x811c9dc5, b = 0x1234567;
  for (let i = 0; i < texto.length; i++) {
    a = Math.imul(a ^ texto.charCodeAt(i), 0x01000193);
    b = Math.imul(b ^ a, 0x5bd1e995) + i;
  }
  return (a >>> 0).toString(16).padStart(8, "0") + (b >>> 0).toString(16).padStart(8, "0");
};

describe("con un premio, los números de siempre", () => {
  it("trescientas rondas dan la misma huella: quién sale, a qué hora y cuánto dura", () => {
    const todas = LISTAS.map((n) => huella(Array.from({ length: 30 }, (_, s) => numeros(n, s + 1)).join("\n")));
    expect(todas).toEqual([
      "40818506d1d09a99", "acd0b8352daba71e", "1980166b4050d26f", "7252d2f039f1aa7a", "5717f486a14adc0a",
      "5eb65e9d33e800b9", "c50f5a9c542d2f57", "96ab88408095323f", "8ae37a9946c5b284", "08936e1bee579eca",
    ]);
  });
});

/** `k` ganadores distintos de una lista de `n`, sembrados. */
const ganadoresDe = (n: number, k: number, s: number): number[] => {
  const g: number[] = [], r = sembrar(s * 131 + n);
  while (g.length < k) {
    const i = Math.floor(r() * n);
    if (!g.includes(i)) g.push(i);
  }
  return g;
};
const CASOS: readonly (readonly [number, number])[] = [[2, 2], [3, 2], [3, 3], [5, 4], [8, 3], [12, 2], [12, 3], [12, 5], [12, 7], [18, 10], [30, 12], [60, 5], [60, 40], [200, 3], [200, 100]];
const cadaRonda = (que: (p: ReturnType<typeof planToborochi>, gs: number[], caso: string, n: number, k: number, s: number) => void): void => {
  for (const [n, k] of CASOS) for (let s = 1; s <= 25; s++) {
    const gs = ganadoresDe(n, k, s);
    que(plan(n, gs, s), gs, `${n} personas, ${k} premios, ronda ${s}`, n, k, s);
  }
};

describe("con varios premios, en el mismo juego", () => {
  it("arriba se quedan todos los que ganan y nadie más: ninguna persona con premio cae", () => {
    cadaRonda((p, gs, caso) => {
      const d = p.datos;
      expect(d.ganan, caso).toEqual(gs);
      expect(enElArbolEn(d, p.duracion).sort((a, b) => a - b), caso).toEqual([...gs].sort((a, b) => a - b));
      expect([...d.arriba].sort((a, b) => a - b), caso).toEqual([...gs].sort((a, b) => a - b));
      for (const o of d.olas) for (const q of gs) expect(o.cae, caso).not.toContain(q);
    });
  });

  it("cada uno tiene su golpe, del último lugar al primero, y el del primero es el final", () => {
    cadaRonda((p, gs, caso, n, k) => {
      const d = p.datos, horas = gs.map((q) => d.tPremio[q] as number);
      expect(horas[0], caso).toBe(Infinity);
      expect((d.visitas.at(-1) as { quien: number }).quien, caso).toBe(gs[0]);
      for (let m = 2; m < k; m++) expect(horas[m], caso).toBeLessThanOrEqual(horas[m - 1] as number);
      for (const h of horas.slice(1)) {
        expect(h, caso).toBeGreaterThan(d.tColibri0);
        expect(h, caso).toBeLessThan(d.tPico);
      }
      for (let i = 0; i < n; i++) if (!gs.includes(i)) expect(d.tPremio[i], caso).toBe(Infinity);
      // Los tres primeros, siempre con su visita: a 0,7 segundos uno de otro. El nombre queda puesto arriba de quien ya ganó.
      if (k === 2 || k === 3 || k > 10 || k > n / 2) {
        const v = d.visitas.map((x) => x.quien);
        expect(v, caso).toEqual(gs.slice(0, 3).reverse());
        for (let m = 1; m < d.visitas.length; m++) expect((d.visitas[m] as { llega: number }).llega - (d.visitas[m - 1] as { llega: number }).llega, caso).toBeCloseTo(0.7, 9);
        expect(new Set(horas.slice(3)).size, caso).toBeLessThanOrEqual(1);
      } else {
        // De cuatro a diez, una pasada flor por flor: a 0,7 segundos como mucho cada una, y nunca más de 2,9 en total.
        expect(d.visitas.map((x) => x.quien), caso).toEqual([...gs].reverse());
        expect((d.visitas.at(-1) as { llega: number }).llega - (d.visitas[0] as { llega: number }).llega, caso).toBeCloseTo(Math.min(2.9, 0.7 * (k - 1)), 9);
      }
    });
  });

  it("no alarga: dura menos que cuando cada premio esperaba su calma, y nunca dos segundos más que con un premio", () => {
    for (const [n, k] of CASOS) {
      let uno = 0, varios = 0;
      for (let s = 1; s <= 200; s++) {
        const gs = ganadoresDe(n, k, s);
        uno += plan(n, gs.slice(0, 1), s).duracion / 200;
        varios += plan(n, gs, s).duracion / 200;
      }
      // Con el mismo trabajo, el plan dura menos que con un premio.
      expect(varios - uno, `${n} personas, ${k} premios`).toBeLessThan(0.7);
    }
  });

  it("antes de la ráfaga que los deja solos no se marca a nadie, y ese es el momento decisivo", () => {
    cadaRonda((p, gs, caso, n) => {
      const d = p.datos, ultima = d.olas.at(-1) as { t0: number };
      expect(p.decisivo, caso).toBeLessThanOrEqual(gs.length < n ? Math.max(0, ultima.t0) : d.tColibri0);
      for (const l of p.guion) if (l.hecho?.tipo === "gano") expect(l.t, caso).toBeGreaterThan(d.tColibri0);
    });
  });

  it("el guion cumple la regla del niño, sin huecos, y el contador queda con los que ganan", () => {
    cadaRonda((p, gs, caso, n) => {
      const nombres = Array.from({ length: n }, (_, i) => `Persona ${i + 1}`), r = validarGuion(p.guion, p.duracion, { nino: true, nombres });
      expect(r.problemas, caso).toEqual([]);
      expect(r.huecoMax, caso).toBeLessThanOrEqual(4);
      expect(p.marcador(p.duracion), caso).toBe(gs.length);
      expect(p.quedanAlFinal, caso).toBe(gs.length);
      expect(problemasDeRespuestas(p, { n, ganadores: gs }), caso).toEqual([]);
    });
  });

  it("dice quién gana en cada visita y anuncia el primer lugar, en los dos idiomas y en el stand", () => {
    const dichas = (idioma: "es" | "en"): string[] => planToborochi(contexto(12, [4, 7, 1], 3, idioma)).guion.map((l) => (typeof l.texto === "function" ? l.texto() : l.texto)).filter((x): x is string => !!x);
    expect(dichas("es")).toEqual(expect.arrayContaining(["¡Ganan quienes siguen arriba!", "¡Gana Persona 2!", "¡Gana Persona 8!", "¡Y el primer lugar!"]));
    expect(dichas("en")).toEqual(expect.arrayContaining(["Everyone still up there wins!", "Persona 2 wins!", "And first place!"]));
    marcarStand(true);
    try {
      expect(dichas("es")).toEqual(expect.arrayContaining(["¡Salen quienes siguen arriba!", "¡Sale Persona 2!"]));
      expect(dichas("en")).toEqual(expect.arrayContaining(["Everyone still up there is picked!", "Persona 2 is picked!"]));
    } finally {
      marcarStand(false);
    }
  });
});

describe("las que quedan crecen y se hacen lugar", () => {
  const PANTALLAS: Pant[] = [{ w: 1920, h: 1080, k: 1.5, top: 82, bottom: 974 }, { w: 1280, h: 720, k: 1, top: 82, bottom: 614 }, { w: 390, h: 844, k: 0.93, top: 100, bottom: 726 }, { w: 844, h: 390, k: 0.54, top: 60, bottom: 330 }];
  it("todas lo mismo, sin taparse la cara, enteras en la pantalla y debajo del contador", () => {
    for (const p of PANTALLAS) for (const [n, k] of [[12, 1], [200, 1], ...CASOS] as const) for (let s = 1; s <= 8; s++) {
      const d = plan(n, ganadoresDe(n, k, s), s).datos, g = geoDe(conMarcador(p, n), n), caso = `${p.w} por ${p.h}, ${n} personas, ${k} premios, ronda ${s}`;
      const R = g.r * crecenEn(d, g, Infinity), ps = d.arriba.map((i) => lugarFinal(d, g, i));
      expect(crecenEn(d, g, d.tQuedan0), caso).toBe(1);
      expect(R, caso).toBeGreaterThanOrEqual(g.r);
      expect(R, caso).toBeLessThanOrEqual(Math.max(g.r, 0.13 * g.w) + 1e-9);
      ps.forEach((a, i) => {
        expect(a.x - R, caso).toBeGreaterThan(-1);
        expect(a.x + R, caso).toBeLessThan(g.w + 1);
        expect(a.y - R, caso).toBeGreaterThan(g.cima - 1);
        expect(a.y, caso).toBeLessThan(g.suelo);
        // La persona sentada ocupa poco más de la mitad del ancho de su flor.
        if (R > g.r * 1.05) ps.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.y - b.y) / R, caso).toBeGreaterThan(1.5));
      });
    }
  });
});

describe("la luz del árbol es el reloj del juego", () => {
  it("la panza se llena con cada persona que aterriza, nunca baja, y con el golpe llega a la copa", () => {
    for (const [n, k] of [[2, 1], [12, 1], [60, 1], ...CASOS] as const) {
      const p = plan(n, ganadoresDe(n, k, 5), 5), d = p.datos;
      let antes = 0;
      for (let t = 0; t <= p.duracion; t += 0.05) {
        const luz = luzDelArbol(d, t, 0, false);
        expect(luz, `${n} y ${k} a los ${t.toFixed(2)} s`).toBeGreaterThanOrEqual(antes - 1e-9);
        antes = luz;
      }
      expect(luzDelArbol(d, 0, 0, false)).toBe(0);
      expect(luzDelArbol(d, d.tColibri0, 0, false), `${n} y ${k}`).toBeCloseTo(LUZ_PANZA, 1);
      expect(luzDelArbol(d, p.duracion, 0.5, false)).toBeGreaterThan(antes);
      expect(luzDelArbol(d, p.duracion, 1, false)).toBeCloseTo(LUZ_CUELLO, 9);
      expect(luzDelArbol(d, p.duracion, 1, true)).toBe(1);
    }
  });
});

describe("la ronda al pie del árbol", () => {
  it("un lugar para cada quien, adentro de la pantalla, con el tronco a la vista y nadie encima de nadie", () => {
    for (const p of [{ w: 1920, h: 1080, k: 1.5, top: 82, bottom: 974 }, { w: 1366, h: 768, k: 1, top: 82, bottom: 640 }, { w: 390, h: 844, k: 0.93, top: 100, bottom: 726 }]) for (const n of [3, 8, 12, 30, 60, 200]) {
      const g = geoDe(conMarcador(p, n), n), ls = rondaDe(g, n - 2), caso = `${p.w} por ${p.h} con ${n}`;
      expect(ls, caso).toHaveLength(n - 2);
      for (const l of ls) {
        expect(l.y, caso).toBeGreaterThanOrEqual(g.suelo);
        expect(l.y, caso).toBeLessThanOrEqual(g.bottom);
        expect(Math.abs(l.x - g.cx), caso).toBeGreaterThan(g.troncoAncho * 0.5);
        expect(Math.abs(l.x - g.cx), caso).toBeLessThan(g.w / 2);
      }
      // En una misma fila, cada uno con su lugar.
      ls.forEach((a, i) => ls.slice(i + 1).forEach((b) => {
        if (a.fila === b.fila) expect(Math.abs(a.x - b.x) / g.r, caso).toBeGreaterThan(0.55);
      }));
      // Se llena de atrás para adelante.
      ls.forEach((l, i) => i && expect(l.fila, caso).toBeGreaterThanOrEqual((ls[i - 1] as { fila: number }).fila));
    }
    expect(rondaDe(geoDe({ w: 1366, h: 768, k: 1, top: 82, bottom: 640 }, 2), 0)).toEqual([]);
  });
});

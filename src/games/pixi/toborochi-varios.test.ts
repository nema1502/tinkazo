import { describe, expect, it } from "vitest";
import { writeStory } from "../drama";
import { azarDe, sembrar } from "./kit/azar";
import { crearGuion, validarGuion, type EjecutorGuion } from "./kit/guion";
import { problemasDeRespuestas } from "./kit/respuestas";
import type { Caja, Contexto, Kit } from "./kit/tipos";
import { DE_SIEMPRE, altoDeVarios } from "./cartel-de-varios";
import { LEGIBLE } from "./letra";
import { altoCartelDe, centroCartel, filasEnCartel } from "./stage-cartel";
import { marcarStand } from "../../ensayo-modo";
import { disposicionDeMarcas, reservaDeMarcas } from "./kit/marcador";
import { cajasDelContador, caraDe, carasACuidar, conMarcador, enCaras, enElPiso, geoDe, ladoDelContador, nombresALosPies, puntoDe, rondaDe, type Pant } from "./toborochi-arbol";
import { cajaDeCabeza } from "../tres/etiquetas";
import { poseColibri } from "./toborochi-colibri";
import { LUZ_CUELLO, LUZ_PANZA, T_SILENCIO, crecenEn, enElArbolEn, festejanEn, lugarFinal, luzDelArbol, nombradasAlFinal, nombresFijos, planToborochi, quedanEnOrden, sinCruzarse } from "./toborochi-plan";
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
      expect(dichas("es")).toEqual(expect.arrayContaining(["¡Salen quienes siguen arriba!", "¡Sale Persona 2!", "¡Y la última flor!"]));
      expect(dichas("en")).toEqual(expect.arrayContaining(["Everyone still up there is picked!", "Persona 2 is picked!", "And the last flower!"]));
      // En el stand nadie gana nada, y tampoco hay puestos.
      for (const idioma of ["es", "en"] as const) expect(dichas(idioma).join(" "), idioma).not.toMatch(/gana|primer|wins|first/i);
    } finally {
      marcarStand(false);
    }
  });
});

describe("cada nombre se llega a leer", () => {
  it("lo que se dice de quien gana sale a su hora y queda más de medio segundo antes de la frase que sigue", () => {
    const ej = { decir: () => undefined, hacer: () => undefined } as unknown as EjecutorGuion<Kit>;
    let leidos = 0;
    for (const [n, k] of CASOS) for (let s = 1; s <= 3; s++) {
      const p = plan(n, ganadoresDe(n, k, s), s), g = crearGuion(p.guion), caso = `${n} personas, ${k} premios, ronda ${s}`;
      for (let t = 0; t <= p.duracion; t += 1 / 60) g.avanzar(t, ej);
      const dichas = g.dichas(), piden = p.guion.filter((l) => l.t >= p.datos.tColibri0 && l.t < p.duracion && typeof l.texto === "function" && /^¡Gana /.test(l.texto()));
      if (k <= 3) expect(piden.length, caso).toBe(k - 1);
      for (const l of piden) {
        const j = dichas.findIndex((x) => x.texto === (l.texto as () => string)() && Math.abs(x.t - l.t) < 0.05);
        expect(j, `${caso}: a los ${l.t.toFixed(2)}`).toBeGreaterThanOrEqual(0);
        expect((dichas[j + 1]?.t ?? p.duracion) - l.t, `${caso}: a los ${l.t.toFixed(2)}`).toBeGreaterThan(0.6);
        leidos++;
      }
    }
    expect(leidos).toBeGreaterThan(20);
  });
});

/**
 * El colibrí en un celular parado, donde al costado de una flor está la otra persona. La caja es la del pájaro entero, y la cara, la
 * de quien está sentado en su flor.
 */
describe("el colibrí en un celular parado", () => {
  it("nunca se pone encima de alguien que no es a quien visita, tampoco con el golpe, y se lo ve entero", () => {
    let visitas = 0;
    for (const p of [{ w: 390, h: 844, k: 0.93, top: 100, bottom: 726 }, { w: 320, h: 640, k: 0.84, top: 100, bottom: 530 }]) for (const n of [2, 12, 24, 60]) for (const k of [1, 2, 3, 5]) if (k < n) for (let s = 1; s <= 12; s++) {
      const q = plan(n, ganadoresDe(n, k, s), s), d = q.datos, g = geoDe(conMarcador(p, n), n), R = g.r * crecenEn(d, g, Infinity), caso = `${p.w} con ${n} y ${k} premios, ronda ${s}`;
      const fin = d.visitas[d.visitas.length - 1] as (typeof d.visitas)[number];
      for (let t = d.tColibri0; t < q.duracion + 1; t += 0.05) {
        const tau = t - q.duracion, v = d.visitas.find((x) => t >= x.llega && t < x.sale) ?? (t >= fin.sale ? fin : null);
        if (!v) continue;
        visitas++;
        const c = poseColibri(d, g, Math.min(t, fin.sale + T_SILENCIO + Math.max(0, tau)), tau, R, (i) => lugarFinal(d, g, i), { x0: 0, x1: p.w });
        for (const i of d.arriba) if (i !== v.quien) {
          const o = lugarFinal(d, g, i), dx = Math.max(0, Math.abs(c.x - o.x) - 2.2 * c.escala), dy = Math.max(0, Math.abs(c.y - o.y) - c.escala);
          expect(Math.hypot(dx, dy) / R, `${caso}, a los ${t.toFixed(2)}: encima de otra persona`).toBeGreaterThan(0.6);
        }
        expect(Math.abs(c.x - p.w / 2) + 2 * c.escala, `${caso}: entero`).toBeLessThan(p.w / 2 + 1);
        // Con tres o más se pone a los pies de su flor: ni él ni sus alas le tapan el cuerpo a quien está sentado, que llega hasta un radio más abajo.
        if (k > 2) expect((c.y - 0.5 * c.escala - lugarFinal(d, g, v.quien).y) / R, `${caso}, a los ${t.toFixed(2)}: le tapa el cuerpo`).toBeGreaterThan(0.95);
      }
    }
    expect(visitas).toBeGreaterThan(1000);
  });
});

describe("el colibrí con el golpe, en cualquier pantalla", () => {
  const PANTALLAS = [
    { w: 390, h: 844, k: 0.93, top: 100, bottom: 726 }, { w: 900, h: 800, k: 0.96, top: 82, bottom: 690 }, { w: 1024, h: 768, k: 1, top: 82, bottom: 650 },
    { w: 1366, h: 768, k: 1.07, top: 82, bottom: 640 }, { w: 1920, h: 1080, k: 1.5, top: 82, bottom: 974 }, { w: 844, h: 390, k: 0.6, top: 50, bottom: 330 },
  ] as const;
  /** Cuánto le falta para tocar la cara de alguien que festeja parado en su flor, en radios de flor. */
  const leFalta = (c: { x: number; y: number; escala: number }, o: { x: number; y: number }, R: number): number =>
    Math.hypot(Math.max(0, Math.abs(c.x - o.x) - 1.9 * c.escala), Math.max(0, Math.abs(c.y - 0.3 * c.escala - (o.y - 1.35 * R)) - 0.8 * c.escala)) / R;

  it("mientras dura el festejo no queda delante de la cara de otra persona, y no salta de lugar aunque se mueva la cámara", () => {
    for (const p of PANTALLAS) for (const n of [12, 24]) for (const k of [1, 2, 3, 4, 5, 6, 8, 10]) for (let s = 1; s <= 10; s++) {
      const q = plan(n, ganadoresDe(n, k, s), s), d = q.datos, g = geoDe(conMarcador(p, n), n), R = g.r * crecenEn(d, g, Infinity), caso = `${p.w} por ${p.h}, ${n} personas, ${k} premios, ronda ${s}`;
      const fin = d.visitas[d.visitas.length - 1] as (typeof d.visitas)[number], en = (tau: number, aire: number) => poseColibri(d, g, fin.sale + T_SILENCIO + tau, tau, R, (i) => lugarFinal(d, g, i), { x0: -aire, x1: p.w + aire });
      for (const aire of [0, 0.15 * p.w]) for (const i of d.arriba) if (i !== fin.quien) expect(leFalta(en(1.2, aire), lugarFinal(d, g, i), R), `${caso}: delante de otra`).toBeGreaterThan(0.4);
      for (let aire = 0; aire < 0.15 * p.w; aire += 0.01 * p.w) expect(Math.abs(en(1.2, aire).x - en(1.2, aire + 0.01 * p.w).x) / R, `${caso}: salta`).toBeLessThan(0.7);
    }
  });
});

describe("los nombres del final", () => {
  it("hasta diez, el de cada quien se lee desde que quedan hasta el golpe: no se apagan cuando el colibrí levanta vuelo", () => {
    cadaRonda((p, gs, caso, _n, k) => {
      const d = p.datos;
      for (let t = d.tQuedan0; t < d.tPico; t += 0.1) {
        const van = nombradasAlFinal(d, t), tomadas = d.visitas.filter((v) => v.toma <= t).map((v) => v.quien).reverse();
        expect(new Set(van).size, caso).toBe(van.length);
        // El de recién va primero: es el que más lugar tiene.
        expect(van.slice(0, tomadas.length), `${caso}, a los ${t.toFixed(1)}`).toEqual(tomadas);
        if (k <= 10) expect([...van].sort((a, b) => a - b), `${caso}, a los ${t.toFixed(1)}`).toEqual([...gs].sort((a, b) => a - b));
        else expect(van, caso).toEqual(tomadas);
      }
    });
  });

  it("hasta seis que quedan, ninguna se queda sin su nombre, y en un celular con tres o más van pegadas a su dueña", () => {
    for (const k of [2, 3, 4, 5, 6]) expect(nombresFijos(k, false)).toBeGreaterThanOrEqual(k);
    expect([nombresFijos(2, true), nombresFijos(3, true), nombresFijos(10, true), nombresFijos(10, false)]).toEqual([6, 0, 0, 5]);
  });

  it("con un premio son las dos últimas todo el tiempo, y con un final tapado ninguna", () => {
    let tapadas = 0;
    for (let s = 1; s <= 60; s++) {
      const d = plan(12, [s % 12], s).datos;
      if (d.sinNombres) tapadas++;
      for (const t of [d.tQuedan0, d.tColibri0 + 0.2, d.tPico]) expect(nombradasAlFinal(d, t)).toEqual(d.sinNombres ? [] : d.arriba);
    }
    expect(tapadas).toBeGreaterThan(0);
  });
});

describe("los muñecos del final", () => {
  it("primero los de quienes el colibrí visita, en el orden de la lista: del primer lugar no dice nada", () => {
    cadaRonda((p, gs, caso) => {
      const orden = quedanEnOrden(p.datos), visita = new Set(p.datos.visitas.map((v) => v.quien)), van = orden.slice(0, visita.size), siguen = orden.slice(visita.size);
      expect([...orden].sort((a, b) => a - b), caso).toEqual([...p.datos.arriba].sort((a, b) => a - b));
      expect(orden.length, caso).toBeGreaterThanOrEqual(gs.length);
      expect(new Set(van), caso).toEqual(visita);
      for (const x of [van, siguen]) expect(x, caso).toEqual([...x].sort((a, b) => a - b));
    });
  });
});

describe("las que quedan crecen y se hacen lugar", () => {
  const PANTALLAS: Pant[] = [{ w: 1920, h: 1080, k: 1.5, top: 82, bottom: 974 }, { w: 1280, h: 720, k: 1, top: 82, bottom: 614 }, { w: 390, h: 844, k: 0.93, top: 100, bottom: 726 }, { w: 844, h: 390, k: 0.54, top: 60, bottom: 330 }];
  it("todas lo mismo, sin taparse la cara, enteras en la pantalla y debajo del contador", () => {
    for (const p of PANTALLAS) for (const [n, k] of [[12, 1], [200, 1], ...CASOS] as const) for (let s = 1; s <= 8; s++) {
      const d = plan(n, ganadoresDe(n, k, s), s).datos, g = geoDe(conMarcador(p, n), n), caso = `${p.w} por ${p.h}, ${n} personas, ${k} premios, ronda ${s}`;
      const R = g.r * crecenEn(d, g, Infinity), ps = d.arriba.map((i) => lugarFinal(d, g, i));
      expect(crecenEn(d, g, d.tQuedan0), caso).toBe(1);
      // En un celular parado, si casi nadie bajó, se achican lo justo para que arriba de cada quien entre su nombre.
      expect(R, caso).toBeGreaterThanOrEqual(p.h > p.w && k > 2 ? Math.min(g.r, (k > 6 ? 0.06 : 0.085) * p.w) : g.r);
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

describe("con varios premios en una pantalla ancha", () => {
  it("hasta cinco quedan en una fila a lo ancho de la copa, con lugar para el nombre de cada una, y nunca se salen de ella", () => {
    for (const p of [{ w: 1366, h: 768, k: 1.07, top: 82, bottom: 640 }, { w: 1920, h: 1080, k: 1.5, top: 82, bottom: 974 }]) for (const n of [12, 24, 60]) for (const k of [3, 4, 5, 6]) for (let s = 1; s <= 6; s++) {
      const d = plan(n, ganadoresDe(n, k, s), s).datos, g = geoDe(conMarcador(p, n), n), ps = d.arriba.map((i) => lugarFinal(d, g, i)), caso = `${p.w} con ${n} y ${k} premios, ronda ${s}`;
      expect(new Set(ps.map((q) => q.y.toFixed(3))).size, caso).toBe(k <= 5 ? 1 : 2);
      ps.forEach((a, i) => {
        expect(Math.abs(a.x - g.cx), caso).toBeLessThan(g.copa.ancho / 2);
        ps.slice(i + 1).forEach((b) => a.y === b.y && expect(Math.abs(a.x - b.x), caso).toBeGreaterThan(115 * p.k));
      });
    }
  });
});

describe("el golpe con varios premios en un celular", () => {
  const CELULARES = [{ w: 390, h: 844, k: 0.93, top: 100, bottom: 726 }, { w: 414, h: 896, k: 0.986, top: 100, bottom: 778 }, { w: 320, h: 640, k: 0.711, top: 100, bottom: 522 }] as const;
  /** Hasta dónde baja el cartel con `m` nombres, con las mismas cuentas del estadio. */
  const cartelDe = (p: (typeof CELULARES)[number], m: number): number => {
    const filas = filasEnCartel(m, false, true), titulo = 1.2 * LEGIBLE.prin * p.k, alto = filas > DE_SIEMPRE ? altoDeVarios(filas, true, p.k, titulo) : altoCartelDe(filas, p.k, titulo);
    return centroCartel(alto, p.k, p.h, true) + alto / 2 + 10 * p.k;
  };
  const enElGolpe = (p: (typeof CELULARES)[number], n: number, k: number, s: number): { figura: number; pies: number } => {
    const d = plan(n, ganadoresDe(n, k, s), s), g = geoDe(conMarcador(p, n), n), kit = { pantalla: () => ({ ...p, retrato: true }), S: { placaBajo: (m: number) => cartelDe(p, m) } } as unknown as Kit;
    const { caja, zona } = d.momentos.protegido!(kit) as { caja: Caja; zona: { x0: number; x1: number; y0: number; y1: number } }, z = (zona.x1 - zona.x0) / caja.w;
    const R = g.r * crecenEn(d.datos, g, Infinity) * festejanEn(d.datos, g, 1);
    return { figura: (2 * R * z) / p.w, pies: zona.y0 + (Math.max(...rondaDe(g, n - k).map((l) => l.y)) - caja.y) * z };
  };
  it("hasta cinco, cada figura dorada ocupa más del 12 % del ancho, con ocho más del 8,5 %, y abajo no queda una franja vacía", () => {
    for (const p of CELULARES) for (const n of [12, 24, 40]) for (const k of [2, 3, 4, 5, 8]) for (let s = 1; s <= 3; s++) {
      const { figura, pies } = enElGolpe(p, n, k, s), caso = `${p.w} por ${p.h}, ${n} personas, ${k} premios, ronda ${s}`;
      expect(figura, caso).toBeGreaterThan(k <= 5 ? 0.12 : 0.085);
      expect(pies / p.h, caso).toBeGreaterThan(0.9);
      expect(pies, caso).toBeLessThan(p.h);
    }
  });

  it("al crecer con el golpe nadie le tapa la cara a otra, ni se sale por los costados, y antes del golpe nadie crece", () => {
    for (const p of CELULARES) for (const n of [12, 40]) for (let k = 2; k <= 10; k++) for (let s = 1; s <= 3; s++) {
      const d = plan(n, ganadoresDe(n, k, s), s).datos, g = geoDe(conMarcador(p, n), n), caso = `${p.w}, ${n} personas, ${k} premios, ronda ${s}`;
      expect([festejanEn(d, g, -1), festejanEn(d, g, 0)], caso).toEqual([1, 1]);
      const R = g.r * crecenEn(d, g, Infinity) * festejanEn(d, g, 1), ps = d.arriba.map((i) => lugarFinal(d, g, i));
      if (k < 3) expect(festejanEn(d, g, 1), caso).toBe(1);
      else ps.forEach((a, i) => {
        expect(a.x - R, caso).toBeGreaterThan(-1);
        expect(a.x + R, caso).toBeLessThan(g.w + 1);
        // La cara va de 0,95 a 1,75 radios arriba de su flor. La flor de otra, tendida como tarima, 0,4 para cada lado de su lugar.
        ps.forEach((b, j) => {
          if (j === i || Math.abs(a.x - b.x) > 1.4 * R) return;
          expect(b.y - 0.4 * R > a.y - 0.95 * R || b.y + 0.4 * R < a.y - 1.75 * R, `${caso}: ${i} y ${j}`).toBe(true);
        });
      });
    }
  });

  it("en una pantalla ancha y con uno o dos premios, todo queda del mismo tamaño que antes del golpe", () => {
    for (const k of [1, 3, 5, 8]) {
      const p = { w: 1366, h: 768, k: 1.07, top: 82, bottom: 640 }, d = plan(12, ganadoresDe(12, k, 1), 1).datos;
      expect(festejanEn(d, geoDe(conMarcador(p, 12), 12), 1)).toBe(1);
    }
  });
});

describe("la cámara del final", () => {
  it("muestra el árbol entero, y las dos últimas se siguen viendo grandes en cualquier pantalla y con cualquier cantidad de gente", () => {
    // El nombre no depende de esto: es una ficha de tamaño fijo. Lo que se cuida es la flor con su persona.
    for (const [p, piso] of [[{ w: 390, h: 844, k: 0.93, top: 100, bottom: 726 }, 80], [{ w: 844, h: 390, k: 0.54, top: 60, bottom: 330 }, 52], [{ w: 1366, h: 768, k: 1.07, top: 82, bottom: 640 }, 110], [{ w: 1920, h: 1080, k: 1.5, top: 82, bottom: 974 }, 175]] as const) {
      const k = { pantalla: () => ({ ...p, retrato: p.h > p.w }) } as unknown as Kit;
      for (const n of [2, 12, 30, 60, 200]) for (let s = 1; s <= 6; s++) {
        const q = plan(n, [(s * 7) % n], s), d = q.datos, g = geoDe(conMarcador(p, n), n), toma = q.momentos.tension.toma(k, d.tColibri0 + 1) as { caja: Caja; zoomMax?: number };
        const acerca = Math.min(toma.zoomMax ?? Infinity, p.w / toma.caja.w, (p.bottom - p.top) / toma.caja.h);
        expect(2 * g.r * crecenEn(d, g, Infinity) * acerca, `${p.w} por ${p.h} con ${n}, ronda ${s}`).toBeGreaterThan(piso);
      }
    }
  });
});

describe("las que quedan se acomodan sin cruzarse", () => {
  type P = { x: number; y: number };
  const lado = (a: P, b: P, c: P): number => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
  const cruzan = (a: P, b: P, c: P, d: P): boolean => lado(a, b, c) * lado(a, b, d) < 0 && lado(c, d, a) * lado(c, d, b) < 0;
  it("con más de diez premios, ningún camino de la flor a su lugar del final corta a otro", () => {
    let parejas = 0;
    for (const p of [{ w: 1366, h: 768, k: 1.07, top: 82, bottom: 662 }, { w: 1920, h: 1080, k: 1.5, top: 82, bottom: 974 }, { w: 390, h: 844, k: 0.93, top: 100, bottom: 726 }]) for (const [n, k] of [[30, 11], [30, 12], [60, 20], [60, 30], [200, 14]] as const) for (let s = 1; s <= 8; s++) {
      const d = plan(n, ganadoresDe(n, k, s), s).datos, g = geoDe(conMarcador(p, n), n), van = d.arriba.map((i) => [puntoDe(g, d.lugar[i]!), lugarFinal(d, g, i)] as const);
      van.forEach(([a, b], m) => van.slice(m + 1).forEach(([c, e]) => {
        parejas++;
        expect(cruzan(a, b, c, e), `${p.w} con ${n} y ${k} premios, ronda ${s}`).toBe(false);
      }));
    }
    expect(parejas).toBeGreaterThan(5000);
  });

  it("si dos se cruzarían, cambian de lugar entre sí, y los lugares son los mismos", () => {
    const hasta = [{ x: 10, y: 0 }, { x: 0, y: 0 }, { x: 5, y: 9 }], antes = [...hasta];
    sinCruzarse([{ x: 0, y: 5 }, { x: 10, y: 5 }, { x: 5, y: 8 }], hasta);
    expect(hasta).toEqual([antes[1], antes[0], antes[2]]);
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

describe("se ven todas las personas, con la cara a la vista", () => {
  const TODAS: readonly (readonly [string, Pant])[] = [
    ["compu", { w: 1366, h: 768, k: 1.07, top: 82, bottom: 640 }], ["tele", { w: 1920, h: 1080, k: 1.5, top: 82, bottom: 974 }],
    ["celular", { w: 390, h: 844, k: 0.93, top: 100, bottom: 726 }], ["acostado", { w: 844, h: 390, k: 0.54, top: 60, bottom: 330 }],
  ];
  const CUANTAS = [2, 5, 12, 18, 24, 40, 60];

  it("al pie del árbol: ninguna cara queda detrás de la flor ni del cuerpo de quien está adelante", () => {
    for (const [cual, p] of TODAS) for (const n of CUANTAS) {
      const g = geoDe(conMarcador(p, n), n), escala = enElPiso(g, n - 1), ojo = (g.top + g.bottom) / 2, ls = rondaDe(g, n - 1);
      expect(ls, `${cual} con ${n}`).toHaveLength(n - 1);
      // De los pies a la coronilla, y dónde va el medio de la cara. La flor hace de sombrero y llega medio alto para cada lado.
      const gente = ls.map((l) => {
        const alto = 2 * g.r * escala * Math.max(1, (l.y - ojo) / (g.suelo - ojo));
        return { x: l.x, pies: l.y, alto, cara: l.y - 0.66 * alto };
      });
      const tapadas = gente.filter((a) => gente.some((b) => b.pies > a.pies + 1 && (Math.hypot(a.x - b.x, a.cara - (b.pies - 0.72 * b.alto)) < 0.5 * b.alto || (Math.abs(a.x - b.x) < 0.3 * b.alto && a.cara > b.pies - b.alto))));
      expect(tapadas.length, `${cual} con ${n}: tapadas`).toBe(0);
      expect(escala, `${cual} con ${n}`).toBeGreaterThanOrEqual(0.42 - 1e-9);
    }
  });

  it("en la copa: el contador y sus marcas no le tapan la cara a nadie", () => {
    let conMarcas = 0;
    for (const [cual, p] of TODAS) for (const n of CUANTAS) {
      const g = geoDe(conMarcador(p, n), n), lado = ladoDelContador(p, n), m = reservaDeMarcas(n, p.k, p.w, lado?.ancho, lado?.filas);
      if (m.alto > 0) conMarcas++;
      const cajas = [{ x1: 22 * p.k + 250 * p.k, y1: p.top + 70 * p.k }, { x1: 22 * p.k + m.ancho, y1: p.top + 62 * p.k + m.alto }];
      for (const s of g.sitios) for (const c of cajas) expect(s.x - 0.3 * g.r < c.x1 && s.y - 0.7 * g.r < c.y1, `${cual} con ${n}, en ${s.x.toFixed(0)} y ${s.y.toFixed(0)}`).toBe(false);
    }
    expect(conMarcas).toBeGreaterThan(TODAS.length * 5);
  });
});

describe("el contador en una pantalla casi cuadrada", () => {
  it("con cualquier cantidad de gente están las marcas, una por persona, y no le tapan la cara a nadie", () => {
    // La franja libre es la del show: 106 píxeles abajo, y no una parte del alto (`bottom` en `stage.ts`).
    for (const [w, h] of [[1024, 768], [800, 600], [1180, 820], [1280, 1024], [1280, 800], [1366, 1024], [900, 800], [1000, 900], [768, 720], [820, 740], [700, 620]] as const) for (let n = 2; n <= 40; n++) {
      const k = h / 720, p: Pant = { w, h, k, top: 82, bottom: h - 106 }, g = geoDe(conMarcador(p, n), n), lado = ladoDelContador(p, n), caso = `${w} por ${h}, con ${n}`;
      const m = disposicionDeMarcas(n, k, w, lado?.ancho, lado?.filas);
      expect(m && m.cols * m.filas, caso).toBeGreaterThanOrEqual(n);
      const r = reservaDeMarcas(n, k, w, lado?.ancho, lado?.filas), derecha = 22 * k + r.ancho, abajo = p.top + 62 * k + r.alto;
      expect(abajo, caso).toBeLessThan(g.bottom);
      for (const s of g.sitios) expect(s.x - 0.3 * g.r < derecha && s.y - 0.7 * g.r < abajo, `${caso}, en ${s.x.toFixed(0)} y ${s.y.toFixed(0)}`).toBe(false);
    }
  });

  it("el rótulo de cuántos quedan tampoco le tapa la cara a nadie, con cualquier cantidad de gente", () => {
    for (const [w, h] of [[1366, 768], [1024, 768], [1280, 1024], [1366, 1024], [900, 800], [768, 720], [700, 620]] as const) for (const n of [2, 3, 8, 10, 12, 18, 24, 32, 40, 41, 50, 60, 100, 200]) {
      const k = h / 720, g = geoDe(conMarcador({ w, h, k, top: 82, bottom: h - 106 }, n), n);
      // La caja que se ve: 250 de ancho con su margen y 62 de alto, en unidades de la pantalla.
      for (const s of g.sitios) expect(s.x - 0.3 * g.r < 250 * k && s.y - 0.7 * g.r < 82 + 62 * k, `${w} por ${h}, con ${n}, en ${s.x.toFixed(0)} y ${s.y.toFixed(0)}`).toBe(false);
    }
  });

  it("para dejarles lugar la gente se achica poco, y donde ya entraban no cambia nada", () => {
    for (const [w, h] of [[1366, 768], [1920, 1080], [1280, 1024], [900, 800], [700, 620]] as const) for (const n of [2, 12, 18, 24, 40]) {
      const p: Pant = { w, h, k: h / 720, top: 82, bottom: h - 106 }, con = conMarcador(p, n), r = geoDe(con, n).r / geoDe({ ...p, marcador: -Math.min(28 * p.k, 82 * 0.4) }, n).r;
      if (w > 1.4 * h) expect(r).toBe(1);
      expect(r, `${w} por ${h}, con ${n}`).toBeGreaterThan(0.8);
    }
  });

  it("los nombres esquivan el rótulo y la columna de marcas por separado: al lado de cada uno queda lugar", () => {
    for (const [w, h] of [[900, 800], [1280, 1024], [1366, 768], [390, 844]] as const) for (const n of w > h ? [12, 24, 40] : [12, 24]) {
      const p: Pant = { w, h, k: Math.min(h / 720, w / 420), top: 82, bottom: h - 106 }, cajas = cajasDelContador(p, n, 210 * p.k), caso = `${w} por ${h}, con ${n}`;
      expect(cajas, caso).toHaveLength(2);
      const [rotulo, marcas] = cajas as [Caja, Caja];
      expect(marcas.y, caso).toBeCloseTo(rotulo.y + rotulo.h, 6);
      for (const c of cajas) {
        const caras = enCaras(c).map(cajaDeCabeza);
        expect(Math.min(...caras.map((q) => q.y0)), caso).toBeCloseTo(c.y, 6);
        expect(Math.max(...caras.map((q) => q.y1)), caso).toBeGreaterThanOrEqual(c.y + c.h - 1e-6);
        // Se pasan de la caja menos de lo que mide un nombre de alto.
        expect(Math.max(...caras.map((q) => q.x1)) - (c.x + c.w), caso).toBeLessThan(0.6 * Math.min(c.w, c.h));
        expect(Math.max(...caras.map((q) => q.y1)) - (c.y + c.h), caso).toBeLessThan(0.6 * Math.min(c.w, c.h));
        for (let u = 0.02; u < 1; u += 0.06) for (let v = 0.02; v < 1; v += 0.06) {
          const x = c.x + u * c.w, y = c.y + v * c.h;
          expect(caras.some((q) => x >= q.x0 - 1e-6 && x <= q.x1 + 1e-6 && y >= q.y0 - 1e-6 && y <= q.y1 + 1e-6), `${caso}, en ${x.toFixed(0)} y ${y.toFixed(0)}`).toBe(true);
        }
      }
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
        if (a.fila === b.fila) expect(Math.abs(a.x - b.x) / g.r, caso).toBeGreaterThan(0.55 * (enElPiso(g, n - 2) / 0.82));
      }));
      // Se llena de atrás para adelante.
      ls.forEach((l, i) => i && expect(l.fila, caso).toBeGreaterThanOrEqual((ls[i - 1] as { fila: number }).fila));
    }
    expect(rondaDe(geoDe({ w: 1366, h: 768, k: 1, top: 82, bottom: 640 }, 2), 0)).toEqual([]);
  });

  it("el nombre va arriba o a los pies: en una fila, uno sí y uno no, y en varias, a los pies de la de adelante", () => {
    const g = geoDe({ w: 1366, h: 768, k: 1.07, top: 82, bottom: 640 }, 12), una = rondaDe(g, 6), varias = rondaDe(g, 40);
    expect(new Set(una.map((l) => l.fila)).size).toBe(1);
    // Quien no baja no tiene lugar, y no cambia el de las demás.
    const pies = nombresALosPies([null, ...una]), enOrden = una.map((l, i) => ({ x: l.x, pies: pies[i + 1] })).sort((a, b) => a.x - b.x);
    expect(pies[0]).toBe(false);
    expect(enOrden.map((q) => q.pies)).toEqual(enOrden.map((_, i) => i % 2 === 1));
    const ultima = Math.max(...varias.map((l) => l.fila));
    expect(ultima).toBeGreaterThan(0);
    expect(nombresALosPies(varias)).toEqual(varias.map((l) => l.fila === ultima));
  });

  it("el nombre no se aleja de una del final, y no le tapa la cara a quien baja", () => {
    expect(carasACuidar(5, [1, 3], true)).toEqual([0, 2, 4]);
    expect(carasACuidar(5, [1, 3], false)).toEqual([0, 1, 2, 3, 4]);
    expect(carasACuidar(65, [1, 3], false)).toEqual([1, 3]);
    expect(carasACuidar(65, [1, 3], true)).toEqual([]);
    // Con los brazos y la flor arriba la cara queda más abajo en la figura, y la figura es más alta.
    const q = { x: 10, y: 100, alto: 50 }, [quieta, baja, gano] = (["quieta", "baja", "gano"] as const).map((h) => caraDe(q, h));
    expect(baja?.y).toBe(100 + 0.44 * 50);
    expect(baja?.y).toBeGreaterThan(gano?.y ?? Infinity);
    expect(gano?.y).toBeGreaterThan(quieta?.y ?? Infinity);
    expect([quieta?.alto, baja?.alto, gano?.alto].map((a) => Math.round(a as number))).toEqual([55, 30, 30]);
  });
});

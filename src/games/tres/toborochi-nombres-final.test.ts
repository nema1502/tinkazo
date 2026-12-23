import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { writeStory } from "../drama";
import { planNombres } from "../nombres";
import { azarDe, sembrar } from "../pixi/kit/azar";
import { resolverToma } from "../pixi/kit/director";
import type { Contexto, Kit } from "../pixi/kit/tipos";
import { caraDe, carasACuidar, conMarcador, geoDe } from "../pixi/toborochi-arbol";
import { poseColibri } from "../pixi/toborochi-colibri";
import { conInicialAlFinal, esquivanAlColibri, fichasDelFinal, finalDe, halladasEn, lugarFinal, nombradasAlFinal, planToborochi } from "../pixi/toborochi-plan";
import { TEXTOS } from "../pixi/toborochi-textos";
import { aplicarPose, crearMapa, poseCamara } from "./camara";
import { repartirEtiquetas, type CaraSuelta, type LugarDeAntes, type PedidoEtiqueta } from "./etiquetas";
import { camaraParaMotor, perfilEn } from "./toborochi-3d-mapa";

/** Con varios premios en un celular, cada nombre del final está más cerca de su dueña que de cualquier otra persona. */

const RONDA = "6e049991d7e23bdc566d3adfff08cd81798c644bc54dd5daa18eb0a8938b2829";
const CORTOS = ["Ana Vargas", "Nora Rojas", "Beto Aguilar", "Ana Mamani", "Nora Torrez", "Beto Gutierrez", "Ana Condori", "Nora Arce"];
/** Cuarenta distintos, de unas veinte letras. */
const LARGOS = Array.from({ length: 40 }, (_, i) => `${["Maximiliano", "Guadalupe", "Evangelina", "Alejandro", "Esperanza", "Bernardita", "Cristobal", "Magdalena", "Ana", "Francisca"][i % 10]} ${["Villarroel", "Choquehuanca", "Montenegro", "Quintanilla", "Santivanez", "Altamirano", "Echeverria", "Valenzuela"][(i * 3 + Math.floor(i / 10)) % 8]}`);
const planDe = (lista: readonly string[], n: number, k: number, s: number): ReturnType<typeof planToborochi> => {
  const ganadores: number[] = [], azar = sembrar(s * 131 + n), rng = sembrar(s), ronda = ((s * 2654435761) >>> 0).toString(16).padStart(8, "0") + RONDA.slice(8);
  while (ganadores.length < k) {
    const i = Math.floor(azar() * n);
    if (!ganadores.includes(i)) ganadores.push(i);
  }
  const ctx: Contexto = {
    nombres: Array.from({ length: n }, (_, i) => lista[i % lista.length] as string), ganadores, ronda, rng, idioma: "es",
    txt: (clave, ...args) => {
      const v = (TEXTOS.es as Record<string, string | ((...a: unknown[]) => string)>)[clave];
      return typeof v === "function" ? v(...args) : (v ?? clave);
    },
    azar: (etiqueta) => azarDe(ronda, etiqueta),
    historia: (actores, ganador) => writeStory(rng, actores, ganador),
  };
  return planToborochi(ctx);
};

const pantallaDe = (w: number, h: number): Kit["pantalla"] extends () => infer P ? Omit<P, "retrato"> : never => ({ w, h, k: Math.min(w / 420, h / 900), top: 100, bottom: h - 118 });

/** Lo que se ve en cada momento del final: cada figura en la pantalla, con la cámara de verdad, y dónde quedó cada ficha. */
function mirar(lista: readonly string[], w: number, h: number, n: number, k: number, s: number, ver: (que: { t: number; dueña: number; visible: boolean; a: (i: number) => number; todas: readonly number[]; recien: boolean; altura: number }) => void): void {
  const p = pantallaDe(w, h), { k: u, top, bottom } = p, plan = planDe(lista, n, k, s), d = plan.datos, g = geoDe(conMarcador(p, n), n), R = finalDe(d, g).r;
  // Como las arma la escena: sin la cara al lado, y con la inicial del apellido si no entran a lo ancho.
  const e = 1.6 * u, formas = planNombres(Array.from({ length: n }, (_, i) => lista[i % lista.length] as string)).formas, mide = (texto: string): number => texto.length * 0.58 * 12 * e + 17 * e;
  const conInicial = conInicialAlFinal(d, g, (i) => mide(formas[i]?.[2] ?? ""), w - 18 * u);
  const kit = { pantalla: () => ({ ...p, retrato: true }), S: { placaBajo: () => 0 } } as unknown as Kit, antes = new Map<number, LugarDeAntes>();
  for (let t = d.tQuedan0 + 0.55; t < plan.duracion; t += 0.15) {
    const v = resolverToma(plan.momentos.tension.toma(kit, t) as Parameters<typeof resolverToma>[0], { w, h, zona: { x0: 0, x1: w, y0: top, y1: bottom } }), cam = { x: v.x, y: v.y, zoom: v.z, rot: 0, sacudonX: 0, sacudonY: 0 }, perfil = perfilEn({ t, tau: -1, tQuedan0: d.tQuedan0, geo: g, cam });
    const c = new PerspectiveCamera(), S = crearMapa(perfil, u).s;
    aplicarPose(c, poseCamara(camaraParaMotor(cam), h, u, perfil), w / h);
    const ve = (x: number, y: number): { x: number; y: number } => {
      const o = new Vector3(x * S, y * S, 0).project(c);
      return { x: ((o.x + 1) / 2) * w, y: ((1 - o.y) / 2) * h };
    };
    const figuras = new Map(d.arriba.map((i) => {
      const o = lugarFinal(d, g, i), q = Math.max(0, Math.min(1, (t - (d.tPremio[i] as number)) / 0.32)), parada = q * q * (3 - 2 * q);
      const cabeza = ve(o.x, g.suelo - o.y + (1.05 + 0.8 * parada) * R), pies = ve(o.x, g.suelo - o.y - (1.05 - 0.05 * parada) * R);
      return [i, { x: cabeza.x, y: cabeza.y, alto: pies.y - cabeza.y }] as const;
    }));
    const quienes = nombradasAlFinal(d, t), otras: CaraSuelta[] = [], halladas = halladasEn(d, t).length;
    if (esquivanAlColibri(d.arriba.length, true)) {
      const ave = poseColibri(d, g, t, -1, R, (i) => lugarFinal(d, g, i), { x0: 0, x1: w }), e = ave.escala * v.z;
      for (const lado of [-1, 1]) otras.push({ id: 1e5 + lado, x: (ave.x - v.x) * v.z + w / 2 + lado * 1.1 * e + ave.mira * 0.4 * e, y: (ave.y - v.y) * v.z + h / 2 - 0.8 * e, alto: 5 * e });
    }
    for (const i of carasACuidar(n, quienes, true)) {
      const f = figuras.get(i);
      if (f) otras.push({ id: 2e5 + i, de: i, ...caraDe(f, (d.tPremio[i] as number) <= t ? "gano" : "quieta") });
    }
    const como = fichasDelFinal(quienes.length, d.arriba.length, true, halladas);
    const pedidos = quienes.map((i, m): PedidoEtiqueta => {
      const f = figuras.get(i)!;
      return { id: i, x: f.x, y: Math.max(top, f.y) + 0.05 * f.alto, alto: f.alto, w: mide(formas[i]?.[conInicial ? 1 : 2] ?? ""), h: 25 * e, ...como[m]! };
    });
    repartirEtiquetas(pedidos, { x0: 8 * u, y0: top + 2 * u, x1: w - 8 * u, y1: bottom }, 2 * u, otras, antes, t).forEach((l, m) => {
      const a = (i: number): number => {
        const f = figuras.get(i)!;
        return Math.hypot(l.x - f.x, Math.max(0, f.y - l.y, l.y - f.y - f.alto));
      };
      ver({ t, dueña: pedidos[m]!.id, visible: l.visible, a, todas: d.arriba, recien: m === 0 && halladas > 0, altura: (l.y - figuras.get(l.id)!.y) / figuras.get(l.id)!.alto });
    });
  }
}

describe("los nombres del final en un celular, con varios premios", () => {
  const CELULARES = [[390, 844], [320, 640], [414, 896]] as const;

  // Cuántos nombres se leen, en promedio de todo el final: con más de ocho no entran todos a la vez, y el de recién siempre.
  it.each([[3, 0.95], [4, 0.95], [5, 0.95], [6, 0.9], [7, 0.85], [8, 0.8], [9, 0.7], [10, 0.4]] as const)("con %i premios, cada uno se lee en su dueña y en nadie más, sin quedar suelto en el cielo", (k, cuantos) => {
    for (const [w, h] of CELULARES) for (const n of [12, 40]) {
      let vistos = 0, total = 0;
      for (let s = 1; s <= 4; s++) mirar(CORTOS, w, h, n, k, s, ({ t, dueña, visible, a, todas, recien }) => {
        const suya = a(dueña), caso = `${w} por ${h}, ${n} personas, ${k} premios, ronda ${s}, a los ${t.toFixed(2)}`;
        total++;
        if (recien) expect(visible, `${caso}: la de recién`).toBe(true);
        if (!visible) return;
        vistos++;
        expect(suya, `${caso}: suelto`).toBeLessThan(0.06 * h);
        for (const i of todas) if (i !== dueña) expect(a(i), `${caso}: en otra persona`).toBeGreaterThanOrEqual(suya - (k > 8 ? 3 : 0.01));
      });
      expect(vistos / total, `${w} por ${h}, ${n} personas, ${k} premios: cuántos se leen`).toBeGreaterThan(cuantos);
    }
  });

  it.each([3, 4, 5, 6, 7, 8, 9, 10])("con nombres largos y %i premios, el de quien el colibrí acaba de encontrar se lee siempre, y a la larga los demás", (k) => {
    for (const [w, h] of CELULARES) for (const n of [12, 40]) {
      let vistos = 0, total = 0;
      for (let s = 1; s <= 4; s++) mirar(LARGOS, w, h, n, k, s, ({ t, visible, recien }) => {
        total++;
        if (visible) vistos++;
        if (recien) expect(visible, `${w} por ${h}, ${n} personas, ${k} premios, ronda ${s}, a los ${t.toFixed(2)}`).toBe(true);
      });
      expect(vistos / total, `${w} por ${h}, ${n} personas, ${k} premios: cuántos se leen`).toBeGreaterThan(k < 6 ? 0.85 : k < 9 ? 0.75 : 0.35);
    }
  });

  it("la figura de cada una nunca es más chica que el 12 % del ancho de la pantalla", () => {
    for (const [w, h] of CELULARES) for (const n of [12, 40]) for (let k = 3; k <= 10; k++) {
      const p = pantallaDe(w, h);
      expect((2 * finalDe(planDe(CORTOS, n, k, 1).datos, geoDe(conMarcador(p, n), n)).r) / w, `${w} por ${h}, ${n} personas, ${k} premios`).toBeGreaterThanOrEqual(0.12);
    }
  });

  it("los nombres van todos de la misma forma, y las que todavía esperan salen en el orden de la lista", () => {
    for (const lista of [CORTOS, LARGOS]) for (let k = 3; k <= 10; k++) {
      const d = planDe(lista, 40, k, 2).datos, antes = nombradasAlFinal(d, d.tQuedan0 + 0.1);
      expect(halladasEn(d, d.tQuedan0 + 0.1)).toEqual([]);
      expect(antes).toEqual([...d.arriba].sort((a, b) => a - b));
    }
  });
});

describe("los nombres del final en un celular, entre dos", () => {
  it("van sin la cara al lado, los dos se leen siempre, arriba de su dueña y sin taparle las piernas a nadie", () => {
    expect(fichasDelFinal(2, 2, true).every((f) => f.pegada === "sube")).toBe(true);
    // En una compu, y con más premios, van como iban.
    expect(fichasDelFinal(2, 2, false).every((f) => f.pegada === undefined)).toBe(true);
    let arriba = 0, total = 0;
    for (const lista of [CORTOS, LARGOS]) for (const [w, h] of [[390, 844], [320, 640], [414, 896]] as const) for (const n of [12, 24, 40]) for (let s = 1; s <= 4; s++) mirar(lista, w, h, n, 1, s, ({ t, dueña, visible, a, todas, altura }) => {
      const caso = `${w} por ${h}, ${n} personas, ronda ${s}, a los ${t.toFixed(2)}`;
      expect(visible, caso).toBe(true);
      if (lista === LARGOS) return;
      for (const i of todas) if (i !== dueña) expect(a(i), `${caso}: en otra persona`).toBeGreaterThanOrEqual(a(dueña) - 0.01);
      total++;
      if (altura <= 0.1) arriba++;
    });
    expect(arriba / total).toBeGreaterThan(0.95);
  });
});

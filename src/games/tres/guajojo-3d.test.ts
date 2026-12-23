import { readFileSync } from "node:fs";
import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { writeStory } from "../drama";
import { lugarEnElAgua } from "../largadas/guajojo";
import { corridaDe, llenarEntrada } from "../pixi/guajojo-entrada";
import { T_AMANECER, faseDe, planGuajojo, xDe, type Ciclo, type Datos } from "../pixi/guajojo-plan";
import { TEXTOS } from "../pixi/guajojo-textos";
import { azarDe, sembrar } from "../pixi/kit/azar";
import type { Contexto } from "../pixi/kit/tipos";
import { ALTO_AVE, HUNDIDO, NADIE, Noche, TRONCO, camaraDe, dondeMira, entradaVacia, esOtraForma, mitadALaVista, ordenDeLlegada, orillaDe, plazaDe, seguirDespues, suave, tamanoDelAve, vueloDe, type Donde, type EntradaGuajojo } from "./guajojo-3d-mapa";

/**
 * La noche en vela en 3D no decide nada: dibuja lo que el plan ya puso. Estas pruebas cuidan que cada quien tenga su hoja, que nadie
 * pase por adentro de nadie ni salte lejos del ave, que quien se duerme no se mueva más, que la cámara tenga a todos a la vista, y
 * que nada de lo que recibe el 3D adelante quién gana.
 */
const RONDA = "6e049991d7e23bdc566d3adfff08cd81798c644bc54dd5daa18eb0a8938b2829";
function contexto(n: number, ganadores: number[], semilla: number): Contexto {
  const rng = sembrar(semilla), ronda = RONDA.replace(/^.{8}/, semilla.toString(16).padStart(8, "0"));
  return {
    nombres: Array.from({ length: n }, (_, i) => `Persona ${i + 1}`), ganadores, ronda, rng, idioma: "es",
    txt: (clave, ...args) => { const v = (TEXTOS.es as Record<string, string | ((...a: unknown[]) => string)>)[clave]; return typeof v === "function" ? v(...args) : (v ?? clave); },
    azar: (etiqueta) => azarDe(ronda, etiqueta), historia: (actores, ganador) => writeStory(rng, actores, ganador),
  };
}
const FORMAS: readonly (readonly [string, number])[] = [["compu", 1366 / 768], ["televisor", 16 / 9], ["celular acostado", 844 / 390], ["celular", 390 / 844], ["carta", 1.45]];
const quieto = (): Donde => ({ x: 0, z: 0, sube: 0, aire: -1, cayo: -1 });
/** Una noche entera: el plan, las hojas y cada salto. */
function noche(n: number, aspecto: number, semilla: number, ganadores = [n >> 1]) {
  const plan = planGuajojo(contexto(n, ganadores, semilla)), d = plan.datos, plaza = plazaDe(ordenDeLlegada(Array.from({ length: n }, (_, i) => xDe(d, i, 0)), corridaDe(d)), aspecto, d.ciclos.length), N = new Noche(plaza, d.ciclos.length);
  N.contar(d.ciclos.length - 1, (c) => d.cicloDe.map((x) => x >= 0 && x < c));
  return { plan, d, plaza, N };
}

describe("las hojas del curichi", () => {
  for (const [cual, aspecto] of FORMAS) it(`${cual}: cada quien tiene la suya, a la vista y en el agua, con cualquier cantidad de gente`, () => {
    for (const n of [2, 3, 5, 8, 12, 18, 30, 60, 200]) {
      const xs = Array.from({ length: n }, (_, i) => lugarEnElAgua(i, n)), p = plazaDe(xs, aspecto, 4);
      expect(new Set(p.largada).size, `con ${n}`).toBe(n);
      for (const j of p.largada) {
        const h = p.hojas[j]!;
        expect(Math.abs(h.x) + 0.3 * p.F, `con ${n}`).toBeLessThan(mitadALaVista(aspecto, h.z));
        expect(Math.abs(h.x) + p.hoja, `con ${n}`).toBeLessThan(orillaDe(aspecto, h.z));
      }
      // Dos hojas no se tocan.
      p.hojas.forEach((a, i) => p.hojas.slice(i + 1).forEach((b) => { if (Math.hypot(a.x - b.x, a.z - b.z) < 2 * p.hoja) throw new Error(`con ${n}: dos hojas se tocan`); }));
    }
    // De izquierda a derecha, como los puso el plan.
    const p = plazaDe([0.5, -0.5, 0], aspecto, 3), x = p.largada.map((j) => p.hojas[j]!.x);
    expect((x[1] as number) <= (x[2] as number) && (x[2] as number) <= (x[0] as number)).toBe(true);
  });

  for (const n of [5, 12, 18, 30, 60]) it(`con ${n}: saltan hacia el ave, nadie atraviesa a nadie ni al tronco, y quien se durmió no se mueve más`, () => {
    for (const [, aspecto] of FORMAS.slice(1, 4)) for (const s of [1, 2, 3]) {
      const { d, plaza, N } = noche(n, aspecto, s), p = d.sienta.map(quieto), antes = d.sienta.map(quieto);
      let peor = 9, saltos = 0, sigue = 0;
      for (const c of d.ciclos) {
        for (let k = 0; k <= 1.0001; k += 0.04) {
          d.sienta.forEach((_, i) => N.donde(i, c.c, k, p[i]!));
          for (let i = 0; i < n; i++) {
            if ((d.cicloDe[i] as number) >= 0 && (d.cicloDe[i] as number) < c.c) expect(Math.hypot(p[i]!.x - antes[i]!.x, p[i]!.z - antes[i]!.z)).toBeLessThan(1e-9);
            expect(Math.hypot(p[i]!.x - TRONCO.x, p[i]!.z - TRONCO.z)).toBeGreaterThan(TRONCO.r);
            for (let j = i + 1; j < n; j++) peor = Math.min(peor, Math.hypot(p[i]!.x - p[j]!.x, p[i]!.z - p[j]!.z, (p[i]!.sube - p[j]!.sube) * plaza.F) / plaza.F);
          }
        }
        d.sienta.forEach((_, i) => {
          if ((d.cicloDe[i] as number) >= 0 && (d.cicloDe[i] as number) < c.c) return;
          sigue++;
          if (p[i]!.z < antes[i]!.z - 0.01 || c.c === 0) saltos++;
          Object.assign(antes[i]!, p[i]!);
        });
      }
      // De hombro a hombro, nunca adentro. Una cabeza mide medio cuerpo.
      expect(peor, `${n} en ${aspecto.toFixed(2)}, semilla ${s}`).toBeGreaterThan(0.33);
      expect(saltos / sigue).toBeGreaterThan(0.55);
    }
  });

  it("los dos últimos quedan uno a cada lado del ave, y quien gana salta a la hoja del medio", () => {
    for (const s of [1, 2, 3, 4]) {
      const { d, N, plaza } = noche(12, 16 / 9, s), g = N.donde(d.ganador, d.ciclos.length, 0, quieto()), r = N.donde(d.rival, d.ciclos.length, 0, quieto());
      expect(Math.sign(g.x)).toBe(-Math.sign(r.x));
      expect(g.z).toBeCloseTo(r.z, 6);
      expect(plaza.medio.x).toBe(0);
    }
  });

  it("el lugar de quien gana no lo delata: cuando quedan dos, ser quien está más cerca del ave, más al medio o a la izquierda es cara o cruz, en cada arco", () => {
    const por: Record<string, { n: number; cerca: number; distintas: number; medio: number; izquierda: number }> = {};
    for (let s = 1; s <= 1400; s++) {
      const { d, N } = noche(12, 16 / 9, s, [(s * 7) % 12]), L = d.ciclos.length, r = (por[d.arco] ??= { n: 0, cerca: 0, distintas: 0, medio: 0, izquierda: 0 });
      const g = N.donde(d.ganador, L - 1, 0, quieto()), o = N.donde(d.rival, L - 1, 0, quieto());
      r.n++;
      if (Math.abs(g.z - o.z) > 1e-6) {
        r.distintas++;
        if (g.z < o.z) r.cerca++;
      }
      // A la misma distancia del medio, vale media vez.
      r.medio += Math.abs(Math.abs(g.x) - Math.abs(o.x)) < 1e-6 ? 0.5 : Math.abs(g.x) < Math.abs(o.x) ? 1 : 0;
      if (N.donde(d.ganador, L, 0, quieto()).x < 0) r.izquierda++;
    }
    expect(Object.keys(por)).toHaveLength(4);
    for (const [arco, r] of Object.entries(por)) {
      expect(r.n, arco).toBeGreaterThan(200);
      expect(Math.abs(r.cerca / r.distintas - 0.5), `${arco}: más cerca`).toBeLessThan(0.14);
      expect(Math.abs(r.medio / r.n - 0.5), `${arco}: más al medio`).toBeLessThan(0.14);
      expect(Math.abs(r.izquierda / r.n - 0.5), `${arco}: a la izquierda`).toBeLessThan(0.14);
    }
  });

  it("la hoja de cada quien sale de dónde llegó, y es la misma pregunte cuando se pregunte: ni dormirse ni estar por ganar la mueven", () => {
    for (const ganadores of [[4], [4, 9, 2]]) for (const s of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const d = planGuajojo(contexto(18, ganadores, s)).datos, e = entradaVacia(18, [], [], d.ciclos.length), hojas = new Set<string>();
      for (let t = 0; t < d.tAmanecer0 + T_AMANECER; t += 1.3) {
        llenarEntrada(e, d, t, -1, (i) => xDe(d, i, t));
        hojas.add(plazaDe(ordenDeLlegada(e.llegada, e.corrida), 16 / 9, e.cantos).largada.join());
      }
      expect([...hojas]).toEqual([noche(18, 16 / 9, s, ganadores).plaza.largada.join()]);
    }
  });

  it("un cambio chico de la pantalla no mueve nada, y dar vuelta el celular sí", () => {
    const f = (w: number, h: number, wTotal = w): { aspecto: number; ancho: number } => ({ aspecto: w / h, ancho: wTotal / h });
    expect(esOtraForma(f(1366, 768), f(1366, 740))).toBe(false);
    expect(esOtraForma(f(390, 844), f(390, 812))).toBe(false);
    expect(esOtraForma(f(390, 844), f(844, 390))).toBe(true);
    expect(esOtraForma(f(1366, 768), f(900, 768))).toBe(true);
    // Lo que se ve a los costados también cuenta, y pasar de parada a acostada siempre.
    expect(esOtraForma(f(600, 400, 700), f(600, 400, 900))).toBe(true);
    expect(esOtraForma(f(91, 100), f(93, 100))).toBe(true);
  });

  it("la mirada cae sobre quien tiene ese lugar en el plan, y entre dos va de una a la otra", () => {
    const plan = [-0.4, 0.4], ls = [{ x: 2, z: 1 }, { x: -3, z: 2 }];
    expect(dondeMira(-0.4, plan, ls, [true, true], 5, 5).x).toBeCloseTo(2, 0);
    expect(dondeMira(0.4, plan, ls, [true, true], 5, 5).x).toBeCloseTo(-3, 0);
    expect(dondeMira(0.4, plan, ls, [true, false], 5, 5).x).toBeGreaterThan(0);
  });
});

describe("lo que el plan le cuenta al 3D", () => {
  const llena = (d: Datos, n: number, t: number, tau = -1): EntradaGuajojo => {
    const e = entradaVacia(n, Array.from({ length: n }, () => 0xffffff), [], d.ciclos.length);
    llenarEntrada(e, d, t, tau, (i) => xDe(d, i, t));
    return e;
  };

  it("la vela se apaga y la persona se duerme en el segundo exacto del plan", () => {
    for (const s of [1, 2, 3]) {
      const d = planGuajojo(contexto(18, [4], s)).datos;
      d.sienta.forEach((ts, i) => {
        if (!Number.isFinite(ts)) return;
        expect(llena(d, 18, ts - 0.01).gente[i]).toMatchObject({ vela: 1, hace: -1, salio: -1 });
        const p = llena(d, 18, ts + 0.3).gente[i]!;
        expect(p.vela).toBe(0);
        expect(p.hace).toBeCloseTo(0.3, 6);
        expect(p.salio).toBe(d.cicloDe[i]);
      });
    }
  });

  it("hasta que se duerme la última, nada dice quién gana: quien sigue en vela se ve igual a los demás", () => {
    for (const ganadores of [[4], [4, 9], [4, 9, 2]]) for (const s of [1, 2, 3, 4, 5, 6]) {
      const d = planGuajojo(contexto(18, ganadores, s)).datos, ult = d.ciclos.at(-1) as Ciclo;
      for (let t = 0; t < ult.tCae[0]!; t += 0.17) {
        const e = llena(d, 18, t);
        expect(e.ganador).toBe(-1);
        expect(e.alMedio).toBe(0);
        const siguen = e.gente.filter((p) => p.hace < 0);
        for (const p of e.gente) expect([p.pluma, p.festeja]).toEqual([NADIE, 0]);
        if (t > 2) expect(new Set(siguen.map((p) => p.vela))).toEqual(new Set([1]));
      }
    }
  });

  it("el cabeceo es el mismo para quien se duerme y para quien aguanta: empieza cuando lo alcanza la mirada, no antes", () => {
    const d = planGuajojo(contexto(18, [4], 3)).datos;
    for (const c of d.ciclos) for (const e of c.tambaleos) {
      expect(llena(d, 18, e.t0 - 0.02).gente[e.quien]!.cabecea).toBe(0);
      expect(llena(d, 18, (e.t0 + e.t1) / 2 + 0.05).gente[e.quien]!.cabecea).toBeGreaterThan(0.2);
    }
  });

  it("cuando amanece, cada quien que ganó recibe su pluma a su hora, y el primer premio en el golpe", () => {
    const una = planGuajojo(contexto(12, [4], 2)).datos, t = una.tAmanecer0 + T_AMANECER;
    expect(llena(una, 12, una.tAmanecer0 + 0.1).ganador).toBe(4);
    // Hasta el golpe la pluma espera arriba de sus manos: ni brazos en alto ni oro.
    for (const s of [0, 0.3, 0.9]) expect(llena(una, 12, t + s).gente[4]!.pluma).toBeLessThanOrEqual(-0.25);
    expect(llena(una, 12, t + 0.9, 0).gente[4]!.pluma).toBeCloseTo(-0.25, 6);
    expect(llena(una, 12, t + 0.9, 0.4).gente[4]!.pluma).toBeCloseTo(0.15, 6);
    const tres = planGuajojo(contexto(12, [4, 9, 2], 2)).datos, a = llena(tres, 12, tres.tAmanecer0 + T_AMANECER - 0.1);
    expect(a.gente[2]!.pluma).toBeGreaterThan(a.gente[9]!.pluma);
    expect(a.gente[9]!.pluma).toBeGreaterThan(0);
    // De cuál es el primero se sabe con el golpe.
    expect(a.ganador).toBe(-1);
    expect(a.gente[4]!.pluma).toBe(NADIE);
    const g = llena(tres, 12, tres.tAmanecer0 + T_AMANECER + 0.7, 0.1);
    expect([g.ganador, g.gente.filter((p) => p.pluma > NADIE).length]).toEqual([4, 3]);
  });

  it("la noche pasa a la vista: el cielo solo aclara, nunca de golpe, y termina en el día", () => {
    const p = planGuajojo(contexto(12, [4], 2)), d = p.datos;
    let antes = 0;
    for (let t = 0; t < p.duracion + 4; t += 0.05) {
      const tau = t - p.duracion - 0.7, a = llena(d, 12, t, tau >= 0 ? tau : -1).alba;
      expect(a).toBeGreaterThanOrEqual(antes - 1e-9);
      expect(a - antes).toBeLessThan(0.06);
      antes = a;
    }
    expect(antes).toBe(1);
    expect(faseDe(d, d.tAmanecer0 + 0.1).fase).toBe("amanecer");
  });
});

describe("después del golpe, en la fiesta de quien ganó", () => {
  it("el mundo sigue sin el plan igual que con él, y llevarlo dos veces a la misma hora da lo mismo que una", () => {
    for (const ganadores of [[4], [4, 9, 2]]) {
      const plan = planGuajojo(contexto(12, ganadores, 2)), d = plan.datos, G = plan.duracion + 0.6;
      const arma = (tau: number): EntradaGuajojo => {
        const e = entradaVacia(12, Array.from({ length: 12 }, () => 0xffffff), [], d.ciclos.length);
        llenarEntrada(e, d, G + tau, tau, (i) => xDe(d, i, G + tau));
        return e;
      };
      const e = arma(0);
      for (const tau of [0.4, 1.7, 1.7, 5]) {
        seguirDespues(e, tau);
        const con = arma(tau);
        e.gente.forEach((p, i) => {
          const q = con.gente[i]!;
          expect([p.festeja, p.vela]).toEqual([q.festeja, q.vela]);
          expect(p.pluma).toBeCloseTo(q.pluma, 6);
        });
        expect([e.alba, e.alMedio]).toEqual([con.alba, con.alMedio]);
        expect(e.momento.alba).toBeCloseTo(con.momento.alba, 6);
      }
      // Al final todos están despiertos, con su vela prendida otra vez.
      expect(e.gente.every((p) => p.hace < 0 || (p.festeja === 1 && p.vela === 1))).toBe(true);
    }
  });
});

describe("la cámara y el vuelo", () => {
  const momento = { t: 9, entra: 1, canto: 0, calla: 0, casi: 0, va: 0.3, alba: -1, tau: -1 };
  const MOMENTOS = { tarde: { ...momento, entra: 9, canto: 1 }, llegan: { ...momento, va: 0 }, canta: { ...momento, canto: 1 }, mira: { ...momento, calla: 1 }, casi: { ...momento, casi: 1, calla: 1, va: 0.95 }, gana: { ...momento, casi: 1, alba: 9, tau: 6, va: 1 } };
  for (const [cual, aspecto] of FORMAS) it(`${cual}: en cada momento se ve la cara del ave y a los de adelante, con su lugar para el nombre`, () => {
    for (const [que, m] of Object.entries(MOMENTOS)) {
      const c = camaraDe(m, aspecto), cm = new PerspectiveCamera((c.fov * 180) / Math.PI, aspecto, 0.1, 500), v = new Vector3();
      cm.position.set(c.x, c.y, c.z);
      cm.lookAt(0.35 * c.x, c.mira, 0);
      cm.updateMatrixWorld();
      const y = (x: number, yy: number, z: number): number => v.set(x, yy, z).project(cm).y;
      const vuelo = vueloDe(m.alba), ojos = (0.79 * ALTO_AVE - HUNDIDO + vuelo.y) * tamanoDelAve(aspecto);
      // En el celular parado, el contador ocupa el cuarto de arriba.
      expect(y(0, ojos, 1 + vuelo.z), `${que}: los ojos`).toBeLessThan(aspecto < 0.9 && que !== "gana" ? 0.5 : 0.98);
      expect(y(0, ojos, 1 + vuelo.z), `${que}: los ojos`).toBeGreaterThan(0.1);
      const p = plazaDe(Array.from({ length: 12 }, (_, i) => i / 12), aspecto, 4), adelante = Math.max(...p.largada.map((j) => p.hojas[j]!.z));
      if (que === "llegan") expect(y(0, 0.5 * p.F, adelante), que).toBeGreaterThan(-0.98);
      expect(c.y).toBeGreaterThan(0.8);
    }
  });

  it("no sabe quién gana: dos rondas en el mismo momento se ven desde el mismo lugar", () => {
    expect(camaraDe.toString()).not.toMatch(/ganador|winner/i);
    expect(camaraDe(momento, 1.7)).toEqual(camaraDe({ ...momento }, 1.7));
  });

  it("el ave abre las alas en su rama, pasa al ras del agua de punta a punta sin meterse en ella, y queda planeando sin saltos", () => {
    expect(vueloDe(0)).toMatchObject({ x: 0, y: 0, z: 0, alas: 0 });
    expect(vueloDe(0.6)).toMatchObject({ alas: 1 });
    let izquierda = 0, derecha = 0, abajo = 9, antes = vueloDe(0);
    for (let t = 0; t < 14; t += 0.02) {
      const v = vueloDe(t), medio = 0.53 * ALTO_AVE - HUNDIDO + v.y;
      expect(Math.hypot(v.x - antes.x, v.y - antes.y, v.z - antes.z)).toBeLessThan(0.35);
      izquierda = Math.min(izquierda, v.x);
      derecha = Math.max(derecha, v.x);
      abajo = Math.min(abajo, medio);
      antes = v;
    }
    expect(derecha - izquierda).toBeGreaterThan(8);
    expect(abajo).toBeGreaterThan(1);
    expect(abajo).toBeLessThan(2.4);
  });
});

describe("lo liviano no trae three.js y nada usa azar", () => {
  const aqui = new URL(".", import.meta.url), fuente = (f: string): string => readFileSync(new URL(f, aqui), "utf8");
  it("la cuenta de las hojas, la entrada y el juego en 2D no importan three.js ni el motor más que como tipo", () => {
    for (const f of ["guajojo-3d-mapa.ts", "../pixi/guajojo-entrada.ts", "../pixi/guajojo.ts"]) for (const l of fuente(f).split("\n").filter((x) => /^\s*import\s/.test(x))) {
      if (/from\s+"three"/.test(l) || /\/(motor|escena|figuras|guajojo-3d)"/.test(l)) expect(l, `${f}: ${l}`).toMatch(/^\s*import\s+type\b/);
    }
  });
  it("nada nombra el azar de la página", () => {
    for (const f of ["", "-agua", "-ave", "-gente", "-luz", "-mapa", "-monte", "-sueno", "-velas"]) expect(fuente(`guajojo-3d${f}.ts`), f).not.toContain("Math.random");
    expect(suave(0.5)).toBe(0.5);
  });
  it("registro: el Guajojó tiene versión en 3D", async () => {
    const { tiene3D } = await import("./registro");
    expect(tiene3D("guajojo")).toBe(true);
  });
});

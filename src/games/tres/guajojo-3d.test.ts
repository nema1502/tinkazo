import { readFileSync } from "node:fs";
import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { writeStory } from "../drama";
import { lugarEnElAgua } from "../largadas/guajojo";
import { corridaDe, llenarEntrada } from "../pixi/guajojo-entrada";
import { T_AMANECER, faseDe, planGuajojo, plumaDe, xDe, type Ciclo, type Datos } from "../pixi/guajojo-plan";
import { horaDeLaMirada } from "../pixi/guajojo-salida";
import { TEXTOS } from "../pixi/guajojo-textos";
import { azarDe, sembrar } from "../pixi/kit/azar";
import type { Contexto } from "../pixi/kit/tipos";
import { ALTO_AVE, HUNDIDO, NADIE, Noche, PISO, TRONCO, VUELTA_FIESTA, aire, cabezasEn, camaraDe, deOro, dondeMira, enPantalla, entradaVacia, esOtraForma, frenteDe, haciaLaPantalla, hojaDeFiesta, loMasJunto, mitadALaVista, ordenDeLlegada, orillaDe, plazaDe, saltar, saltoAlMedio, seguirDespues, suave, tamanoDelAve, vueloDe, vueloDeFiesta, type Donde, type EntradaGuajojo } from "./guajojo-3d-mapa";
import { ALTO_DE_ALGUIEN, podiosDe, porFilaDe, separaDe, tomaDe } from "./fiesta/pasos";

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

describe("quienes siguen en vela", () => {
  it("lo más junto que quedan se cuenta solo entre ellos: a quien duerme ni se lo mira, aunque sean miles", () => {
    let lecturas = 0;
    const lugares = Array.from({ length: 2000 }, (_, i) => ({ get x() { lecturas++; return 6 * Math.sin(i * 12.9898); }, get z() { lecturas++; return 6 * Math.cos(i * 78.233); } })), sigue = lugares.map((_, i) => i % 100 === 7);
    let junto = 9;
    lugares.forEach((a, i) => { if (sigue[i]) for (let j = i + 1; j < 2000; j++) if (sigue[j]) junto = Math.min(junto, Math.hypot(a.x - lugares[j]!.x, a.z - lugares[j]!.z)); });
    lecturas = 0;
    expect(loMasJunto(lugares, sigue)).toBeCloseTo(junto, 9);
    expect(lecturas).toBeLessThanOrEqual(4 * 20 * 20);
  });
});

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

  it("con una lista larguísima, y con la pantalla que sea, también hay una hoja para cada quien", () => {
    for (const n of [857, 1000, 2000]) for (const aspecto of [360 / 800, 390 / 844, 9 / 16, 4 / 3, 16 / 9]) {
      const p = plazaDe(Array.from({ length: n }, (_, i) => (i * 7) % n), aspecto, 9), suyas = p.largada.map((j) => p.hojas[j]);
      expect(new Set(suyas).size, `${n} en ${aspecto.toFixed(2)}`).toBe(n);
      for (const h of suyas) if (!h || !(Math.abs(h.x) < mitadALaVista(aspecto, h.z)) || !(Math.abs(h.x) < orillaDe(aspecto, h.z))) throw new Error(`${n} en ${aspecto.toFixed(2)}: una hoja quedó afuera`);
    }
  });

  it("en el canto nadie pasa por adentro de otra persona, tampoco cuando dos saltan a la vez", () => {
    for (const n of [8, 12, 18, 24]) for (const aspecto of [16 / 9, 390 / 844]) for (let s = 1; s <= 30; s++) {
      const { d, plaza, N } = noche(n, aspecto, s), p = d.sienta.map(quieto);
      for (const c of d.ciclos) for (let k = 0; k <= 1.0001; k += 0.04) {
        d.sienta.forEach((_, i) => N.donde(i, c.c, k, p[i]!));
        for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
          const lejos = Math.hypot(p[i]!.x - p[j]!.x, p[i]!.z - p[j]!.z, (p[i]!.sube - p[j]!.sube) * plaza.F) / plaza.F;
          if (lejos < 0.45) throw new Error(`${n} en ${aspecto.toFixed(2)}, semilla ${s}, canto ${c.c}: ${i} y ${j} quedan a ${lejos.toFixed(2)}`);
        }
      }
    }
  });

  it("con la lista de un curso entero, que salta apretado, tampoco se atraviesa nadie: ni en la compu ni en el celular", () => {
    for (const n of [40, 50, 60]) for (const aspecto of [16 / 9, 390 / 844]) for (let s = 1; s <= 6; s++) {
      const { d, plaza, N } = noche(n, aspecto, s), p = d.sienta.map(quieto), F = plaza.F;
      for (const c of d.ciclos) for (let k = 0.1; k <= 1; k += 0.02) {
        const vuelan: number[] = [];
        d.sienta.forEach((_, i) => { if (N.donde(i, c.c, k, p[i]!).aire >= 0) vuelan.push(i); });
        for (const i of vuelan) for (let j = 0; j < n; j++) {
          if (i === j || Math.abs(p[i]!.x - p[j]!.x) > 0.5 * F || Math.hypot(p[i]!.x - p[j]!.x, p[i]!.z - p[j]!.z) > 0.5 * F) continue;
          const duerme = (d.cicloDe[j] as number) >= 0 && (d.cicloDe[j] as number) < c.c, pasa = Math.abs(p[i]!.sube - p[j]!.sube);
          if (pasa < (duerme ? 0.55 : 0.85)) throw new Error(`${n} en ${aspecto.toFixed(2)}, semilla ${s}, canto ${c.c}: ${i} pasa a través de ${j} (${pasa.toFixed(2)})`);
        }
      }
    }
  });

  it("quien gana llega a la hoja del medio sin atravesar a nadie, ni a los otros que ganaron", () => {
    for (const ganadores of [[4], [4, 9], [4, 9, 2], [4, 9, 2, 7, 0]]) for (const aspecto of [16 / 9, 390 / 844]) for (let s = 1; s <= 30; s++) {
      const { d, N, plaza } = noche(12, aspecto, s, ganadores), donde = d.sienta.map((_, i) => N.donde(i, d.ciclos.length, 0, quieto())), F = plaza.F, mide = 1.6 * F;
      const otros = donde.flatMap((o, i) => (i === d.ganador ? [] : [{ x: o.x, z: o.z, alto: F * (d.enVela.includes(i) ? 1.5 : 0.8) }])), salto = saltoAlMedio(donde[d.ganador]!, plaza.medio, F, mide, otros);
      expect(aire(salto, F, mide, otros), `${ganadores.length} premios en ${aspecto.toFixed(2)}, semilla ${s}`).toBeGreaterThan(0.97);
      // De un salto y sin rodeos: no se va a la otra punta para esquivar.
      expect(salto.panza ?? 0).toBeLessThan(2.5 * mide);
      const p = quieto();
      saltar(salto, 0, p);
      expect([p.x, p.z]).toEqual([donde[d.ganador]!.x, donde[d.ganador]!.z]);
      saltar(salto, 1, p);
      expect(p.x).toBeCloseTo(plaza.medio.x, 9);
      expect(p.z).toBeCloseTo(plaza.medio.z, 9);
      expect(p.sube).toBeCloseTo(0, 9);
    }
  });

  it("con muchos premios y mucha gente tampoco: quien gana no pasa a través de quienes tiene pegados", () => {
    for (const n of [12, 60, 100]) for (const cuantos of [5, 8]) for (const aspecto of [16 / 9, 390 / 844, 844 / 390]) for (let s = 1; s <= 8; s++) {
      const ganadores = Array.from({ length: cuantos }, (_, i) => (4 + 5 * i) % n), { d, N, plaza } = noche(n, aspecto, s, ganadores), donde = d.sienta.map((_, i) => N.donde(i, d.ciclos.length, 0, quieto())), F = plaza.F, crece = deOro(F, aspecto).crece;
      // Como los ve el show: quienes ganaron crecidos y con los brazos arriba, y quienes duermen, despertándose.
      let junto = 9;
      for (const i of d.enVela) for (const j of d.enVela) if (i < j) junto = Math.min(junto, Math.hypot(donde[i]!.x - donde[j]!.x, donde[i]!.z - donde[j]!.z));
      const estrella = Math.min(1.2 / F, Math.max(1.3, (1.9 * junto) / F)), otros = donde.flatMap((o, i) => (i === d.ganador ? [] : [{ x: o.x, z: o.z, alto: F * (d.enVela.includes(i) ? 1.4 * Math.max(1.1, estrella) : 0.8) }]));
      const salto = saltoAlMedio(donde[d.ganador]!, plaza.medio, F, F * crece, otros);
      expect(aire(salto, F, F * crece, otros), `${n} personas, ${cuantos} premios en ${aspecto.toFixed(2)}, semilla ${s}`).toBeGreaterThan(0.97);
    }
  });

  it("al saltar nadie pasa a través de quien ya duerme, tampoco de a cientos", () => {
    for (const [n, semillas] of [[24, 4], [60, 3], [120, 3]] as const) for (const aspecto of [16 / 9, 390 / 844]) for (let s = 1; s <= semillas; s++) {
      const { d, plaza, N } = noche(n, aspecto, s), p = quieto(), F = plaza.F;
      for (const c of d.ciclos) {
        const duerme = (i: number): boolean => (d.cicloDe[i] as number) >= 0 && (d.cicloDe[i] as number) < c.c, camas = d.sienta.flatMap((_, i) => (duerme(i) ? [{ i, ...N.donde(i, c.c, 0, quieto()) }] : []));
        for (let i = 0; i < n; i++) for (let k = 0.1; !duerme(i) && k < 1; k += 0.02) {
          N.donde(i, c.c, k, p);
          for (const o of camas) if (Math.hypot(p.x - o.x, p.z - o.z) < 0.45 * F && p.sube < 0.55) throw new Error(`${n} en ${aspecto.toFixed(2)}, semilla ${s}, canto ${c.c}: ${i} pasa a ${p.sube.toFixed(2)} sobre ${o.i}, que duerme`);
        }
      }
    }
  });

  it("empezar un canto no congela el show, ni con miles", () => {
    for (const n of [2000, 5000]) {
      const d = planGuajojo(contexto(n, [4], 1)).datos, plaza = plazaDe(ordenDeLlegada(Array.from({ length: n }, (_, i) => xDe(d, i, 0)), corridaDe(d)), 390 / 844, d.ciclos.length);
      // De tres noches iguales, la que menos tardó: así no cuenta lo que hacía la máquina.
      const peor = Math.min(...[1, 2, 3].map(() => {
        const N = new Noche(plaza, d.ciclos.length);
        let tarda = 0;
        for (const c of d.ciclos) {
          const antes = performance.now();
          N.contar(c.c, (q) => d.cicloDe.map((x) => x >= 0 && x < q));
          tarda = Math.max(tarda, performance.now() - antes);
        }
        return tarda;
      }));
      expect(peor, `con ${n}`).toBeLessThan(n / 25);
    }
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
        // Para ir contando los saltos se sabe un poco antes quién se duerme, pero nunca tanto como para que queden solo quienes ganan.
        expect(e.duermeEn.filter((c) => c < 0).length).toBeGreaterThan(ganadores.length);
      }
    }
  });

  it("el cabeceo es el mismo para quien se duerme y para quien aguanta: empieza cuando lo alcanza la mirada, no antes", () => {
    const d = planGuajojo(contexto(18, [4], 3)).datos;
    /** Cuándo se ve lo que el plan pone en la hora `h`: la pasada de la mirada va más rápido, para terminar en quien sale. */
    const seVe = (h: number, desde: number): number => {
      let t = desde;
      while (horaDeLaMirada(d, t) < h) t += 0.002;
      return t;
    };
    for (const c of d.ciclos) for (const e of c.tambaleos) {
      const llega = seVe(e.t0, c.tSil0), p = llena(d, 18, seVe(Math.min(e.t0 + 0.25, e.t1), c.tSil0)).gente[e.quien]!;
      expect(llena(d, 18, llega - 0.02).gente[e.quien]!.cabecea).toBe(0);
      // O cabecea, o ya se le clavó la mirada y se despabiló del susto.
      expect(p.cabecea + p.clavada).toBeGreaterThan(0.2);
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
    // Quién es el primero se dice con el golpe. Su pluma sale del ave recién cuando el segundo ya tiene la suya, y lo espera flotando.
    expect(a.ganador).toBe(-1);
    for (const ganadores of [[4, 9, 2], [4, 9], [4, 9, 2, 7, 1], [4, 9, 2, 7, 1, 0, 3, 5]]) {
      const d = planGuajojo(contexto(12, ganadores, 2)).datos, golpe = d.tAmanecer0 + T_AMANECER, sale = plumaDe(d, 1)!;
      let antes: number | null = null;
      for (let t = d.tAmanecer0; t < golpe; t += 0.02) {
        const p = llena(d, 12, t).gente[4]!;
        if (t < sale) expect(p.pluma).toBe(NADIE);
        else {
          expect(p.baja).toBeCloseTo(golpe - sale, 6);
          expect(p.pluma).toBeGreaterThanOrEqual(-p.baja - 1e-9);
          expect(p.pluma).toBeLessThanOrEqual(-0.25);
          if (antes !== null) expect(p.pluma - antes).toBeLessThan(0.021);
          else expect(p.pluma + p.baja).toBeLessThan(0.021);
          antes = p.pluma;
        }
      }
      expect(antes).toBe(-0.25);
    }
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
  it("con varios, cada tambor de adelante queda entero sobre la hoja", () => {
    for (const parada of [true, false]) for (let n = 2; n <= 24; n++) {
      const podio = podiosDe(n, porFilaDe(n, parada), separaDe(n, parada)).map((p) => ({ x: p.x / ALTO_DE_ALGUIEN, z: p.z / ALTO_DE_ALGUIEN })), h = hojaDeFiesta(podio);
      for (const p of podio.filter((q) => q.z === 0)) for (const [dx, dz] of [[0, 0.36], [0.36, 0], [-0.36, 0], [0, -0.36]] as const) {
        expect(Math.hypot((p.x + dx) / h.x, (dz + h.atras) / h.z), `${n} ${parada ? "parada" : "acostada"}`).toBeLessThan(1);
      }
    }
  });

  it("con la pantalla parada y una sola persona, al ave se le ve la cara entera, al medio y por encima del sombrero", () => {
    const v = new Vector3(), Z = 12.8, m = 2.1 / ALTO_DE_ALGUIEN;
    for (const [w, h, lh] of [[390, 844, 0.55], [360, 640, 0.55], [768, 1024, 0.55]] as const) for (let tau = 1.5; tau < 24; tau += 0.25) {
      const toma = tomaDe(tau, { W: w, H: h, libre: { x: 0, y: 0, w, h: lh * h } }, { ancho: 79, alto: 91 }, { elevacion: 0.05, vuelta: VUELTA_FIESTA }), cam = new PerspectiveCamera((toma.fov * 180) / Math.PI, w / h, 0.1, 500);
      cam.position.set(toma.pos.x * m, 0.11 + toma.pos.y * m, Z + toma.pos.z * m);
      cam.lookAt(toma.mira.x * m, 0.11 + toma.mira.y * m, Z + toma.mira.z * m);
      cam.setViewOffset(w, h, -toma.corre[0], -toma.corre[1], w, h);
      cam.updateMatrixWorld();
      const en = (x: number, y: number, z: number): { x: number; y: number } => (v.set(x, y, z).project(cam), { x: (v.x + 1) / 2, y: (1 - v.y) / 2 });
      const f = vueloDeFiesta(vueloDe(tau + 1.8, w / h), tau, w / h, Z), tam = tamanoDelAve(w / h), ojos = en(f.x * tam, (0.72 * ALTO_AVE - HUNDIDO + f.y) * tam, f.z * tam + 1.9), copa = en(0, 0.11 + 1.03 * 2.1, Z), cual = `${w}x${h} a los ${tau}`;
      expect(ojos.y, cual).toBeGreaterThan(0.02);
      expect(ojos.y, cual).toBeLessThan(copa.y - 0.02);
      expect(ojos.x, cual).toBeGreaterThan(0.24);
      expect(ojos.x, cual).toBeLessThan(0.6);
    }
  });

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
      const vuelo = vueloDe(m.alba, aspecto), ojos = (0.79 * ALTO_AVE - HUNDIDO + vuelo.y) * tamanoDelAve(aspecto);
      // En el celular parado, el contador ocupa el cuarto de arriba.
      expect(y(0, ojos, 1 + vuelo.z), `${que}: los ojos`).toBeLessThan(aspecto < 0.9 && que !== "gana" ? 0.5 : 0.98);
      expect(y(0, ojos, 1 + vuelo.z), `${que}: los ojos`).toBeGreaterThan(0.1);
      const p = plazaDe(Array.from({ length: 12 }, (_, i) => i / 12), aspecto, 4), adelante = Math.max(...p.largada.map((j) => p.hojas[j]!.z));
      if (que === "llegan") expect(y(0, 0.5 * p.F, adelante), que).toBeGreaterThan(-0.98);
      expect(c.y).toBeGreaterThan(0.8);
    }
  });

  it("en el celular parado, desde que amanece la gente llega hasta abajo: no queda un tercio de agua vacía, tampoco con dos personas", () => {
    for (const [w, h] of [[390, 844], [360, 800], [768, 1024]] as const) for (const n of [2, 3, 5, 12, 60, 200]) for (const semilla of [1, 2, 3]) {
      const { d, plaza, N } = noche(n, w / h, semilla), en = quieto(), e = entradaVacia(n, [], [], d.ciclos.length), golpe = d.tAmanecer0 + T_AMANECER;
      // Mientras amanece, y después del golpe.
      for (const [t, tau] of [[d.tAmanecer0 + 1.4, -1], [golpe + 3, 3]] as const) {
        llenarEntrada(e, d, t, tau, (i) => xDe(d, i, t));
        const c = camaraDe(e.momento, w / h, frenteDe(e, N)), cual = `${w}x${h} con ${n}, a los ${tau}`;
        let pies = 0;
        for (let i = 0; i < n; i++) {
          N.donde(i, d.ciclos.length, 0, en);
          const q = enPantalla(c, w, h, en.x, PISO, en.z)!;
          // Quien ganó va a la hoja del medio, más atrás: abajo tiene que haber alguien más.
          if (i !== d.ganador) pies = Math.max(pies, q.y / h);
          expect(Math.abs(q.x / w - 0.5), cual).toBeLessThan(0.44);
        }
        expect(pies, cual).toBeGreaterThan(0.78);
        expect(pies, cual).toBeLessThan(0.96);
        const hojas = Math.max(...plaza.hojas.map((j) => enPantalla(c, w, h, j.x, PISO, j.z + plaza.hoja)!.y / h));
        if (tau > 0) expect(hojas, cual).toBeGreaterThan(0.93);
        if (n > 5) expect(hojas, cual).toBeLessThan(1);
      }
    }
  });

  it("cuando amanece la cámara baja a la gente de a poco, y en una pantalla acostada no cambia", () => {
    const m = { ...momento, casi: 1, va: 1, tau: -1 };
    let antes = camaraDe({ ...m, alba: 0 }, 390 / 844, 2);
    expect(antes).toEqual(camaraDe({ ...m, alba: 0 }, 390 / 844));
    for (let alba = 0.02; alba < 5; alba += 0.02) {
      const c = camaraDe({ ...m, alba, tau: alba - T_AMANECER }, 390 / 844, 2);
      expect(Math.abs(c.mira - antes.mira), `a los ${alba.toFixed(2)}`).toBeLessThan(0.12);
      antes = c;
    }
    expect(camaraDe({ ...m, alba: 3, tau: 1 }, 16 / 9, 2)).toEqual(camaraDe({ ...m, alba: 3, tau: 1 }, 16 / 9));
  });

  it("la cuenta de dónde cae cada cabeza es la de la cámara de verdad", () => {
    for (const [cual, aspecto] of FORMAS) for (const m of Object.values(MOMENTOS)) {
      const w = 900 * aspecto, h = 900, c = camaraDe(m, aspecto), cm = new PerspectiveCamera((c.fov * 180) / Math.PI, aspecto, 0.1, 500), v = new Vector3();
      cm.position.set(c.x, c.y, c.z);
      cm.lookAt(0.35 * c.x, c.mira, 0);
      cm.updateMatrixWorld();
      for (const [x, y, z] of [[0, 0, 0], [-2.4, 1.3, 4], [3, 5.5, -3]] as const) {
        const a = v.set(x, y, z).project(cm), b = enPantalla(c, w, h, x, y, z)!;
        expect(b.x, cual).toBeCloseTo(((a.x + 1) * w) / 2, 5);
        expect(b.y, cual).toBeCloseTo(((1 - a.y) * h) / 2, 5);
      }
      expect(enPantalla(c, w, h, c.x, c.y, c.z + 9)).toBeNull();
    }
    const { d, N } = noche(12, 16 / 9, 2), e = entradaVacia(12, [], [], d.ciclos.length);
    llenarEntrada(e, d, 9, -1, (i) => xDe(d, i, 9));
    const { gente, ave } = cabezasEn(e, N, 1600, 900);
    expect(gente.every((q) => q && q.alto > 40 && q.x > 0 && q.x < 1600 && q.y > 0 && q.y + q.alto < 900)).toBe(true);
    expect(ave!.y).toBeLessThan(Math.min(...gente.map((q) => q!.y)));
  });

  it("la vuelta también: hacia dónde queda un lugar de la pantalla cae en ese lugar", () => {
    for (const [w, h] of [[390, 844], [1366, 768]] as const) for (const m of Object.values(MOMENTOS)) for (const [x, y] of [[0.8, 0.1], [0.2, 0.7], [0.5, 0.5]] as const) {
      const c = camaraDe(m, w / h), d = haciaLaPantalla(c, w / h, x, y), q = enPantalla(c, w, h, c.x + 90 * d.x, c.y + 90 * d.y, c.z + 90 * d.z)!;
      expect([q.x / w, q.y / h]).toEqual([expect.closeTo(x, 6), expect.closeTo(y, 6)]);
      expect(Math.hypot(d.x, d.y, d.z)).toBeCloseTo(1, 9);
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
    for (const f of ["", "-agua", "-ave", "-figura", "-gente", "-luz", "-mapa", "-monte", "-sueno", "-velas"]) expect(fuente(`guajojo-3d${f}.ts`), f).not.toContain("Math.random");
    expect(suave(0.5)).toBe(0.5);
  });
  it("registro: el Guajojó tiene versión en 3D", async () => {
    const { tiene3D } = await import("./registro");
    expect(tiene3D("guajojo")).toBe(true);
  });
});

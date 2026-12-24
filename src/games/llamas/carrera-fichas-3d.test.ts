import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cajaEnPantalla } from "./carrera-camara";
import { correr, pantallaDe, type Corrida } from "./carrera-camara-prueba";
import { FICHA3D, PESO_MANDA, PESO_SALE, crearFichas3D, esperaAlCartel, mandoDeFicha, nombreAlCostado, pesoDeFicha, primeraPorNariz, seguirPrimera, type CuadroFichas, type FichaPedida, type FichaPuesta, type Fija } from "./carrera-fichas-3d";
import { finalChipDecision } from "./carrera-final-fichas";
import { LLAMA_HOCICO } from "./carrera-forma";
import { nombresDe } from "./carrera-prueba";

/**
 * Las fichas de la carrera en 3D: lo que se compara es lo que se dibuja. Se corre la carrera de verdad (el plan y la cámara, sin
 * navegador) y en cada cuadro se miran las fichas como quedan en la pantalla.
 */

const PANTALLAS = [[1440, 900], [1366, 768], [390, 844], [844, 390]] as const;
type Caja = { x0: number; y0: number; x1: number; y1: number };
const cajaDe = (f: FichaPedida, p: FichaPuesta): Caja => ({ x0: p.x - f.w / 2 - f.izq, x1: p.x + f.w / 2, y0: p.y - f.h / 2, y1: p.y + f.h / 2 });
const sePisan = (a: Caja, b: Caja): boolean => a.x0 < b.x1 - 1 && a.x1 > b.x0 + 1 && a.y0 < b.y1 - 1 && a.y1 > b.y0 + 1;

/** Los cuadros en que los nombres los acomoda este archivo: de costado. De frente van en renglones parejos, y en la foto no hay (`fichasDeFrente`). */
const deCostado = (c: Corrida): number[] => c.cuadros.flatMap((q, i) => (q.plano === "llegada" || q.plano === "foto" ? [] : [i]));

/** Las fichas que pide la escena en un cuadro de la recta, con `campeona` como ganadora. */
function pedir(c: Corrida, i: number, campeona: number, puntera: ReturnType<typeof seguirPrimera>): CuadroFichas {
  const { P, d } = c, q = c.cuadros[i]!, letra = Math.max(16, 0.026 * P.h), nombres = nombresDe(d.n);
  const fichas = q.puestos.map((p) => ({ persona: p.persona, nariz: p.x + LLAMA_HOCICO * p.esc, corre: (d.tiempos.cae.get(p.persona) ?? Infinity) > q.t, p }));
  const enCabeza = q.t >= d.tCrown - 3;
  const primera = q.t < d.tCrown ? puntera(q.t, fichas) : -1;
  return {
    t: q.t, corte: q.corte, sobre: 3 * P.u, fijas: [], lim: { x0: 4 * P.u, x1: P.w - 4 * P.u, y0: P.top, y1: P.bottom },
    fichas: fichas.map((f) => {
      const caja = cajaEnPantalla(q.pose, P.w, P.h, P.u, f.p), final = finalChipDecision(f.persona, campeona, q.t >= c.tGolpe);
      const amarilla = !enCabeza && f.persona === d.duena(q.t) && f.corre, grande = amarilla || final.gold;
      const peso = pesoDeFicha({ amarilla, dorada: final.onTop, marcada: false, reciente: false });
      return {
        persona: f.persona, x: caja.x, y: caja.y, alto: caja.alto, izq: 0,
        w: (nombres[f.persona]!.length * 0.55 + 0.5) * letra * (grande ? 1.25 : 1), h: letra * (grande ? 2 : 1.28),
        ...mandoDeFicha({ persona: f.persona, peso }, f.nariz / P.w, primera),
        quiere: f.corre && final.shows && caja.x > -40 && caja.x < P.w + 40 && caja.y > P.top - 20 && caja.y < P.bottom,
      };
    }),
  };
}

describe("en la carrera en 3D ninguna ficha dibujada pisa a otra", () => {
  for (const [w, h] of PANTALLAS) for (const n of [2, 8, 18, 200]) {
    it(`en ${w}x${h} con ${n} personas: enteras, sin pisarse, sin saltos y con la que va adelante siempre`, () => {
      const c = correr(n, 3, pantallaDe(w, h), 0), F = crearFichas3D(), puntera = seguirPrimera();
      const antes = new Map<number, { dx: number; dy: number; x: number; y: number; w: number }>(), prendida = new Map<number, number>();
      let vistas = 0, cuadros = 0, faltaPrimera = 0, sinPrimera = 0, titila = 0;
      deCostado(c).forEach((i) => {
        const e = pedir(c, i, c.d.campeona, puntera), r = F.cuadro(e);
        const donde = `${w}x${h}, ${n} personas, t ${e.t.toFixed(2)}`;
        const cajas = e.fichas.filter((f) => r.has(f.persona)).map((f) => ({ f, c: cajaDe(f, r.get(f.persona)!) }));
        cajas.forEach((a, j) => {
          for (let m = j + 1; m < cajas.length; m++) expect(sePisan(a.c, cajas[m]!.c), `${donde}: ${a.f.persona} y ${cajas[m]!.f.persona}`).toBe(false);
          expect(a.c.x0, donde).toBeGreaterThanOrEqual(e.lim.x0 - 1);
          expect(a.c.x1, donde).toBeLessThanOrEqual(e.lim.x1 + 1);
        });
        for (const f of e.fichas) {
          const p = r.get(f.persona), a = antes.get(f.persona);
          if (p && a && !e.corte) {
            // Lo que se movió la ficha, descontando lo que se movió su llama: nunca un salto.
            const corre = Math.min(Math.hypot(p.x - f.x - a.dx, p.y - f.y - a.dy), Math.hypot(p.x - a.x, p.y - a.y));
            expect(corre, `${donde}: salta la ${f.persona}`).toBeLessThanOrEqual(f.w > a.w + 2 ? f.h + 8 : FICHA3D.empuje * f.h / 60 + 1);
          }
          if (p) antes.set(f.persona, { dx: p.x - f.x, dy: p.y - f.y, x: p.x, y: p.y, w: f.w });
          else antes.delete(f.persona);
          const desde = prendida.get(f.persona);
          if (p && desde === undefined) prendida.set(f.persona, e.t);
          if (!p && desde !== undefined) {
            if (e.t - desde < 0.25) titila++;
            prendida.delete(f.persona);
          }
        }
        const manda = [...e.fichas].sort((a, b) => b.peso - a.peso).find((f) => f.firme && f.quiere);
        if (manda && e.t > c.d.tAbre) {
          sinPrimera++;
          if (!((r.get(manda.persona)?.alfa ?? 0) > 0)) faltaPrimera++;
        }
        vistas += r.size;
        cuadros++;
      });
      // La que va adelante está siempre: lo que tarda en correrse la que ocupaba su lugar no llega al dos por ciento del tiempo.
      expect(faltaPrimera / Math.max(1, sinPrimera)).toBeLessThanOrEqual(0.02);
      expect(titila, "fichas que aparecen y se van en menos de un cuarto de segundo").toBeLessThanOrEqual(2);
      // Y no se resuelve callando a todas.
      expect(vistas / cuadros).toBeGreaterThan(Math.min(n, 8) * (w > h ? 0.55 : 0.4));
    });
  }
});

describe("las fichas no dicen quién va a ganar", () => {
  it("con dos ganadoras distintas y la misma carrera, hasta el golpe son las mismas fichas, en el mismo lugar y a la misma hora", () => {
    for (const [w, h] of [[1440, 900], [390, 844]] as const) {
      const c = correr(18, 5, pantallaDe(w, h), 3), a = c.d.campeona, b = c.d.lanes.find((q) => q !== a)!;
      const A = crearFichas3D(), B = crearFichas3D(), pa = seguirPrimera(), pb = seguirPrimera();
      let distintas = 0;
      deCostado(c).forEach((i) => {
        const q = c.cuadros[i]!, ra = [...A.cuadro(pedir(c, i, a, pa))], rb = [...B.cuadro(pedir(c, i, b, pb))];
        if (q.t < c.tGolpe) expect(ra, `t ${q.t}`).toEqual(rb);
        else if (JSON.stringify(ra) !== JSON.stringify(rb)) distintas++;
      });
      // La prueba ve la diferencia: después del golpe, la dorada es otra.
      expect(distintas).toBeGreaterThan(0);
    }
  });

  it("la escena solo mira a la ganadora después del golpe", () => {
    const fuente = readFileSync(new URL("./carrera.ts", import.meta.url), "utf8");
    const bloque = fuente.slice(fuente.indexOf("// Dónde va cada una lo decide"), fuente.indexOf("__fichas3d"));
    expect(bloque.length).toBeGreaterThan(500);
    expect(bloque.match(/campeona/g)).toHaveLength(1);
    expect(bloque).toContain("const dorada = f.peso === PESO_MANDA && t >= d.tCrown;");
    expect(bloque).toContain("const cierre = golpeEn !== null && f.persona === d.campeona;");
  });
});

describe("cómo se acomoda una ficha", () => {
  const ficha = (persona: number, x: number, y: number, o: Partial<FichaPedida> = {}): FichaPedida => ({ persona, x, y, alto: 100, w: 120, h: 20, izq: 0, peso: 1, firme: false, quiere: true, ...o });
  const cuadro = (t: number, fichas: FichaPedida[], fijas: Fija[] = []): CuadroFichas => ({ t, corte: false, sobre: 3, lim: { x0: 0, y0: 0, x1: 800, y1: 600 }, fichas, fijas });
  const pasar = (F: ReturnType<typeof crearFichas3D>, desde: number, segundos: number, en: (t: number) => CuadroFichas): Map<number, FichaPuesta> => {
    let r = new Map<number, FichaPuesta>();
    for (let i = 0; i <= segundos * 60; i++) r = F.cuadro(en(desde + i / 60));
    return r;
  };

  it("sola, va encima de la cabeza y entra con el fundido", () => {
    const F = crearFichas3D();
    F.cuadro(cuadro(0, [ficha(1, 400, 300)]));
    const r = pasar(F, 1 / 60, 1, (t) => cuadro(t, [ficha(1, 400, 300)]));
    expect(r.get(1)).toEqual({ x: 400, y: 287, alfa: 1 });
  });

  it("la que manda más se queda y la otra se corre; cuando se va, vuelve de a poco a su lugar", () => {
    const F = crearFichas3D(), otra = ficha(2, 440, 300);
    const juntas = pasar(F, 0, 1, (t) => cuadro(t, [otra, ficha(1, 400, 296, { peso: PESO_MANDA, firme: true })]));
    expect(juntas.get(1)).toMatchObject({ x: 400, y: 283 });
    expect(juntas.get(2)!.x !== 440 || juntas.get(2)!.y !== 287).toBe(true);
    const sola = pasar(F, 1 + 1 / 60, 3, (t) => cuadro(t, [otra]));
    expect(sola.get(2)!.x).toBeCloseTo(440, 0);
    expect(sola.get(2)!.y).toBeCloseTo(287, 0);
  });

  it("la que pasa a ir adelante y no se veía aparece en menos de medio segundo, y las que ocupaban su lugar le dejan paso", () => {
    const F = crearFichas3D();
    const muchas = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => ficha(i, 300 + (i % 3) * 60, 300 + (i % 4) * 8, { w: 260 }));
    const r = pasar(F, 0, 2, (t) => cuadro(t, muchas));
    const callada = muchas.find((f) => !r.has(f.persona));
    expect(callada).toBeDefined();
    const con = pasar(F, 2 + 1 / 60, 0.5, (t) => cuadro(t, muchas.map((f) => (f.persona === callada!.persona ? { ...f, peso: PESO_MANDA, firme: true } : f))));
    expect(con.get(callada!.persona)?.alfa ?? 0).toBeGreaterThan(0.5);
  });

  it("el nombre de quien se queda en el camino va pegado a su llama, y la amarilla le hace lugar", () => {
    const pesos = { amarilla: true, dorada: false, marcada: false, reciente: true };
    expect(pesoDeFicha({ ...pesos, sale: true })).toBe(PESO_SALE);
    expect(pesoDeFicha({ ...pesos, sale: false })).toBe(PESO_MANDA);
    // Ni por la que va más adelante en la pantalla se corre.
    expect(PESO_SALE).toBeGreaterThan(mandoDeFicha({ persona: 1, peso: PESO_MANDA }, 1, -1).peso);
    const sale = ficha(1, 400, 300, { peso: pesoDeFicha({ ...pesos, sale: true }), renglones: 1 }), amarilla = ficha(2, 410, 302, { peso: PESO_MANDA, firme: true });
    const r = pasar(crearFichas3D(), 0, 1, (t) => cuadro(t, [amarilla, sale]));
    expect(r.get(1)!.x).toBeCloseTo(400, 0);
    expect(r.get(1)!.y).toBeCloseTo(287, 0);
    // Con todo tapado menos bien arriba, prefiere no estar a quedar lejos de su llama. Sin el tope, se iba.
    const muro: Fija = { clave: "muro", quieta: true, x0: 0, x1: 800, y0: 252, y1: 600 };
    expect(pasar(crearFichas3D(), 0, 1, (t) => cuadro(t, [ficha(1, 400, 300)], [muro])).size).toBe(1);
    expect(pasar(crearFichas3D(), 0, 1, (t) => cuadro(t, [ficha(1, 400, 300, { renglones: 1 })], [muro])).size).toBe(0);
    // Y la escena lo pide así para quien se está quedando.
    const fuente = readFileSync(new URL("./carrera.ts", import.meta.url), "utf8");
    expect(fuente).toMatch(/pesoDeFicha\(\{[^}]*sale: saliendo/);
    expect(fuente).toMatch(/renglones: 1/);
  });

  it("la que se apagó por falta de lugar no vuelve enseguida: espera a que su lugar lleve un rato libre", () => {
    // Rodeada de letreros quietos no tiene adónde ir; cuando se van, tarda en volver lo que dice `descanso`.
    const F = crearFichas3D(), una = ficha(1, 400, 300), muro: Fija = { clave: "muro", quieta: true, x0: 0, x1: 800, y0: 0, y1: 600 };
    pasar(F, 0, 1, (t) => cuadro(t, [una]));
    expect(pasar(F, 1 + 1 / 60, 0.3, (t) => cuadro(t, [una], [muro])).size).toBe(0);
    let vuelve = Infinity;
    for (let t = 1.35; t < 3 && vuelve === Infinity; t += 1 / 60) if (F.cuadro(cuadro(t, [una])).size) vuelve = t;
    expect(vuelve - 1.02).toBeGreaterThanOrEqual(FICHA3D.descanso - 0.05);
    expect(vuelve - 1.02).toBeLessThan(FICHA3D.descanso + 0.2);
  });

  it("la que va adelante es firme: la amarilla, la dorada y, sin marca, la primera por el hocico", () => {
    expect(mandoDeFicha({ persona: 4, peso: PESO_MANDA }, 0.2, -1)).toEqual({ peso: PESO_MANDA + 0.2, firme: true });
    expect(mandoDeFicha({ persona: 4, peso: 1e6 }, 0.2, 4).firme).toBe(true);
    expect(mandoDeFicha({ persona: 4, peso: 1e6 }, 0.2, 7).firme).toBe(false);
    expect(primeraPorNariz([{ persona: 1, nariz: 5, corre: true }, { persona: 2, nariz: 9, corre: false }, { persona: 3, nariz: 5, corre: true }])).toBe(1);
    expect(primeraPorNariz([])).toBe(-1);
  });

  it("la punta pasa a otra cuando la sostiene, no en cada cabezazo", () => {
    const p = seguirPrimera(), en = (t: number, a: number, b: number) => p(t, [{ persona: 1, nariz: a, corre: true }, { persona: 2, nariz: b, corre: true }]);
    expect(en(0, 5, 4)).toBe(1);
    expect(en(0.1, 5, 6)).toBe(1);
    expect(en(0.2, 7, 6)).toBe(1);
    expect(en(0.3, 7, 8)).toBe(1);
    expect(en(0.6, 9, 10)).toBe(2);
    // Si la que mandaba se echa, no espera.
    expect(p(0.61, [{ persona: 1, nariz: 9, corre: true }, { persona: 2, nariz: 10, corre: false }])).toBe(1);
  });

  it("la que quedó debajo de la cabeza de su llama vuelve a su lugar, encima", () => {
    const F = crearFichas3D(), una = ficha(1, 400, 300), tapa: Fija = { clave: "tapa", quieta: true, x0: 0, x1: 800, y0: 0, y1: 299 };
    expect(pasar(F, 0, 1, (t) => cuadro(t, [una], [tapa])).get(1)!.y).toBeGreaterThan(300);
    expect(pasar(F, 1 + 1 / 60, 3, (t) => cuadro(t, [una])).get(1)!.y).toBeCloseTo(287, 0);
  });

  it("la que se deja de pedir se va en el acto si es un turno, y al volver a pedirla aparece sin esperar", () => {
    const F = crearFichas3D(), una = ficha(1, 400, 300);
    pasar(F, 0, 1, (t) => cuadro(t, [una]));
    expect(F.cuadro(cuadro(1 + 1 / 60, [{ ...una, quiere: false, deGolpe: true }])).size).toBe(0);
    expect(pasar(F, 1 + 2 / 60, FICHA3D.enciende + 0.05, (t) => cuadro(t, [una])).get(1)?.alfa).toBe(1);
  });

  it("no tapa un letrero ni la cabeza de otra llama", () => {
    const F = crearFichas3D(), letrero: Fija = { clave: "meta", x0: 350, x1: 450, y0: 260, y1: 290, mx: 0.5, my: 0.5 };
    const r = pasar(F, 0, 1, (t) => cuadro(t, [ficha(1, 400, 300), ficha(2, 560, 280, { alto: 120 })], [letrero]));
    const f1 = cajaDe(ficha(1, 400, 300), r.get(1)!);
    expect(sePisan(f1, letrero)).toBe(false);
    expect(sePisan(f1, { x0: 535, x1: 585, y0: 280, y1: 310 })).toBe(false);
  });

  it("un corte de cámara las ubica de cero, ya encendidas", () => {
    const F = crearFichas3D();
    pasar(F, 0, 1, (t) => cuadro(t, [ficha(1, 400, 300)]));
    expect(F.cuadro({ ...cuadro(1.02, [ficha(1, 100, 500)]), corte: true }).get(1)).toEqual({ x: 100, y: 487, alfa: 1 });
  });
});

describe("el nombre de quien gana en el cierre", () => {
  it("en pantalla ancha espera a que la cámara baje a su llama y aparece encima, a cualquier cantidad de cuadros por segundo", () => {
    const rampa = 0.12375, w = 192, h = 41, alto = 130;
    for (const fps of [30, 50, 60, 64, 72, 78, 90, 120, 144]) {
      const F = crearFichas3D();
      let r = new Map<number, FichaPuesta>(), y = 0;
      for (let i = -fps; i <= fps / 2; i++) {
        const s = i / fps, k = Math.min(1, Math.max(0, (s + 1 / 60) / rampa));
        // La cabeza está en 168, pegada al cartel que nace en 210, y la cámara la lleva a 384, debajo del cartel.
        y = 168 + (384 - 168) * k * (2 - k);
        const cuerpo = { x0: 536, x1: 736, y0: y, y1: y + alto };
        const fijas: Fija[] = i < 0 ? [] : [{ clave: "cartel", quieta: true, x0: 0, x1: 1366, y0: -768, y1: 210 + 80 * k }];
        r = F.cuadro({ t: 10 + s, corte: i === 0, lim: { x0: 3, y0: 60, x1: 1363, y1: 700 }, sobre: 2.5, fijas,
          fichas: [{ persona: 3, x: 636, y, alto, w, h, izq: 0, peso: PESO_MANDA, firme: true, evita: [cuerpo], ...esperaAlCartel({ golpeEn: i < 0 ? null : 10, t: 10 + s, rampa, retrato: false }) }] });
      }
      expect(r.get(3)?.alfa, `${fps} por segundo`).toBe(1);
      expect(r.get(3)!.y + h / 2, `${fps} por segundo`).toBeLessThanOrEqual(y);
    }
  });

  it("mientras espera no se ve, y con el celular parado no espera", () => {
    const en = (t: number, retrato = false) => esperaAlCartel({ golpeEn: 10, t, rampa: 0.12, retrato });
    expect([en(9.99), en(10), en(10.1), en(10.13)]).toEqual([{ quiere: true, deGolpe: false }, { quiere: false, deGolpe: true }, { quiere: false, deGolpe: true }, { quiere: true, deGolpe: false }]);
    expect(en(10.05, true)).toEqual({ quiere: true, deGolpe: false });
    expect(esperaAlCartel({ golpeEn: null, t: 10.05, rampa: 0.12, retrato: false })).toEqual({ quiere: true, deGolpe: false });
  });

  it("va encima de su llama, y al costado cuando entre el cartel y el piso no entran los dos", () => {
    expect(nombreAlCostado({ banda: 120, alto: 121, w: 206, h: 46, ancho: 844 })).toBe(true);
    expect(nombreAlCostado({ banda: 420, alto: 279, w: 240, h: 54, ancho: 1440 })).toBe(false);
    // En el celular parado no hay costado.
    expect(nombreAlCostado({ banda: 180, alto: 176, w: 170, h: 40, ancho: 320 })).toBe(false);
  });
});

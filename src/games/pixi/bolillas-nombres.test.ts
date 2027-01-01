// @vitest-environment node
import { describe, expect, it } from "vitest";
import { golpesDePremios } from "./kit/golpes";
import { caraDe, masTapada, nombreAdelante } from "./bolillas-nombres";
import { antesVa, pareceDeOtro, rotulosDe } from "./bolillas-nombres-3d";
import { estanciaDe, salidaDe } from "./bolillas-plan";
import { planDePrueba } from "./bolillas-de-prueba";

/** Los nombres de Bolillas, sin PixiJS: quiénes llevan el suyo, dónde, y cuándo no va. */
describe("quiénes llevan su nombre", () => {
  const en = (n: number, m: number, s: number, parada = false) => {
    const d = planDePrueba(n, m, s).datos, sentados = new Set(d.finalistas.slice(0, 6));
    return { d, a: (t: number) => rotulosDe(d, t, sentados, parada) };
  };

  it("quien tira y quien va ganando lo llevan siempre, en cualquier pantalla", () => {
    for (const parada of [true, false]) for (const s of [1, 2, 3]) {
      const { d, a } = en(12, 1, s, parada);
      for (const x of d.tiros.filter((y) => !y.practica && y.seVa >= 0)) {
        const van = a(x.tTira), suyo = van.find((r) => r.quien === x.quien);
        expect(suyo?.donde, `ronda ${s}`).toBe("pies");
        expect(suyo?.alfa).toBeGreaterThan(0.9);
      }
      const t = (d.tiros.at(-1)?.tTira ?? 0) - 0.05, dueno = d.finalistas.find((i) => estanciaDe(d, i, t).ahora.donde === "hoyo");
      expect(a(t).find((r) => r.quien === dueno)?.alfa).toBeGreaterThan(0.9);
    }
  });

  it("también quienes esperan, en cualquier pantalla, y quien se fue lo pierde un segundo después", () => {
    for (const parada of [true, false]) {
      const { d, a } = en(12, 1, 4, parada), primero = d.tiros.find((x) => x.seVa >= 0), t = (primero?.t ?? 0) + 0.2 * d.E;
      expect(a(1.5 * d.E)).toHaveLength(12);
      for (const i of d.finalistas) if (estanciaDe(d, i, t).ahora.donde === "banco") expect(a(t).some((r) => r.quien === i)).toBe(true);
      const seFue = primero?.seVa ?? -1, sale = salidaDe(d, seFue) ?? 0;
      expect(a(sale + 0.9 * d.E).some((r) => r.quien === seFue)).toBe(true);
      expect(a(sale + 1.6 * d.E).some((r) => r.quien === seFue)).toBe(false);
    }
  });

  it("mientras tiran los grupos nadie lleva el suyo encima: van en el cielo", () => {
    const { d, a } = en(60, 1, 1);
    for (const y of d.tandas) expect(a(y.t)).toEqual([]);
    expect(a(d.tTroya).length).toBeGreaterThan(6);
  });

  it("en una pantalla parada cada quien lleva el suyo debajo de la cara, y el de quien va ganando no va a sus pies: ahí tapaba el hoyo", () => {
    const { d } = en(12, 1, 2), primero = d.tiros.find((x) => !x.practica) as (typeof d.tiros)[number], t = primero.t + 0.9 * d.E, suyo = (parada: boolean): string | undefined => rotulosDe(d, t, new Set(), parada).find((r) => r.quien === primero.quien)?.donde;
    expect(suyo(true)).toBe("pecho");
    expect(suyo(false)).toBe("pies");
    const del = rotulosDe(d, 1.5 * d.E, new Set([0, 1, 2]), true);
    expect(del).toHaveLength(12);
    for (const r of del) if (estanciaDe(d, r.quien, 1.5 * d.E).ahora.donde === "banco") expect(r.donde).toBe("pecho");
  });

  it("no depende de quién gana, hasta que una cae", () => {
    for (const m of [1, 3]) for (const s of [1, 2, 3, 4]) {
      const { d, a } = en(12, m, s), otro = { ...d, ganador: d.rival, ganadores: [d.rival, ...d.ganadores.slice(1)], final: { ...d.final, pierde: d.ganador } }, sentados = new Set(d.finalistas.slice(0, 6));
      for (let t = 0; t < d.final.tCae; t += 0.1) expect(rotulosDe(otro, t, sentados, false)).toEqual(a(t));
    }
  });

  it("si dos se pisan queda el que cuenta lo que pasa: primero quien tira, después quien va ganando", () => {
    const { d, a } = en(12, 1, 2), x = d.tiros.filter((y) => !y.practica && y.seVa >= 0)[3], t = x?.tTira ?? 0, orden = antesVa(d, t);
    const van = a(t).map((r) => ({ quien: r.quien, va: orden(r) })).sort((p, q) => p.va - q.va);
    expect(van[0]?.quien).toBe(x?.quien);
    expect(van[1]?.va).toBe(1);
  });
});

describe("el nombre de quien ganó, con varios premios", () => {
  it("aparece una sola vez, con su dueño ya adelante: ni parpadea ni vuelve", () => {
    for (const [premios, n] of [[2, 12], [6, 12], [10, 60], [11, 12]] as const) {
      const golpes = golpesDePremios(premios, n).en;
      for (let lugar = 1; lugar < premios; lugar++) {
        const suyo = golpes[lugar] as number;
        expect(nombreAdelante(lugar, suyo - 0.01, golpes)).toBeNull();
        let antes = 0;
        for (let real = suyo; real < 5; real += 1 / 60) {
          const alfa = nombreAdelante(lugar, real, golpes) as number;
          expect(alfa).toBeGreaterThanOrEqual(antes);
          antes = alfa;
        }
        expect(antes).toBe(1);
      }
      expect(nombreAdelante(0, 9, golpes)).toBeNull();
    }
  });

  it("encima de quien ya ganó, o justo a sus pies, un nombre se lee como si fuera el suyo: ahí no va", () => {
    const cayo = [{ x: 200, y: 200, alto: 100 }], caja = (x: number, y: number) => ({ x0: x - 40, x1: x + 40, y0: y - 12, y1: y + 12 });
    for (const [x, y] of [[200, 230], [150, 290], [210, 318]] as const) expect(pareceDeOtro(caja(x, y), cayo, 5)).toBe(true);
    for (const [x, y] of [[280, 250], [200, 350], [200, 180]] as const) expect(pareceDeOtro(caja(x, y), cayo, 5)).toBe(false);
    expect(pareceDeOtro(caja(200, 230), [], 5)).toBe(false);
  });

  it("cuánto tapa una caja a una cara", () => {
    const cara = caraDe({ x: 100, y: 0, alto: 100 });
    expect(masTapada(cara, [cara])).toBe(1);
    expect(masTapada({ x0: 200, x1: 260, y0: 0, y1: 20 }, [cara])).toBe(0);
  });
});

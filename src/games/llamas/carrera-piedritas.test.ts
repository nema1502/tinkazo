import { describe, expect, it, vi } from "vitest";
import { TAM3D, ZC } from "./carrera-3d-mapa";
import { cajaDePatas, medidasSalto, patasSobre, PIEDRITA_ALTO, SALTO_AIRE } from "./carrera-piedritas";
import { armar } from "./carrera-piedritas-prueba";
import { ctxDe } from "./carrera-prueba";
import { planCarrera } from "./carrera-show";

/**
 * La piedrita que se salta: cada llama del grupo que llega a la piedrita de su fila la salta una vez, de 0,5 a 0,7 s en el aire (M6), con
 * las patas por encima de la piedra todo el cruce; nadie más la pisa; y todo sale igual llamado directo, cuadro a cuadro o saltando.
 * El tropiezo va aparte, para que corra a la vez: `carrera-tropiezo.test.ts`.
 */

vi.setConfig({ testTimeout: 180_000 });

describe("la piedrita que se salta", () => {
  it("con 18 personas en 1366x768: cada llama de la fila que llega a su piedrita la salta una vez, con las patas por encima, y en el aire de 0,5 a 0,7 s en la mediana", () => {
    let saltos = 0, conPiedritas = 0;
    const aires: number[] = [];
    for (let semilla = 1; semilla <= 8; semilla++) {
      const d = planCarrera(ctxDe(18, semilla)).datos;
      const { tr, piedritas } = armar(d, 1366, 768);
      if (!piedritas.length) continue;
      conPiedritas++;
      for (const r of piedritas) {
        expect(r.alto).toBeCloseTo(PIEDRITA_ALTO * 100 * (tr.posicion(d.gente[0] as number, d.tSalida).esc * TAM3D), 6);
        for (const p of d.gente) {
          if (tr.filaDe(p) !== r.fila) continue;
          // Las horas en que sus patas están sobre la piedrita, y las del brinco.
          let enAire = 0, brincos = 0, antes = false, toco = 0, cruza = false;
          for (let t = d.tSalida; t < d.tAbre; t += 1 / 120) {
            const pos = tr.posicion(p, t);
            const alza = pos.alza ?? 0;
            const sobre = Math.abs(pos.x - r.x) < 3 * medidasSalto(pos.esc, r.a).largo && alza > 0;
            if (sobre) enAire += 1 / 120;
            if (sobre && !antes) brincos++;
            antes = sobre;
            if (patasSobre(cajaDePatas(pos.x, pos.y, pos.esc), r)) {
              cruza = true;
              if (alza < r.alto) toco++;
            }
          }
          if (!cruza) continue;
          saltos++;
          expect(toco, `semilla ${semilla}, llama ${p}: patas sobre la piedrita sin estar por encima`).toBe(0);
          expect(brincos, `semilla ${semilla}, llama ${p}`).toBe(1);
          // El brinco es función del lugar: la que va más despacio que el grupo (porque se queda atrás) pasa más tiempo en el aire.
          expect(enAire, `semilla ${semilla}, llama ${p}: segundos en el aire`).toBeGreaterThanOrEqual(0.4);
          expect(enAire, `semilla ${semilla}, llama ${p}: segundos en el aire`).toBeLessThanOrEqual(0.95);
          aires.push(enAire);
        }
      }
    }
    expect(conPiedritas).toBeGreaterThan(0);
    expect(saltos).toBeGreaterThan(20);
    // M6 de la dirección: de 0,5 a 0,7 s en el aire, en la mediana de todos los brincos.
    const mediana = [...aires].sort((a, b) => a - b)[Math.floor(aires.length / 2)] as number;
    expect(mediana).toBeGreaterThanOrEqual(SALTO_AIRE[0] + 0.05);
    expect(mediana).toBeLessThanOrEqual(SALTO_AIRE[1] - 0.05);
  });

  for (const [W, H] of [[1366, 768], [1920, 1080], [844, 390], [390, 844]] as const) {
    it(`en ${W}x${H}, con 18 y 30: nadie pisa una piedrita sin estar por encima, en ningún cuadro`, () => {
      for (const n of [18, 30]) {
        for (let semilla = 1; semilla <= 6; semilla++) {
          const d = planCarrera(ctxDe(n, semilla)).datos;
          const { tr, piedritas } = armar(d, W, H);
          for (let t = d.tSalida; t < d.tAbre; t += 1 / 60) {
            for (const p of new Set([...d.gente, ...d.lanes])) {
              const pos = tr.posicion(p, t);
              for (const r of piedritas) {
                if ((pos.alza ?? 0) >= r.alto) continue;
                expect(patasSobre(cajaDePatas(pos.x, pos.y, pos.esc), r), `${n} personas, semilla ${semilla}, llama ${p} a los ${t.toFixed(2)} s`).toBe(false);
              }
            }
          }
        }
      }
    });
  }

  it("la siembra es pura: la misma entrada da la misma lista, una por fila y tramo de piedras, en el medio de la fila", () => {
    const d = planCarrera(ctxDe(18, 3)).datos;
    const a = armar(d, 1366, 768), b = armar(d, 1366, 768);
    expect(a.candidatas).toEqual(b.candidatas);
    expect(a.piedritas).toEqual(b.piedritas);
    const tramos = d.tramos.filter((t) => t.terreno === "piedras").length;
    const filas = new Set(a.candidatas.map((r) => r.fila));
    if (tramos) expect(a.candidatas.length).toBe(tramos * filas.size);
    // Más piedritas que las que se tiran: casi todas quedan.
    expect(a.piedritas.length).toBeGreaterThanOrEqual(a.candidatas.length - 2);
  });

  it("en un celular parado el brinco duraría demasiado: ese tramo no lleva piedritas", () => {
    let alguna = 0;
    for (let semilla = 1; semilla <= 6; semilla++) alguna += armar(planCarrera(ctxDe(18, semilla)).datos, 390, 844).candidatas.length;
    expect(alguna).toBe(0);
  });

  for (const [W, H] of [[390, 844], [1366, 768]] as const) {
    it(`en ${W}x${H}: ninguna llama queda dentro de una roca ni de una mata en toda la carrera, también la que cruza el pedregal después de abrirse la recta`, () => {
      const toques: string[] = [];
      for (const n of [18, 30]) {
        for (let semilla = 1; semilla <= 8; semilla++) {
          const d = planCarrera(ctxDe(n, semilla)).datos;
          const { tr, rocas } = armar(d, W, H);
          if (!rocas.length) continue;
          for (let t = d.tSalida; t < Math.min(d.tCrown, d.tAbre + 10); t += 1 / 30) {
            for (const p of new Set([...d.gente, ...d.lanes])) {
              const pos = tr.posicion(p, t);
              const k = pos.esc * TAM3D;
              const x0 = pos.x - 36 * k, x1 = pos.x + 38 * k, y0 = pos.y - (13 * k) / ZC, y1 = pos.y + (13 * k) / ZC;
              for (const r of rocas) {
                if (r.x + r.a < x0 || r.x - r.a > x1) continue;
                const px = Math.max(x0, Math.min(r.x, x1)), py = Math.max(y0, Math.min(r.y, y1));
                if (((px - r.x) / r.a) ** 2 + ((py - r.y) / r.b) ** 2 < 1) toques.push(`${n} personas, semilla ${semilla}: la llama ${p} en una ${r.tipo} a los ${t.toFixed(2)} s (la recta se abre a los ${d.tAbre.toFixed(2)})`);
              }
            }
          }
        }
      }
      expect(toques.slice(0, 6), `${toques.length} cuadros`).toEqual([]);
    });
  }
});

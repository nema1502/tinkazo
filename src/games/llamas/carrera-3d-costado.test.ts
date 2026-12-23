import { describe, expect, it } from "vitest";
import { RANGOS } from "../../ui/recomendar";
import { COSTADO, alCostadoDeLaMeta, alCostadoDelPorton, ocupa } from "./carrera-3d-costado";
import { ZC, escala3D, type Geometria3D } from "./carrera-3d-mapa";
import { PANTALLAS_SOLIDOS } from "./carrera-caminata-datos";

/** Todos los que se quedan tienen su lugar al costado, sin encimarse con nadie y afuera de la pista. */

const mundo = (w: number, h: number, u: number): Geometria3D => ({
  w, h, u, F0: 0, Xs: 1000 * u, metaX: 1000 * u + 2 * w, gateX: (h > w ? -0.82 : -0.31) * w, y0: 100 * u, y1: 500 * u, carY0: 100 * u, carY1: 500 * u, carN: 8, zonas: [], pasoPostes: 100, conPorton: true, conPortonesRecta: true, tAbre: 9, corral: 900,
  rotuloMeta: "", rotuloSalida: "", vallas: [], rocas: [], bordeCorral: { arriba: 80 * u, abajo: 520 * u }, bordeMeta: { arriba: 80 * u, abajo: 520 * u }, bordePista: { arriba: 80 * u, abajo: 520 * u }, altoLlama: 130 * u,
});

describe("el costado", () => {
  it("de 1 a 200 personas, cada una tiene su lugar y ninguno pisa la pista ni el del vecino", () => {
    for (const [nombre, P] of PANTALLAS_SOLIDOS) for (const n of [1, 4, 12, 40, 60, 120, 200]) {
      const g = mundo(P.w, P.h, P.u), s = escala3D(P.u), zTop = 80 * P.u * s * ZC, zBot = 520 * P.u * s * ZC;
      for (const a of [alCostadoDelPorton(g, zTop, n), alCostadoDeLaMeta(g, zTop, n)]) {
        const que = `${nombre}, ${n} personas`;
        expect(a, que).not.toBeNull();
        const l = a!.lugares.slice(0, n);
        expect(l.length, que).toBe(n);
        for (const [i, p] of l.entries()) {
          expect(p.z + p.hondo / 2 < zTop || p.z - p.hondo / 2 > zBot, `${que}: el ${i} cae en la pista`).toBe(true);
          for (const q of l.slice(0, i)) expect(Math.abs(p.x - q.x) >= p.ancho - 1e-9 || Math.abs(p.z - q.z) >= p.hondo - 1e-9, `${que}: dos encimados`).toBe(true);
          expect(ocupa(a!, p.x, p.z)).toBe(true);
        }
      }
    }
  });

  it("entran todos los que admite la carrera", () => {
    expect(COSTADO).toBeGreaterThanOrEqual(RANGOS.race?.maximo ?? Infinity);
  });

  it("sin nadie que se quede, no hay andenes", () => {
    const g = mundo(1366, 768, 1);
    expect(alCostadoDelPorton(g, 0, 0)).toBeNull();
    expect(alCostadoDeLaMeta(g, 0, 0)).toBeNull();
  });
});

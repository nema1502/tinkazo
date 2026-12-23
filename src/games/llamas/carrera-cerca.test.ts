import { describe, expect, it } from "vitest";
import { ZC, escala3D } from "./carrera-3d-mapa";
import { enTanda } from "./carrera-caminata";
import { PANTALLAS_SOLIDOS, geometriaDe } from "./carrera-caminata-datos";
import type { Pantalla } from "./carrera-forma";
import { ctxDe } from "./carrera-prueba";
import { planCarrera, type Datos } from "./carrera-show";
import { AIRE_DEL_BORDE, bordesDeLaRecta, cercaDelCorral, medioAncho3D, type Bordes } from "./carrera-subfilas";
import type { Tanda } from "./carrera-tandas";

/**
 * Nadie corre con la cerca atravesada. La del corral iba a una distancia fija del borde de la pista, sin mirar cuánto mide el cuerpo: en todas
 * las carreras la fila de abajo salía con los largueros cruzados en la panza. Acá se recorre a cada una, cuadro por cuadro, mientras está atrás
 * de la línea de salida, y se mira que su cuerpo entero quede del lado de adentro.
 */

/** La cerca, con la misma función que la escena (`geometria3D` en `carrera.ts`). */
const cercaDe = (d: Datos, P: Pantalla, g: ReturnType<typeof geometriaDe>): Bordes =>
  cercaDelCorral({ grupo: g.forma, corre: Math.max(g.tr.delta(), g.tr.apertura()), tanda: d.tandas.length ? g.ub.formaArena : null, carr: g.carr, Xs: g.F0 + d.distAbre * P.w, u: P.u });

/** Lo que tiene que quedar entre un cuerpo y el medio de la cerca, en unidades `u`: el medio poste (0,12 del mundo 3D) y un poco de aire. */
const MEDIO_POSTE = 0.12 / (escala3D(1) * ZC);
const LIBRE = MEDIO_POSTE + 1.5;

/** Lo menos que queda entre un cuerpo y el medio de la cerca, atrás de la salida, en unidades `u`. */
function lugarQueQueda(d: Datos, P: Pantalla): { arriba: number; abajo: number; enTandas: number; enElGrupo: number } {
  const g = geometriaDe(d, P), cerca = cercaDe(d, P, g);
  const queda = { arriba: Infinity, abajo: Infinity, enTandas: 0, enElGrupo: 0 };
  /** `cual`: qué parte de la largada se está mirando, para que la prueba no dé verde sin haber mirado a nadie. */
  const mirar = (c: { x: number; y: number; esc: number } | null, cual: "enTandas" | "enElGrupo"): void => {
    if (!c || c.x > 0) return;
    queda[cual]++;
    const m = medioAncho3D(c.esc);
    queda.arriba = Math.min(queda.arriba, (c.y - m - cerca.arriba) / P.u);
    queda.abajo = Math.min(queda.abajo, (cerca.abajo - c.y - m) / P.u);
  };
  d.tandas.forEach((h: Tanda, i) => {
    for (let t = Math.max(0, h.t0 - 4); t < d.tSalida; t += 0.1) for (const p of h.miembros) {
      const e = enTanda(h, p, t, g.ub.formaArena, g.ub.arenaX, g.cam, d.tandas[i - 1], i === d.tandas.length - 1);
      mirar(e.que === "oculta" ? null : e, "enTandas");
    }
  });
  // Desde un segundo antes de la salida (paradas en el corral) hasta que la última la cruzó, también las que largan derecho a sus carriles.
  for (let t = d.tSalida - 1; t < d.tSalida + 14; t += 0.1) for (const persona of d.gente) {
    const c = g.tr.posicion(persona, t);
    mirar(c.visible ? c : null, "enElGrupo");
  }
  return queda;
}

describe("la cerca del corral", () => {
  for (const [nombre, P] of PANTALLAS_SOLIDOS) {
    it(`${nombre}: ninguna llama la toca, de 2 a 200 personas`, () => {
      const peor: { n: number; s: number; arriba: number; abajo: number }[] = [];
      for (const n of [2, 3, 5, 8, 12, 18, 24, 30, 34, 60, 120, 200]) for (const s of [1, 2, 3]) {
        const d = planCarrera(ctxDe(n, s)).datos, q = lugarQueQueda(d, P);
        expect(q.enElGrupo, `con ${n} se miró a todo el grupo`).toBeGreaterThanOrEqual(d.gente.length);
        if (d.tandas.length) expect(q.enTandas, `con ${n} se miraron las tandas`).toBeGreaterThanOrEqual(n);
        if (q.arriba < LIBRE || q.abajo < LIBRE) peor.push({ n, s, arriba: Math.round(q.arriba), abajo: Math.round(q.abajo) });
      }
      expect(peor).toEqual([]);
    });
  }

  it("con la cuenta de antes, la fila de abajo la cruzaba", () => {
    const P = PANTALLAS_SOLIDOS[0]?.[1] as Pantalla, d = planCarrera(ctxDe(12, 1)).datos, g = geometriaDe(d, P);
    const ultima = g.forma.yPie(g.forma.filas - 1) + g.tr.delta() + medioAncho3D(g.forma.esc);
    expect(ultima).toBeGreaterThan(g.forma.y1 + 8 * P.u);
    expect(cercaDe(d, P, g).abajo).toBeGreaterThanOrEqual(ultima + AIRE_DEL_BORDE * P.u - 1e-6);
  });
});

describe("los postes de la meta", () => {
  it("quedan afuera de la primera y de la última de la final, en todas las pantallas", () => {
    for (const [, P] of PANTALLAS_SOLIDOS) for (const n of [2, 5, 8, 18, 60]) {
      const d = planCarrera(ctxDe(n, 1)).datos, g = geometriaDe(d, P), c = g.carr, m = medioAncho3D(c.esc);
      const b = bordesDeLaRecta(c, g.forma, P.u);
      expect(c.yPie(0) - m - b.arriba).toBeGreaterThanOrEqual(AIRE_DEL_BORDE * P.u - 1e-6);
      expect(b.abajo - c.yPie(c.n - 1) - m).toBeGreaterThanOrEqual(AIRE_DEL_BORDE * P.u - 1e-6);
    }
  });
});

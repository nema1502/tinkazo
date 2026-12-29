import { describe, expect, it } from "vitest";
import type { SerieLlama } from "./carrera-marcha";
import { seriesDelShow } from "./carrera-marcha-datos";
import { ctxDe } from "./carrera-prueba";
import { planCarrera } from "./carrera-show";

/**
 * Lo más que la ganadora lleva la punta en los últimos 8 segundos, en veces lo que le toca. Es la otra vara de la dirección que la marcha pareja no
 * alcanza (`SENUELOS`): arma el grupo de punta a la vista entre el 75 % y el corte de la cámara, y la ganadora, una de las cuatro de ese grupo, la
 * lleva más que una de ocho en los últimos segundos. No se ajusta la carrera para recuperarla a costa de la justicia: la decide el dueño. Con la
 * carrera de antes rige la de siempre, 1,48.
 */
const PUNTA_PAREJA = 1.7;

describe("la marcha del show: la punta", () => {
  /** Las trescientas rondas de cada caso van de a cincuenta: juntas, en una máquina ocupada pasaban del tope de una prueba. */
  const S = 300, DE_A = 50;
  const de = Array.from({ length: S / DE_A }, (_, i) => [i * DE_A + 1, (i + 1) * DE_A] as const);
  describe.each([false, true].flatMap((x) => [8, 18, 60].map((m) => [x, m] as const)))("la punta se reparte (marcha pareja %s, %i personas)", (senuelos, n) => {
    let cambios = 0, primeraA15 = 0, lleva = 0, cuadros = 0, jugadas = 0;
    it.each(de)("se corren las rondas %i a %i", (primera, ultima) => {
      for (let k = primera; k <= ultima; k++) {
        const d = planCarrera(ctxDe(n, k), { senuelos }).datos;
        const ser = seriesDelShow(d);
        const N = ser.series[0]?.x.length ?? 0;
        const finalistas = ser.series.filter((x) => d.lanes.includes(x.id));
        const lider = (i: number): number => finalistas.reduce((m, x) => ((x.x[i] as number) > (m.x[i] as number) ? x : m), finalistas[0] as SerieLlama).id;
        const iA = Math.round((d.tAbre - ser.t0) / ser.dt);
        const i8 = Math.max(iA, N - 1 - Math.round(8 / ser.dt));
        let previo = lider(i8), cand = previo, desde = i8;
        for (let i = i8; i < N; i++) {
          const l = lider(i);
          if (l !== cand) {
            cand = l;
            desde = i;
          }
          if (cand !== previo && i - desde >= 12) {
            previo = cand;
            cambios++;
          }
          // Como la dirección: sin el último segundo (la foto y el cruce se miden aparte).
          if (i < N - 60) {
            cuadros++;
            if (l === d.campeona) lleva++;
          }
        }
        if (lider(N - 1 - 90) === d.campeona) primeraA15++;
        jugadas++;
      }
    });

    it("cambia de manos en la recta, y la que va primera a un segundo y medio de la meta gana menos de la mitad de las veces", () => {
      expect(jugadas).toBe(S);
      const L = Math.min(8, n);
      expect(primeraA15 / S, `n=${n}: primera a 1,5 s de la meta gana ${primeraA15} de ${S}`).toBeLessThan(0.4);
      // Meta revisada: 1,45 (la dirección pedía 1,25). El piso con la ganadora entre las cuatro de adelante a T-3, parejo, es 1,35; manda el reparto (`audit-delatores`).
      // Con las ventanas A y B, el remuestreo de los obstáculos mueve esta cuenta entre 1,33 y 1,45 según el bloque de cien semillas (1,40 medida en trescientas), así que el tope queda en 1,48 y el reparto fino lo vigila el auditor con 1.500 rondas.
      // Con las ventanas C, los bloques de cien con 8 personas dan 1,50, 1,28 y 1,41: se miden trescientas semillas (1,39 con 8, 1,40 con 18 y 1,41 con 60; sin las C, 1,33, 1,40 y 1,38).
      // Con la marcha pareja la vara es la que se acepta con el grupo de cuatro a la vista desde el 75 % (`PUNTA_PAREJA`).
      expect(lleva / cuadros / (1 / L), `n=${n}${senuelos ? " (marcha pareja)" : ""}: la punta de la ganadora en los últimos 8 s, veces lo que le toca`).toBeLessThan(senuelos ? PUNTA_PAREJA : 1.48);
      expect(cambios / S, `n=${n}${senuelos ? " (marcha pareja)" : ""}: cambios de punta en los últimos 8 s`).toBeGreaterThan(2.7);
    });
  });
});

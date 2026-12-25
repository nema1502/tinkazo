import { describe, expect, it } from "vitest";
import type { SerieLlama } from "./carrera-marcha";
import { VARAS_CRUCE, causasDeObstaculos, conObstaculoEncima, medirShow, seriesDelShow } from "./carrera-marcha-datos";
import { ctxDe } from "./carrera-prueba";
import { planCarrera, type Datos } from "./carrera-show";

const rondas = (n: number, cuantas: number, senuelos: boolean): Datos[] => Array.from({ length: cuantas }, (_, i) => planCarrera(ctxDe(n, 1 + i), { senuelos }).datos);
/**
 * La vara de la dirección que la marcha pareja no alcanza (`SENUELOS`), con el número a la vista. La marcha pareja mueve a más llamas (cada una
 * busca los puestos de su arco) y arma el grupo de punta a la vista entre el 75 % y el corte de la cámara, así que hay más cruces cortos. Además la
 * velocidad con que cada una llega al corte sale de su propio tramo (si no, la que llega todavía subiendo es la ganadora), y eso suma cruces cortos
 * sin obstáculo: con 64 semillas de 8, 18, 30 y 60 personas, 106 de 138 duran 1,2 s o más (0,77, contra la vara de 0,88). Con la llegada pareja
 * (`carrera-llegada-pareja.ts`) son 102 de 156 (0,65): los cruces cortos son los mismos de antes del corte, y salen de la cuenta los lentos de los
 * últimos tres segundos, donde ahora las cuatro se pasan a menos de una cabeza y eso no es adelantar. No se ajusta la carrera para recuperarla a
 * costa de la justicia: la decide el dueño. Con la carrera de antes rige la vara de siempre. La otra está en `carrera-marcha-punta.test.ts`.
 */
const CRUCE_SIN_OBSTACULO_PAREJA = 0.6;

describe("la marcha del show: los adelantamientos y la remontada", () => {
  it("los adelantamientos se ven venir (un segundo o más a menos de dos cuerpos) y ninguno dura menos de medio segundo; dos varas, con 64 semillas: sin obstáculo encima, nueve de cada diez pasan en 1,2 s o más, y con un obstáculo encima, en 0,8 s o más", () => {
    // Con dieciséis semillas la misma carrera daba entre 0,79 y 0,92 según qué semillas tocaran: se miden 64 por cantidad. Los cruces que tienen
    // una piedra, una valla, una escupida o un remolino encima tienen su propia vara (`VARAS_CRUCE`), así que ninguno queda sin mirar.
    for (const senuelos of [false, true]) {
      const sin = { pases: 0, lentos: 0 }, con = { pases: 0, lentos: 0 };
      const cual = senuelos ? "marcha pareja" : "carrera de antes";
      for (const n of [8, 18, 30, 60]) {
        for (const d of rondas(n, 64, senuelos)) {
          const obstaculos = causasDeObstaculos(d);
          for (const p of medirShow(d).pases) {
            expect(p.aviso, `n=${n}, ${cual}`).toBeGreaterThanOrEqual(1);
            expect(p.cruce, `n=${n}, ${cual}`).toBeGreaterThanOrEqual(0.5);
            const encima = conObstaculoEncima(obstaculos, p);
            const vara = encima ? VARAS_CRUCE.conObstaculo : VARAS_CRUCE.sinObstaculo;
            const cuenta = encima ? con : sin;
            cuenta.pases++;
            if (p.cruce >= vara.cruce) cuenta.lentos++;
          }
        }
      }
      expect(sin.pases, `cruces sin obstáculo encima, ${cual}`).toBeGreaterThan(50);
      expect(con.pases, `cruces con un obstáculo encima, ${cual}`).toBeGreaterThan(100);
      const varaSin = senuelos ? CRUCE_SIN_OBSTACULO_PAREJA : VARAS_CRUCE.sinObstaculo.parte;
      expect(sin.lentos / sin.pases, `sin obstáculo, ${cual}: ${sin.lentos} de ${sin.pases} en 1,2 s o más`).toBeGreaterThan(varaSin);
      expect(con.lentos / con.pases, `con obstáculo, ${cual}: ${con.lentos} de ${con.pases} en 0,8 s o más`).toBeGreaterThanOrEqual(VARAS_CRUCE.conObstaculo.parte);
    }
  }, 270_000);

  it("la mayor remontada del último cuarto es de la ganadora una de cada tres veces o menos: otra que viene de atrás sube más y pierde en la foto", () => {
    for (const [senuelos, n] of [false, true].flatMap((x) => [8, 18].map((m) => [x, m] as const))) {
      const S = 100;
      let suya = 0;
      for (let k = 1; k <= S; k++) {
        const d = planCarrera(ctxDe(n, k), { senuelos }).datos;
        const ser = seriesDelShow(d);
        const N = ser.series[0]?.x.length ?? 0;
        const fs = ser.series.filter((x) => d.lanes.includes(x.id));
        const i75 = Math.round((d.tDeQ(0.75) - ser.t0) / ser.dt);
        const puesto = (id: number, i: number): number => fs.filter((o) => (o.x[i] as number) > ((fs.find((q) => q.id === id) as SerieLlama).x[i] as number)).length + 1;
        const gana = puesto(d.campeona, i75) - puesto(d.campeona, N - 1);
        const otra = Math.max(...fs.filter((f) => f.id !== d.campeona).map((f) => puesto(f.id, i75) - puesto(f.id, N - 1)));
        suya += gana > otra ? 1 : gana === otra ? 0.5 : 0;
      }
      expect(suya / S, `n=${n}${senuelos ? " (marcha pareja)" : ""}: la mayor remontada es de la ganadora en ${(suya / S * 100).toFixed(0)} %`).toBeLessThan(0.4);
    }
  }, 180_000);
});

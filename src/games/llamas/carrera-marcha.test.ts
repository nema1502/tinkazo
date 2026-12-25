import { describe, expect, it } from "vitest";
import { AVISO, TOPES, medirMarcha, type Causa, type SerieLlama } from "./carrera-marcha";
import { causasDeObstaculos, medirShow, seriesDelShow } from "./carrera-marcha-datos";
import { ctxDe } from "./carrera-prueba";
import { planCarrera, type Datos } from "./carrera-show";

/**
 * La marcha: nadie salta de un lugar a otro. Se simula el show entero sin navegador (el grupo y la recta, tal como los reciben el 2D y el 3D)
 * y se mide cuadro a cuadro, a 60 por segundo, con dieciséis semillas por cantidad de personas. Los topes salen de la dirección de la carrera (M1 a M5).
 * Lo que pide cientos de carreras va aparte, para que corra a la vez: los adelantamientos y la remontada (`carrera-marcha-pases.test.ts`) y la
 * punta (`carrera-marcha-punta.test.ts`).
 */
const TAMANOS = [8, 9, 12, 18, 30, 60, 100, 200];
const SEMILLAS = 16;
const rondas = (n: number): Datos[] => Array.from({ length: SEMILLAS }, (_, i) => planCarrera(ctxDe(n, 1 + i)).datos);

describe("la medida de la marcha", () => {
  const corre = new Uint8Array(600).fill(1);
  const dt = 1 / 60;
  const serie = (f: (i: number) => number): SerieLlama => ({ id: 0, x: Float64Array.from({ length: 600 }, (_, i) => f(i)), corre });

  it("un salto de lugar pasa el tope por cuadro y por aceleración; una rampa suave no", () => {
    const salto = medirMarcha([serie((i) => (i > 300 ? 1.5 : 0))], 0, dt);
    expect(salto.pasoMax).toBeGreaterThan(TOPES.cuadro * 10);
    expect(salto.sinCausa.length).toBeGreaterThan(0);
    // Arranca de a poco (0,9 cuerpos por segundo cada segundo), corre a 0,9 y frena de a poco: nada pasa de los topes.
    const rampa = medirMarcha([serie((i) => {
      const t = i * dt;
      return t < 1 ? 0.45 * t * t : t < 5 ? 0.45 + 0.9 * (t - 1) : t < 6 ? 4.05 + 0.9 * (t - 5) - 0.45 * (t - 5) ** 2 : 4.5;
    })], 0, dt);
    expect(rampa.sinCausa).toEqual([]);
    expect(rampa.pasoMax).toBeLessThan(TOPES.cuadro);
  });

  it("lo que pasa del tope de velocidad pero tiene una causa a la vista no es un exceso; sin la causa, sí", () => {
    // Un cuerpo y 0,3 por segundo durante dos segundos, y quieta.
    const f = (i: number): number => (Math.min(Math.max(i, 120), 240) - 120) * dt * 1.3;
    const causa: Causa = { tipo: "pique", quienes: [0], aviso: 0, desde: 1, hasta: 5 };
    const con = medirMarcha([serie(f)], 0, dt, [causa]);
    const sin = medirMarcha([serie(f)], 0, dt, []);
    expect(sin.sinCausa.filter((e) => e.tipo === "velocidad").length).toBeGreaterThan(0);
    expect(con.sinCausa.filter((e) => e.tipo === "velocidad")).toEqual([]);
  });

  it("un adelantamiento se mide desde que viene a menos de dos cuerpos hasta que pasa medio cuerpo, y las que se rozan sin separarse no cuentan", () => {
    // A viene 3 cuerpos atrás y los pasa de a 0,3 cuerpos por segundo: cruza en 10 s, el cruce dura unos tres segundos.
    const a: SerieLlama = { id: 1, x: Float64Array.from({ length: 1200 }, (_, i) => -3 + 0.3 * i * dt), corre: new Uint8Array(1200).fill(1) };
    const b: SerieLlama = { id: 2, x: new Float64Array(1200), corre: new Uint8Array(1200).fill(1) };
    const m = medirMarcha([a, b], 0, dt);
    expect(m.pases).toHaveLength(1);
    expect(m.pases[0]?.pasa).toBe(1);
    // Se mira cuatro segundos hacia atrás: viene a menos de dos cuerpos desde mucho antes.
    expect(m.pases[0]?.aviso).toBeGreaterThanOrEqual(3.9);
    expect(m.pases[0]?.cruce).toBeGreaterThan(2.5);
    // Dos que van a la par, rozándose, no se adelantan.
    const c: SerieLlama = { id: 3, x: Float64Array.from({ length: 1200 }, (_, i) => 0.1 * Math.sin(i * dt)), corre: new Uint8Array(1200).fill(1) };
    expect(medirMarcha([c, b], 0, dt).pases).toEqual([]);
  });
});

describe("la marcha del show: sin saltos, con causas a la vista", () => {
  for (const n of TAMANOS) {
    it(`con ${n} personas, ${SEMILLAS} semillas: ninguna llama pasa el tope por cuadro (0,03 cuerpos), de velocidad (1 cuerpo por segundo; 1,5 con causa) ni de aceleración (1,2)`, () => {
      // Sin excepción: las capas de la recta (la marcha y los obstáculos) se suman bajo un tope común (`carrera-tope.ts`), así que dos efectos que caen casi a la vez
      // en la misma llama ya no pasan de 1,2.
      for (const [i, d] of rondas(n).entries()) {
        const m = medirShow(d);
        expect(m.sinCausa.slice(0, 3).map((e) => `${e.tipo} ${e.valor.toFixed(2)} a los ${(e.t - d.tSalida).toFixed(1)} s`), `semilla ${i + 1}`).toEqual([]);
        expect(m.acelMax, `semilla ${i + 1}`).toBeLessThanOrEqual(TOPES.aceleracion * TOPES.tolerancia);
        expect(m.pasoMax, `semilla ${i + 1}`).toBeLessThanOrEqual(TOPES.cuadro * TOPES.tolerancia);
        expect(m.velMax, `semilla ${i + 1}`).toBeLessThanOrEqual(TOPES.pique * TOPES.tolerancia);
        // Los segundos seguidos por encima del tope general son un pique de dos segundos y medio como mucho.
        expect(m.piqueMax, `semilla ${i + 1}`).toBeLessThanOrEqual(TOPES.piqueDura);
      }
    });
  }

  it("todo salto por encima del tope general tiene una causa registrada en el guion, y cada causa se anuncia al menos 0,3 s antes", () => {
    let porEncima = 0, causas = 0;
    for (const n of [8, 18, 60]) {
      for (const d of rondas(n)) {
        const m = medirShow(d);
        for (const e of m.excesos.filter((x) => x.tipo !== "aceleracion")) {
          porEncima++;
          expect(e.conCausa, `${e.tipo} ${e.valor.toFixed(2)} de ${e.id}`).toBe(true);
        }
        for (const c of d.causas) {
          causas++;
          expect(c.quienes.length).toBeGreaterThan(0);
          expect(c.desde - c.aviso, `${c.tipo}`).toBeGreaterThanOrEqual(Math.min(AVISO, 0.3) - 1e-9);
          expect(c.hasta).toBeGreaterThan(c.desde);
        }
      }
    }
    expect(causas).toBeGreaterThan(100);
    expect(porEncima).toBeGreaterThanOrEqual(0);
  });

  it("las causas no miran quién gana: la ganadora recibe obstáculos y piques de las otras con la frecuencia que le toca", () => {
    for (const n of [18]) {
      let suyas = 0, esperadas = 0, varianza = 0;
      for (let s = 1; s <= 200; s++) {
        const d = planCarrera(ctxDe(n, s)).datos;
        for (const c of d.causas.filter((x) => x.tipo === "piedra" || x.tipo === "viento")) {
          const p = c.quienes.length / d.lanes.length;
          suyas += c.quienes.includes(d.campeona) ? 1 : 0;
          esperadas += p;
          varianza += p * (1 - p);
        }
      }
      expect(Math.abs(suyas - esperadas), `${suyas} contra ${esperadas.toFixed(1)}`).toBeLessThan(4 * Math.sqrt(varianza));
    }
  }, 90_000);

  it("la escupida de la historia no cuenta como obstáculo: solo las causas que vienen de un obstáculo de la recta", () => {
    let vistas = 0;
    for (const n of [8, 18]) {
      for (const d of rondas(n)) {
        const obstaculos = causasDeObstaculos(d);
        const tipos = new Set(["piedra", "valla", "viento", "escupida"]);
        for (const c of obstaculos) expect(tipos.has(c.tipo)).toBe(true);
        // Cada obstáculo de la recta deja al menos una causa: las vallas una por carril, los demás una.
        const esperadas = (d.final.obstaculos ?? []).reduce((s, o) => s + (o.tipo === "salto" ? o.carriles.length : 1), 0);
        expect(obstaculos.length).toBe(esperadas);
        vistas += esperadas;
      }
    }
    expect(vistas).toBeGreaterThan(20);
  });

  it("la ganadora llega primera, con un margen de entre 0,1 y 0,5 cuerpos, y sin saltos al final: la lleva su velocidad", () => {
    for (const n of [8, 18, 60]) {
      for (const d of rondas(n)) {
        const s = seriesDelShow(d);
        const N = s.series[0]?.x.length ?? 0;
        const finales = s.series.filter((x) => d.lanes.includes(x.id)).map((x) => ({ id: x.id, x: x.x[N - 1] as number }));
        finales.sort((a, b) => b.x - a.x);
        expect(finales[0]?.id, `n=${n}`).toBe(d.campeona);
        const margen = (finales[0]?.x as number) - (finales[1]?.x as number);
        expect(margen, `n=${n}`).toBeGreaterThanOrEqual(0.09);
        expect(margen, `n=${n}`).toBeLessThanOrEqual(0.5);
      }
    }
  });

  it("con 60 y 200 personas el show no pasa de lo prometido, y es el mismo con la misma ronda", () => {
    for (const n of [60, 200]) {
      const a = planCarrera(ctxDe(n, 3)), b = planCarrera(ctxDe(n, 3));
      expect(a.duracion).toBeLessThanOrEqual(90);
      expect(b.duracion).toBe(a.duracion);
      const ma = medirShow(a.datos), mb = medirShow(b.datos);
      expect(mb.velMax).toBe(ma.velMax);
      expect(mb.pases.length).toBe(ma.pases.length);
    }
  });
});

describe("tres segundos antes de la meta: la cámara de la meta corta de frente y la cinta no señala a nadie", () => {
  /** El puesto de la ganadora (1 es la primera) entre los carriles, a `t` segundos de la hora del show. */
  const puestoDe = (d: Datos, t: number): number => {
    const q = d.q(t);
    const w = d.lanes.indexOf(d.campeona);
    return 1 + d.lanes.filter((_, j) => d.final.pos(j, q) > d.final.pos(w, q)).length;
  };

  it("la ganadora es una de las cuatro de adelante a tres segundos de la meta en todas las rondas, con 2 a 200 personas", () => {
    for (const n of [2, 3, 5, 8, 12, 18, 60, 200]) {
      for (let s = 1; s <= 50; s++) {
        const d = planCarrera(ctxDe(n, s)).datos;
        expect(puestoDe(d, d.tCrown - 3), `n=${n} semilla ${s}`).toBeLessThanOrEqual(Math.min(4, d.lanes.length));
      }
    }
  }, 120_000);

  it("y las cuatro de adelante rotan: ningún puesto de los cuatro se lleva más de un 35 % de las ganadoras, y la primera gana tantas veces como la segunda", () => {
    for (const n of [8, 18]) {
      const cuenta = [0, 0, 0, 0];
      const S = 400;
      for (let s = 1; s <= S; s++) {
        const d = planCarrera(ctxDe(n, s)).datos;
        (cuenta[puestoDe(d, d.tCrown - 3) - 1] as number)++;
      }
      for (const [i, c] of cuenta.entries()) expect(c / S, `n=${n}: el puesto ${i + 1} gana ${(100 * c / S).toFixed(0)} %`).toBeLessThan(0.35);
      for (const c of cuenta) expect(c / S).toBeGreaterThan(0.15);
      // La primera y la segunda (lo que mide `audit-delatores`) gana lo mismo, dentro de lo que deja el azar de 400 rondas.
      const [a, b] = cuenta as [number, number, number, number];
      expect(Math.abs(a - b), `${a} contra ${b}`).toBeLessThan(4 * Math.sqrt(a + b));
    }
  }, 330_000);

  it("la cinta lleva la cara de quien va adelante hasta tres segundos antes de la meta y desde ahí no señala a nadie", () => {
    for (const n of [8, 18, 60]) {
      const d = planCarrera(ctxDe(n, 4)).datos;
      expect(d.cursor(d.tSalida)).toBe(1);
      expect(d.cursor(d.tCrown - 3.4)).toBe(1);
      for (let t = d.tCrown - 3; t <= d.tCrown + 2; t += 0.05) expect(d.cursor(t), `n=${n} a ${(d.tCrown - t).toFixed(2)} s de la meta`).toBe(0);
      // Se apaga de a poco, en 0,3 s, y sin subir.
      let previo = 1;
      for (let t = d.tCrown - 3.3; t <= d.tCrown - 3; t += 1 / 60) {
        expect(d.cursor(t)).toBeLessThanOrEqual(previo + 1e-12);
        expect(previo - d.cursor(t)).toBeLessThan(0.1);
        previo = d.cursor(t);
      }
    }
  });
});

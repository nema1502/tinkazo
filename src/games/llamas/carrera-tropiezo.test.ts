import { describe, expect, it, vi } from "vitest";
import { cajaDePatas, elegirTropiezo, paresDelTropiezo, patasSobre, piedritaEn, TROPIEZO_CABEZA, TROPIEZO_PROB, victimaDelTropiezo, type Cruce, type EntradaTropiezo } from "./carrera-piedritas";
import { armar, entradaTropiezo } from "./carrera-piedritas-prueba";
import { ctxDe } from "./carrera-prueba";
import type { Roca } from "./carrera-rocas";
import { planCarrera } from "./carrera-show";

/** El tropiezo: a una llama se le engancha la pata en su piedrita. Sale del plan y de la semilla, sin mirar quién gana. */

vi.setConfig({ testTimeout: 180_000 });

describe("el tropiezo con la piedrita", () => {
  it("el tropiezo: a una se le engancha la pata, la piedrita sale despedida y nadie más la pisa; la que tropieza no pierde lugar", () => {
    let conPiedritas = 0, tropiezos = 0;
    for (const n of [18, 30]) {
      for (let semilla = 1; semilla <= 20; semilla++) {
        const d = planCarrera(ctxDe(n, semilla)).datos;
        const con = armar(d, 1366, 768, true);
        if (!con.cruces.length) continue;
        conPiedritas++;
        const tz = con.tropiezo;
        if (!tz) continue;
        tropiezos++;
        const sin = armar(d, 1366, 768, false);
        const r = con.piedritas[tz.piedrita] as Roca;
        // La víctima es una de las que cruzan esa piedrita, y la piedrita sale hacia un costado.
        expect(con.cruces.some((c) => c.quien === tz.quien && c.piedrita === tz.piedrita)).toBe(true);
        expect(Math.abs(tz.lado)).toBe(1);
        // Si la víctima corre corrida de la línea de su fila (en su subfila), la piedrita sale hacia el otro lado, lejos de sus patas.
        const yv = con.tr.posicion(tz.quien, tz.t).y;
        if (Math.abs(yv - r.y) > 1e-6) expect(tz.lado, `${n} personas, semilla ${semilla}`).toBe(-Math.sign(yv - r.y));
        let golpe = 0;
        for (let t = tz.t - 1; t < tz.t + 2.5; t += 1 / 60) {
          // No pierde lugar: el mismo piso que sin tropiezo.
          const a = con.tr.posicion(tz.quien, t), b = sin.tr.posicion(tz.quien, t);
          expect(a.x, `${n} personas, semilla ${semilla}, a los ${t.toFixed(2)} s`).toBeCloseTo(b.x, 9);
          expect(a.y).toBeCloseTo(b.y, 9);
          const pr = piedritaEn(r, tz, tz.piedrita, t, con.altoFila);
          const movida = { ...r, x: pr.x, y: pr.y };
          for (const q of new Set([...d.gente, ...d.lanes])) {
            const pos = con.tr.posicion(q, t);
            if ((pos.alza ?? 0) >= r.alto || !patasSobre(cajaDePatas(pos.x, pos.y, pos.esc), movida)) continue;
            // Solo la víctima, en su tropezón, y apenas un golpe.
            expect(q === tz.quien && t > tz.t - 0.2 && t < tz.t + TROPIEZO_CABEZA, `${n} personas, semilla ${semilla}: la llama ${q} pisa la piedrita a los ${t.toFixed(2)} s`).toBe(true);
            golpe++;
          }
          // En su ventana trastabilla con la cabeza baja (la postura de la valla mal saltada) y no le alcanza el brinco.
          if (t > tz.t && t < tz.t + 0.5) {
            expect(a.momento?.kind).toBe("malsalto");
            expect(a.alza ?? 0).toBeLessThan(r.alto);
          }
        }
        expect(golpe, `${n} personas, semilla ${semilla}: cuadros de golpe`).toBeLessThanOrEqual(8);
      }
    }
    // En 6 de cada 10 carreras con piedritas, con lo que se pierde cuando ningún costado sirve y, con la marcha pareja, cuando la víctima se
    // echa antes de llegar a su piedrita (se sortea entre las que corren al empezar el tramo): en estas carreras se ve en 3 de cada 10.
    expect(tropiezos / conPiedritas, `${tropiezos} de ${conPiedritas}`).toBeGreaterThan(0.2);
    expect(tropiezos / conPiedritas, `${tropiezos} de ${conPiedritas}`).toBeLessThan(0.8);
  });

  it("quién tropieza y en qué tramo sale de la semilla y del plan: la misma semilla muestra a la misma llama en cada pantalla, o a ninguna, y cambiar el tamaño no la vuelve a elegir", () => {
    let conDos = 0, conTropiezo = 0;
    for (const n of [18, 30]) {
      for (let semilla = 1; semilla <= 30; semilla++) {
        const d = planCarrera(ctxDe(n, semilla)).datos;
        const vistos: { pantalla: string; quien: number; tramo: number | undefined }[] = [];
        // Las pantallas de un proyector, una laptop y un celular acostado y parado (el parado no lleva piedritas). Abrir en una y pasar a otra
        // rehace la siembra con la geometría nueva: da lo mismo que abrir en la otra.
        for (const [W, H] of [[1920, 1080], [1366, 768], [844, 390], [390, 844]] as const) {
          const { tropiezo, piedritas } = armar(d, W, H, true);
          if (!tropiezo) continue;
          vistos.push({ pantalla: `${W}x${H}`, quien: tropiezo.quien, tramo: piedritas[tropiezo.piedrita]?.tramo });
          // La víctima se sortea entre las que corren al empezar el tramo: si tropieza, va de pie (se echa después, o nunca).
          expect(d.tiempos.cae.get(tropiezo.quien) ?? Infinity, `${n} personas, semilla ${semilla}, ${W}x${H}`).toBeGreaterThan(tropiezo.t);
        }
        conTropiezo += vistos.length;
        if (vistos.length >= 2) conDos++;
        const unicos = new Set(vistos.map((v) => `${v.quien} en el tramo ${v.tramo}`));
        expect(unicos.size, `${n} personas, semilla ${semilla}: ${JSON.stringify(vistos)}`).toBeLessThanOrEqual(1);
        // Y es la del plan, en su tramo de piedras.
        const v = victimaDelTropiezo(entradaTropiezo(d));
        for (const x of vistos) expect({ quien: x.quien, tramo: x.tramo }).toEqual({ quien: v?.quien, tramo: v?.tramo });
      }
    }
    expect(conTropiezo).toBeGreaterThan(20);
    expect(conDos).toBeGreaterThan(10);
  }, 210_000);

  // Tres tramos y diez en el grupo: la 7 se echa a la mitad del segundo tramo de piedras, la 8 y la 9 a la mitad del primero.
  const tramosAMano = [
    { t0: 0, t1: 4, terreno: "piedras" },
    { t0: 4, t1: 8, terreno: "barro" },
    { t0: 8, t1: 12, terreno: "piedras" },
  ];
  const caeAMano = (p: number): number => (p === 7 ? 10 : p >= 8 ? 2 : Infinity);
  const genteAMano = Array.from({ length: 10 }, (_, p) => p);

  it("la víctima del tropiezo sale pareja entre las que siguen en pie al empezar cada tramo de piedras, en 6 de cada 10 carreras, sin mirar a nadie", () => {
    const e = (semilla: number): EntradaTropiezo => ({ semilla, tramos: tramosAMano, gente: genteAMano, cae: caeAMano });
    expect(paresDelTropiezo(e(1), true)).toHaveLength(10 + 8);
    const cuenta = new Map<string, number>();
    let con = 0;
    const N = 20_000;
    for (let s = 1; s <= N; s++) {
      const v = victimaDelTropiezo(e(s * 2654435761), true);
      if (!v) continue;
      con++;
      const k = `${v.quien}|${v.tramo}`;
      cuenta.set(k, (cuenta.get(k) ?? 0) + 1);
      expect(Math.abs(v.lado)).toBe(1);
    }
    expect(Math.abs(con / N - TROPIEZO_PROB)).toBeLessThan(0.015);
    // Dieciocho pares: las diez en el primer tramo (todas largan en pie) y la 0 a la 7 en el segundo (la 7 se echa recién a la mitad).
    expect(cuenta.size).toBe(18);
    for (const [k, c] of cuenta) expect(Math.abs(c / con - 1 / 18), k).toBeLessThan(0.012);
    // Sin tramos de piedras, nadie.
    expect(victimaDelTropiezo({ semilla: 5, tramos: [{ t0: 0, t1: 4, terreno: "barro" }], gente: genteAMano, cae: caeAMano }, true)).toBeNull();
    // Y la marcha pareja es lo que vale si no se dice.
    expect(paresDelTropiezo(e(1))).toEqual(paresDelTropiezo(e(1), true));
  });

  it("con la marcha pareja entra la que se echa a la mitad del tramo; con la carrera de antes, solo las que siguen en pie al terminarlo", () => {
    const e: EntradaTropiezo = { semilla: 1, tramos: tramosAMano, gente: genteAMano, cae: caeAMano };
    const con = paresDelTropiezo(e, true).map(([p, t]) => `${p}|${t}`);
    const antes = paresDelTropiezo(e, false).map(([p, t]) => `${p}|${t}`);
    for (const par of ["7|2", "8|0", "9|0"]) {
      expect(con, par).toContain(par);
      expect(antes, par).not.toContain(par);
    }
    // La de antes: la 0 a la 6 en los dos tramos y la 7 en el primero, quince pares.
    expect(antes).toHaveLength(15);
    // La que ya estaba echada al empezar un tramo no entra en ninguna de las dos: la 8 y la 9 en el segundo.
    expect(con).not.toContain("8|2");
    expect(con).not.toContain("9|2");
  });

  it("si la víctima se echa antes de llegar a su piedrita no la cruza, y no hay tropiezo: no se muestra a otra", () => {
    // Una piedrita en el primer tramo, que la 1 cruza corriendo. La 8 es la víctima del plan pero se echó antes de llegar: no tiene cruce.
    const piedritas: Roca[] = [{ tipo: "piedrita", x: 500, y: 300, a: 6, b: 4, giro: 0, alto: 6, fila: 0, tramo: 0 }];
    const cruces: Cruce[] = [{ quien: 1, piedrita: 0, t: 1 }];
    const base = { semilla: 1, piedritas, rocas: [] as Roca[], altoFila: 40, muestras: new Map<number, Float64Array>(), desde: 0, paso: 1 / 30 };
    expect(elegirTropiezo({ ...base, victima: { quien: 8, tramo: 0, lado: 1 } }, cruces)).toBeNull();
    // La 1, que sí la cruza, tropieza.
    expect(elegirTropiezo({ ...base, victima: { quien: 1, tramo: 0, lado: 1 } }, cruces)).toEqual({ quien: 1, piedrita: 0, t: 1, lado: 1 });
  });

  it("el tropiezo no mira quién gana: la ganadora tropieza tantas veces como le toca entre las que siguen en pie en los tramos de piedras", () => {
    let veces = 0, esperado = 0, varianza = 0, carreras = 0;
    for (let semilla = 1; semilla <= 300; semilla++) {
      const d = planCarrera(ctxDe(18, semilla)).datos;
      const { tropiezo } = armar(d, 1366, 768, true);
      if (!tropiezo) continue;
      carreras++;
      // Dado que hubo tropiezo, a la ganadora le toca en la proporción de sus pares (llama, tramo de piedras) del plan.
      const pares = paresDelTropiezo(entradaTropiezo(d));
      const p = pares.filter(([q]) => q === d.campeona).length / pares.length;
      esperado += p;
      varianza += p * (1 - p);
      if (tropiezo.quien === d.campeona) veces++;
    }
    expect(carreras).toBeGreaterThan(80);
    expect(Math.abs(veces - esperado), `tropezó ${veces} veces, se esperaban ${esperado.toFixed(1)}`).toBeLessThanOrEqual(3 * Math.sqrt(varianza));
  }, 300_000);
});

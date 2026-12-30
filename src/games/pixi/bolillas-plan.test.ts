import { describe, expect, it } from "vitest";
import type { Contexto, Plan } from "./kit/tipos";
import { contextoDePrueba } from "./bolillas-de-prueba";
import { sembrar } from "./kit/azar";
import {
  CAE, CANICAS_MAX, ERRORES, SIN_NADA_ENCIMA, adentroDe, bolillaDe, cabenEnElHoyo, duenosDe, duracionDe, estanciaDe, gruposDe, hoyoEn, indicesValidos, peorEncimada, planBolillas, salidaDe, seVeQueSale, temblorDe, turnosDe,
  type Datos, type Tiro,
} from "./bolillas-plan";
import { BOLILLA_R, bordeDe, lugaresEnElHoyo, radioDelHoyo } from "./bolillas-tierra";
import { TEXTOS } from "./bolillas-textos";

/** El plan de Bolillas, sin placa de video: quién tira, qué pasa con cada tiro, por dónde rueda cada bolilla y a qué hora. */

const LISTAS = [2, 3, 5, 8, 12, 13, 30, 60, 200];
const contexto = (n: number, ganadores: readonly number[], s: number, apurado = false, nombres?: string[], idioma: "es" | "en" = "es"): Contexto => contextoDePrueba(n, ganadores, s, { apurado, idioma, ...(nombres ? { nombres } : {}) });
const premios = (n: number, m: number, s: number): number[] => Array.from({ length: m }, (_, i) => (s * 31 + i * 7) % n).filter((x, i, xs) => xs.indexOf(x) === i);
const plan = (n: number, m = 1, s = 1, apurado = false): Plan<Datos> => planBolillas(contexto(n, m === 1 ? [(s * 5) % n] : premios(n, m, s), s, apurado));
const deVerdad = (d: Datos): Tiro[] => d.tiros.filter((x) => !x.practica);
/** Todas las combinaciones que se juegan, con unas cuantas rondas de cada una. */
function* casos(rondas: number): Generator<{ p: Plan<Datos>; d: Datos; caso: string; apurado: boolean; m: number }> {
  for (const n of LISTAS) for (const m of [1, 2, 3, 6, 11]) if (m <= n && cabenEnElHoyo(m)) for (const apurado of [false, true]) for (let s = 1; s <= (n > 60 ? 1 : n > 12 ? Math.ceil(rondas / 3) : rondas); s++) {
    const p = plan(n, m, s, apurado);
    yield { p, d: p.datos, caso: `${n} personas, ${m} premios, ronda ${s}${apurado ? ", rápido" : ""}`, apurado, m: p.datos.ganadores.length };
  }
}

describe("la historia", () => {
  it("la misma ronda cuenta siempre lo mismo", () => {
    for (const n of [2, 12, 30]) expect(JSON.stringify(plan(n, 1, 3).datos)).toBe(JSON.stringify(plan(n, 1, 3).datos));
  });

  it("quien gana es quien se queda en el hoyo, nadie se va dos veces y el número baja de a uno desde las doce últimas", () => {
    for (const { p, d, caso, m } of casos(12)) {
      const salidas = Array.from({ length: d.n }, (_, i) => ({ i, t: salidaDe(d, i) }));
      expect(salidas.filter((x) => x.t === null).map((x) => x.i).sort((a, b) => a - b), caso).toEqual([...d.ganadores].sort((a, b) => a - b));
      expect(new Set([...d.tandas.flatMap((x) => x.seVan), ...d.orden]).size, caso).toBe(d.n - m);
      expect(d.tandas.flatMap((x) => x.seVan).length + d.orden.length, caso).toBe(d.n - m);
      const horas = [...deVerdad(d).filter((x) => x.seVa >= 0).map((x) => x.t), ...(d.orden.length ? [d.final.tCae + CAE * d.E] : [])];
      expect(p.marcador(0), caso).toBe(d.n);
      horas.forEach((t, k) => {
        expect(p.marcador(t - 0.001) - p.marcador(t), `${caso}, salida ${k}`).toBe(1);
        if (k) expect(t, caso).toBeGreaterThan(horas[k - 1] as number);
      });
      expect(p.marcador(d.duracion), caso).toBe(m);
      expect(p.duracion, caso).toBe(duracionDe(d.n, d.orden.length));
    }
  });

  it("la que se queda en el hoyo es la de quien gana: ahí termina su bolilla, y la de quien pierde, en el borde", () => {
    for (const s of [1, 2, 3, 4, 5, 6]) {
      const { datos: d } = plan(12, 1, s), suya = bolillaDe(d, d.ganador, d.duracion).p, otra = bolillaDe(d, d.rival, d.duracion).p;
      expect(Math.hypot(suya?.x ?? 9, suya?.y ?? 9)).toBeLessThan(0.001);
      expect(Math.hypot(otra?.x ?? 0, otra?.y ?? 0)).toBeGreaterThan(hoyoEn(d, d.duracion) + 0.5 * BOLILLA_R);
    }
  });

  it("cada tiro es una de dos cosas: o le pega a la del hoyo y se queda en su lugar, o se va quien tiró", () => {
    for (const { d, caso, m } of casos(6)) {
      const adentro = new Set<number>();
      for (const x of deVerdad(d)) {
        if (x.como === "vueltas") continue;
        if (x.como === "entra") { expect(x.seVa, caso).toBe(-1); adentro.add(x.quien); continue; }
        if (x.como === "saca") {
          expect(adentro.has(x.seVa), caso).toBe(true);
          adentro.delete(x.seVa);
          adentro.add(x.quien);
        } else {
          expect(ERRORES, caso).toContain(x.como);
          expect(x.seVa, caso).toBe(x.quien);
        }
        expect(adentro.size, caso).toBe(m);
        expect(duenosDe(d, x.t + 0.2 * d.E).sort((a, b) => a - b), caso).toEqual([...adentro].sort((a, b) => a - b));
      }
    }
  });

  it("no hay dos errores iguales seguidos, y quienes aguantan son dos con ocho o más y uno con menos", () => {
    for (let s = 1; s <= 200; s++) for (const n of [5, 12]) {
      const como = deVerdad(plan(n, 1, s).datos).filter((x) => x.seVa >= 0).map((x) => x.como);
      como.forEach((c, k) => k && c !== "saca" && expect(c, `ronda ${s}`).not.toBe(como[k - 1]));
      const errores = como.filter((c) => c !== "saca").length;
      expect(como.filter((c) => c === "borde" || c === "refilon").length, `ronda ${s}`).toBe(Math.min(errores, n >= 8 ? 2 : 1));
    }
  });
});

describe("las horas", () => {
  /** Los segundos de verdad de un hecho en el ritmo con que se pensó. */
  const hechos = (d: Datos): number[] => [...deVerdad(d).filter((x) => x.seVa >= 0).map((x) => x.t / d.E), ...(d.orden.length ? [d.final.tCae / d.E] : [])];

  it("con doce el golpe cae a los 31,5 segundos en Normal, y en Rápido cerca de los 15", () => {
    const normal = plan(12), rapido = plan(12, 1, 1, true);
    expect(normal.duracion / normal.datos.E).toBeCloseTo(31.5, 5);
    expect(rapido.duracion / rapido.datos.E).toBeGreaterThan(13.4);
    expect(rapido.duracion / rapido.datos.E).toBeLessThan(15.5);
    expect((normal.duracion - normal.datos.final.tCae) / normal.datos.E).toBeCloseTo(SIN_NADA_ENCIMA, 5);
    expect((rapido.duracion - rapido.datos.final.tCae) / rapido.datos.E).toBeCloseTo(SIN_NADA_ENCIMA, 5);
  });

  it("en Normal, entre un hecho y otro hay 1,1 segundos o más, y 2 después de la primera vez que alguien se va", () => {
    for (const n of [3, 5, 8, 12, 13, 30, 60, 200]) for (const m of [1, 2, 3, 6, 11]) if (m < n) for (let s = 1; s <= 5; s++) {
      const { datos: d } = plan(n, m, s), h = hechos(d);
      h.forEach((t, k) => k && expect(t - (h[k - 1] as number), `${n} personas, ${m} premios, hecho ${k}`).toBeGreaterThanOrEqual(1.0999));
      if (n <= 12 && h.length > 2) expect((h[1] as number) - (h[0] as number), `${n} y ${m}`).toBeGreaterThan(1.3);
    }
  });

  it("en Rápido, los últimos cuatro antes del final van de a uno cada 0,9 segundos, y los de antes de a dos o de a tres", () => {
    for (const n of [8, 9, 10, 11, 12, 13, 30, 60, 200]) for (let s = 1; s <= 5; s++) {
      const { datos: d } = plan(n, 1, s, true), h = hechos(d).slice(0, -1);
      const entre = h.slice(1).map((t, k) => t - (h[k] as number));
      entre.slice(-4).forEach((x) => expect(x, `${n} personas`).toBeGreaterThanOrEqual(0.899));
      let juntos = 1;
      for (const x of entre) {
        juntos = x < 0.6 ? juntos + 1 : 1;
        expect(juntos, `${n} personas`).toBeLessThanOrEqual(3);
        expect(x < 0.6 || x >= 0.899, `${n} personas, ${x}`).toBe(true);
      }
    }
  });

  it("todo pasa en orden: el ¡TINK! antes del hecho, y nada antes de empezar", () => {
    for (const { d, caso } of casos(4)) {
      for (const x of d.tiros) {
        expect(x.tTira, caso).toBeGreaterThan(0);
        expect(x.t - x.tTira, caso).toBeGreaterThan(0.2 * d.E);
      }
      d.tandas.forEach((x) => expect(x.t, caso).toBeLessThan(d.tAchica));
      for (const xs of d.caminos) xs.forEach((x, k) => {
        expect(x.t1, caso).toBeGreaterThanOrEqual(x.t0);
        if (k) expect(x.t0, `${caso}: ${xs[k - 1]?.que} y ${x.que}`).toBeGreaterThanOrEqual((xs[k - 1]?.t1 ?? 0) - 1e-6);
      });
      for (const xs of d.estancias) xs.forEach((x, k) => k && expect(x.desde, caso).toBeGreaterThanOrEqual(xs[k - 1]?.desde ?? 0));
    }
  });

  it("los huecos para una escena del lugar no tienen ninguna bolilla rodando y no son del final", () => {
    for (let s = 1; s <= 4; s++) for (const n of [5, 12, 30]) {
      const { datos: d } = plan(n, 1, s);
      expect(d.huecos.length, `${n} personas`).toBeGreaterThan(0);
      for (const { desde, hasta } of d.huecos) {
        expect(hasta).toBeGreaterThan(desde);
        expect(hasta).toBeLessThan(d.final.t);
        for (let t = desde; t <= hasta; t += 0.05) for (let i = 0; i < d.n; i++) {
          const b = bolillaDe(d, i, t);
          expect(b.donde === "tierra" && b.rueda, `${n} personas, ronda ${s}, ${t}`).toBe(false);
        }
      }
    }
  });
});

describe("la jugada de muestra", () => {
  it("nadie se va, el número no baja, y todos vuelven a su lugar con su bolilla en la mano", () => {
    for (const n of [2, 3, 5, 12]) for (let s = 1; s <= 20; s++) {
      const p = plan(n, 1, s), d = p.datos, muestra = d.tiros.filter((x) => x.practica);
      expect(muestra.length, `${n} personas`).toBe(2);
      for (const x of muestra) expect(x.seVa).toBe(-1);
      expect(p.marcador(d.tTroya), `${n} personas`).toBe(n);
      expect(adentroDe(d, d.tTroya).length).toBe(n);
      // También con dos: una entra y la otra la saca. Con dos errores se aprendía que tirar es irse.
      expect(muestra.map((x) => x.como), `${n} personas`).toEqual(["entra", "saca"]);
      for (const { quien } of muestra) {
        const primera = d.tiros.find((x) => !x.practica && x.quien === quien) as Tiro, antes = Math.min(d.tTroya, primera.tTira - 0.4 * d.E);
        expect(bolillaDe(d, quien, antes).donde, `${n}, ronda ${s}`).toBe("mano");
        const suyas = d.estancias[quien] ?? [], tira = suyas.findIndex((y) => y.donde === "raya"), vuelve = suyas.findIndex((y, k) => k > tira && y.donde === "banco"), otra = suyas.findIndex((y, k) => k > tira && y.donde === "raya");
        expect(vuelve, `${n}, ronda ${s}`).toBeGreaterThan(tira);
        expect(vuelve, `${n}, ronda ${s}`).toBeLessThan(otra);
      }
    }
  });
});

describe("con cientos en la lista", () => {
  it("armar la ronda no deja quieta la pantalla: con mil y con dos mil tarda poco, y cuenta lo mismo", () => {
    for (const n of [1000, 2000]) for (const apurado of [false, true]) {
      const antes = performance.now(), { datos: d } = plan(n, 2, 3, apurado), tardo = performance.now() - antes;
      // Con mil eran más de veinte segundos.
      expect(tardo, `${n} personas`).toBeLessThan(4000);
      expect(d.finalistas).toHaveLength(CANICAS_MAX);
      const hoyo = hoyoEn(d, 0);
      for (const x of d.tandas) for (const i of x.gente) {
        const p = bolillaDe(d, i, x.t + 0.2 * d.E).p, lejos = Math.hypot(p?.x ?? 0, p?.y ?? 0);
        expect(lejos < hoyo, `${n} personas, la ${i}`).toBe(x.siguen.includes(i));
      }
    }
  });
});

describe("los grupos, con más de doce", () => {
  it("sigue quien quedó adentro del hoyo y nadie más, y nadie que espera está en el pasto", () => {
    for (const n of [13, 14, 24, 25, 30, 60, 100, 200]) for (const m of [1, 3, 11]) for (let s = 1; s <= (n > 30 ? 1 : 4); s++) {
      const { datos: d } = plan(n, m, s), { entran } = gruposDe(n), hoyo = radioDelHoyo(entran, (BOLILLA_R * (bolillaR(d)))), caso = `${n} personas, ${m} premios, ronda ${s}`;
      expect(d.tandas.flatMap((x) => x.gente).sort((a, b) => a - b), caso).toEqual(Array.from({ length: n }, (_, i) => i));
      expect(d.tandas.flatMap((x) => x.siguen).sort((a, b) => a - b), caso).toEqual(d.finalistas);
      expect(d.finalistas.length, caso).toBe(CANICAS_MAX);
      for (const x of d.tandas) for (const i of x.gente) {
        const p = bolillaDe(d, i, x.t + 0.28 * d.E).p, lejos = Math.hypot(p?.x ?? 0, p?.y ?? 0);
        if (x.siguen.includes(i)) expect(lejos, caso).toBeLessThan(hoyo);
        else expect(lejos, caso).toBeGreaterThan(hoyo);
      }
      for (let t = 0; t < d.duracion; t += 0.4) for (const i of adentroDe(d, t)) expect(estanciaDe(d, i, t).ahora.donde, `${caso}, ${t}`).not.toBe("pasto");
    }
  });
});
const bolillaR = (d: Datos): number => (d.n <= 12 ? 1 : (d.n <= 24 ? 0.56 : d.n <= 40 ? 0.5 : d.n <= 60 ? 0.44 : 0.34) / 0.66);

describe("dónde está cada quien", () => {
  it("el banco, la raya, el hoyo y el pasto quieren decir lo mismo con cualquier cantidad", () => {
    for (const { d, caso } of casos(3)) for (let i = 0; i < d.n; i++) {
      const sale = salidaDe(d, i);
      for (const [k, x] of (d.estancias[i] ?? []).entries()) {
        if (x.donde === "pasto") expect(sale !== null && x.desde >= sale, `${caso}, persona ${i}`).toBe(true);
        if (k === 0) expect(x.donde, caso).toBe("banco");
      }
      // Quien se fue por un tiro termina en el pasto. Quien pierde el último se queda al lado del hoyo, con quien gana.
      const fin = estanciaDe(d, i, d.duracion).ahora.donde;
      expect(fin, `${caso}, persona ${i}`).toBe(sale === null || i === d.final.pierde ? "hoyo" : "pasto");
    }
  });
});

describe("nada atraviesa nada", () => {
  it("ninguna bolilla pasa por adentro de otra", () => {
    let peor = { cuanto: 0, t: 0, caso: "" };
    for (const { d, caso } of casos(3)) {
      const x = peorEncimada(d, (d.n > 60 ? 0.12 : 0.06) * d.E, 0, d.duracion);
      if (x.cuanto > peor.cuanto) peor = { ...x, caso };
    }
    expect(peor.cuanto, `${peor.caso}, segundo ${peor.t}`).toBeLessThan(0.12);
  });

  it("tampoco en Rápido, donde salen pegadas: con diez a trece y con varios premios", () => {
    let peor = { cuanto: 0, t: 0, caso: "" };
    for (const [n, m] of [[10, 1], [11, 1], [12, 1], [13, 1], [12, 2], [12, 3]] as const) for (let s = 1; s <= 14; s++) {
      const d = planBolillas(contexto(n, Array.from({ length: m }, (_, i) => (s * 5 + i) % n), s, true)).datos, x = peorEncimada(d, 0.03 * d.E, 0, d.duracion);
      if (x.cuanto > peor.cuanto) peor = { ...x, caso: `${n} personas, ${m} premios, ronda ${s}` };
    }
    // Eran hasta 0,47. Lo que queda es un roce en el aire de dos que salen a la vez del hoyo.
    expect(peor.cuanto, `${peor.caso}, segundo ${peor.t}`).toBeLessThan(0.24);
  });

  it("ninguna bolilla se hunde en la tierra: o está apoyada, o está adentro del hoyo", () => {
    for (const { d, caso } of casos(2)) for (let t = 0; t <= d.duracion; t += 0.1) for (const i of d.n > 60 ? d.finalistas : Array.from({ length: d.n }, (_, k) => k)) {
      const b = bolillaDe(d, i, t);
      if (b.donde !== "tierra" || !b.p) continue;
      const lejos = Math.hypot(b.p.x, b.p.y), hoyo = hoyoEn(d, t), r = BOLILLA_R * (d.n > 12 ? bolillaR(d) : 1);
      if (lejos > hoyo + 0.02) expect(b.p.h, `${caso}, segundo ${t}`).toBeGreaterThan(r + bordeDe(lejos, hoyo) - 0.004);
    }
  });
});

describe("lo que se dice y lo que se ve no dice quién gana", () => {
  const todos = Array.from({ length: 12 }, (_, i) => i), rondaDe = (s: number) => ({ gana: (s * 7) % 12, ...turnosDe(todos, new Set([(s * 7) % 12]), sembrar(s * 7919 + 13)) });

  it("cada persona se va en cada lugar tan seguido como cualquiera", () => {
    const n = 12, rondas = 20_000, lugares = Array.from({ length: n }, () => new Array<number>(n).fill(0));
    for (let s = 1; s <= rondas; s++) rondaDe(s).orden.forEach((i, k) => {
      const suyos = lugares[i] as number[];
      suyos[k] = (suyos[k] as number) + 1;
    });
    for (const suyos of lugares) for (const v of suyos.slice(0, n - 1)) expect(Math.abs(v / rondas - 1 / 12)).toBeLessThan(0.012);
  });

  it("en 20.000 rondas, después de cada tiro quien está en el hoyo gana tan seguido como quien espera, y lo mismo cuando nadie lo saca en cuatro tiros", () => {
    const n = 12, rondas = 20_000, gana = new Array<number>(n).fill(0);
    let dichas = 0, acierta = 0, seria = 0, tiran = 0, ganan = 0, vuelta = 0;
    for (let s = 1; s <= rondas; s++) {
      const r = rondaDe(s);
      let dueno = r.primeros[0] as number, seguidos = 0;
      if (dueno === r.gana) gana[0] = (gana[0] as number) + 1;
      r.turnos.forEach((x, k) => {
        if (x.saca) dueno = x.quien;
        seguidos = x.saca ? 0 : seguidos + 1;
        if (dueno === r.gana) gana[k + 1] = (gana[k + 1] as number) + 1;
        if (seguidos === 4) {
          dichas++;
          if (dueno === r.gana) acierta++;
          seria += 1 / (n - k - 1);
        }
        if (k < 8) {
          tiran++;
          if (x.quien === r.gana) ganan++;
        }
      });
      if (r.esperan.has(r.gana)) vuelta++;
    }
    // Después del tiro `k` quedan doce menos `k`: cada una tiene la misma chance.
    for (let k = 0; k < n - 1; k++) expect(Math.abs((gana[k] as number) / rondas - 1 / (n - k)), `después del tiro ${k + 1}`).toBeLessThan(0.015);
    expect(dichas).toBeGreaterThan(2000);
    expect(Math.abs(acierta - seria) / dichas).toBeLessThan(0.02);
    // La mitad de las veces lo da vuelta el último tiro.
    expect(Math.abs(vuelta / rondas - 0.5)).toBeLessThan(0.02);
    // Lo que sí se sabe antes: de los ocho tiros que siguen al primero, quien tira casi siempre se va.
    expect(ganan / tiran).toBeGreaterThan(0.012);
    expect(ganan / tiran).toBeLessThan(0.032);
  });

  it("el plan cuenta esos mismos turnos, y a quien tira se lo ve menos de dos segundos antes de saberse", () => {
    for (let s = 1; s <= 60; s++) {
      const d = plan(12, 1, s).datos, van = deVerdad(d).slice(1, -1);
      expect(van.map((x) => x.seVa)).toEqual(d.orden.slice(0, -1));
      for (const x of van) {
        const baja = d.estancias[x.quien]?.filter((y) => y.donde === "raya" && y.desde <= x.tTira).at(-1)?.desde ?? 0;
        expect((x.t - baja) / d.E).toBeLessThan(2);
      }
      // Lo que dice el relator cuando nadie saca a alguien sale después de cuatro tiros seguidos, y nombra a quien está en el hoyo.
      for (const l of plan(12, 1, s).guion) if (typeof l.texto === "string" && l.texto.startsWith("¡Nadie saca")) expect(l.texto).toBe(`¡Nadie saca a Persona${duenosDe(d, l.t + 0.2 * d.E)[0]}!`);
    }
  });

  it("quien gana sale en la jugada de muestra tan seguido como cualquiera", () => {
    const rondas = 3000;
    let enLaMuestra = 0;
    for (let s = 1; s <= rondas; s++) {
      const d = planBolillas(contexto(12, [s % 12], s)).datos;
      if (d.tiros.some((x) => x.practica && x.quien === d.ganador)) enLaMuestra++;
    }
    expect(Math.abs(enLaMuestra / rondas - 2 / 12)).toBeLessThan(0.035);
  });

  it("hasta que una cae, cambiar quién gana no cambia nada del final", () => {
    for (let s = 1; s <= 20; s++) for (const m of [1, 3]) {
      const { datos: d } = plan(12, m, s), otro: Datos = { ...d, ganador: d.rival, ganadores: [d.rival, ...d.ganadores.slice(1)], final: { ...d.final, pierde: d.ganador } };
      for (let t = d.final.t; t <= d.final.tCae; t += 0.05) for (const i of d.final.quienes) expect(bolillaDe(otro, i, t), `ronda ${s}, ${t}`).toEqual(bolillaDe(d, i, t));
    }
  });

  it("el relator dice seis palabras como mucho, un nombre por línea y ningún número, en los dos idiomas", () => {
    expect(Object.keys(TEXTOS.en).sort()).toEqual(Object.keys(TEXTOS.es).sort());
    for (const idioma of ["es", "en"] as const) for (const [clave, v] of Object.entries(TEXTOS[idioma])) {
      const dice = typeof v === "function" ? v("Ana") : v;
      expect(dice.split(/\s+/u).length, clave).toBeLessThanOrEqual(6);
      expect(dice, clave).not.toMatch(/[\d;·—«»]/u);
      if (idioma === "en") expect(dice, clave).toMatch(/^[\x20-\x7e]*$/u);
    }
  });

  it("a quien está anotado dos veces y le queda otra no se lo despide", () => {
    let otraVez = 0;
    for (let s = 1; s <= 30; s++) {
      const p = planBolillas(contexto(6, [5], s, false, ["Ana", "Ana", "Beto", "Nora", "Hugo", "Rosa"])), d = p.datos, sale = [0, 1].map((i) => salidaDe(d, i) as number);
      const chau = p.guion.filter((l) => l.texto === "¡Chau, Ana!").length;
      expect(chau).toBeLessThanOrEqual(1);
      if (Math.max(...sale) < d.final.tCae) otraVez += p.guion.filter((l) => l.texto === "¡Ana sigue con otra!").length;
    }
    expect(otraVez).toBeGreaterThan(0);
  });
});

describe("lo que se lee en el final no se adelanta a lo que se ve", () => {
  it("el número baja a uno y el nombre de quien pierde se apaga recién cuando la otra ya cayó al hoyo", () => {
    for (const apurado of [false, true]) for (let s = 1; s <= 6; s++) {
      const p = plan(12, 1, s, apurado), d = p.datos, sabe = seVeQueSale(d, d.rival) as number;
      expect(p.marcador(d.final.tCae + 0.3 * d.E)).toBe(2);
      expect(p.marcador(sabe)).toBe(1);
      expect(sabe).toBeLessThan(d.duracion);
      const suya = bolillaDe(d, d.ganador, sabe).p;
      expect(Math.hypot(suya?.x ?? 9, suya?.y ?? 9)).toBeLessThan(0.02);
      for (const i of d.orden.slice(0, -1)) expect(seVeQueSale(d, i)).toBe(salidaDe(d, i));
      expect(seVeQueSale(d, d.ganador)).toBeNull();
    }
  });
});

describe("lo que queda para la escena", () => {
  it("la que recibe un roce tiembla y se queda quieta enseguida", () => {
    for (let s = 1; s < 40; s++) {
      const { datos: d } = plan(12, 1, s), x = d.tiros.find((y) => y.como === "refilon");
      if (!x) continue;
      expect(temblorDe(d, x.t + 0.01)).toBeGreaterThan(0.8);
      expect(temblorDe(d, x.t + 0.6 * d.E)).toBe(0);
    }
  });

  it("la lista de momentos que se miran de cerca: la primera salida, quienes aguantan y la última antes del final", () => {
    for (let s = 1; s <= 30; s++) {
      const { datos: d } = plan(12, 1, s), salen = deVerdad(d).filter((x) => x.seVa >= 0);
      expect(d.vinetas[0]?.t).toBe(salen[0]?.t);
      expect(d.vinetas.at(-1)?.t).toBe(salen.at(-1)?.t);
      expect(d.vinetas.length).toBeLessThanOrEqual(5);
    }
  });

  it("en el hoyo entran justo las que tienen premio, sin encimarse", () => {
    for (let m = 1; m <= 11; m++) {
      const ps = lugaresEnElHoyo(m), hoyo = radioDelHoyo(m);
      ps.forEach((a, i) => {
        expect(Math.hypot(a.x, a.y) + BOLILLA_R).toBeLessThan(hoyo);
        ps.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(2 * BOLILLA_R));
      });
    }
    expect(radioDelHoyo(1)).toBeCloseTo(1.5 * BOLILLA_R, 6);
  });

  it("los premios repetidos o fuera de la lista no cuentan, y con doce no se juega", () => {
    expect(indicesValidos(5, [1, 1, 7, -1, 2])).toEqual([1, 2]);
    expect(() => planBolillas(contexto(20, Array.from({ length: 12 }, (_, i) => i), 1))).toThrow(RangeError);
  });
});

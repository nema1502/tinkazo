import { describe, expect, it } from "vitest";
import { COMPLETO, FALSA, T_CREEP, T_HOLD, T_LOCK, TIEMPOS_LUGAR, TIEMPOS_ULTIMO, type TiemposGiro } from "./wheel-beats";
import { L_LIMITE, L_MIN, L_TOPE, W0, paradaMinima, planWheelMotion, vistaDesdeElSenuelo } from "./wheel-motion";
import { planWheelMotion as planWheelMotionDeMain } from "./wheel-motion-main-15e7adb0";

/** Un rng sembrado y simple, solo para las pruebas (mulberry32). */
function rngOf(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Una ruleta como la arma `wheel.ts`: cada persona con varios gajos intercalados. */
function ruleta(n: number, seed: number, falsa: boolean) {
  const rng = rngOf(seed);
  const rep = n <= 12 ? Math.max(1, Math.round(24 / n)) : 1;
  const segs = n > 24 ? 24 : n * rep;
  const ciclo = n > 24 ? 24 : n;
  const ganador = (seed * 7) % ciclo;
  const startSeg = rng() * segs;
  const winSeg = ganador + ciclo * Math.floor(rng() * (segs / ciclo));
  const landing = winSeg + 0.5 + (rng() - 0.5) * 0.6;
  const m = planWheelMotion({ segs, ciclo, startSeg, landing, falsa, rng });
  const gajo = (t: number): number => Math.floor(startSeg + m.pos(t));
  const quien = (g: number): number => ((g % ciclo) + ciclo) % ciclo;
  return { m, segs, ciclo, ganador, startSeg, landing, gajo, quien };
}

describe("ruleta: cómo gira", () => {
  it.each([2, 5, 8, 12, 18, 24, 40])("con %i personas para donde tiene que parar, sin saltos ni marcha atrás", (n) => {
    for (let seed = 1; seed <= 60; seed++) {
      for (const falsa of [false, true]) {
        const r = ruleta(n, seed, falsa);
        expect(r.m.pos(0)).toBe(0);
        expect(r.m.pos(T_LOCK)).toBeCloseTo(r.m.total, 9);
        expect(r.m.pos(T_LOCK + 3)).toBeCloseTo(r.m.total, 9);
        // Para dentro del gajo del ganador, en el lugar que le tocó.
        const fin = r.startSeg + r.m.total;
        const d = (((fin - r.landing) % r.segs) + r.segs) % r.segs;
        expect(Math.min(d, r.segs - d)).toBeLessThan(1e-6);
        expect(r.quien(r.gajo(T_LOCK))).toBe(r.ganador);
        // Nunca va para atrás ni salta: la posición sube de a poco, a la velocidad que dice.
        let antes = 0;
        for (let t = 0; t <= T_LOCK + 0.01; t += 0.01) {
          const p = r.m.pos(t);
          expect(p).toBeGreaterThanOrEqual(antes - 1e-9);
          expect(r.m.speed(t)).toBeGreaterThanOrEqual(0);
          expect(p - antes).toBeLessThan(0.01 * 56);
          antes = p;
        }
        // Sin quiebre al empezar el último tramo.
        expect(Math.abs(r.m.speed(T_CREEP - 1e-6) - r.m.speed(T_CREEP + 1e-6))).toBeLessThan(1e-3);
        // El último tramo se arrastra: frena todo el tiempo y no arranca más rápido que un tercio de la vuelta a fondo.
        expect(r.m.speed(T_CREEP + 0.01)).toBeLessThan(20);
        const hasta = falsa ? T_HOLD : T_LOCK;
        for (let t = T_CREEP; t + 0.05 <= hasta; t += 0.05) expect(r.m.speed(t + 0.05)).toBeLessThanOrEqual(r.m.speed(t) + 1e-9);
        expect(r.m.L).toBeGreaterThanOrEqual(L_MIN);
      }
    }
  });

  it.each([8, 18])("con %i personas, el gajo bajo la flecha al empezar el último tramo no dice quién gana", (n) => {
    // El auditor de delatores mira lo que se ve antes del corte, que es ese
    // momento: el relator dice "¡ya casi para!" y la cámara está sobre la flecha.
    const N = 2400;
    const cuenta = new Array<number>(n).fill(0);
    for (let seed = 1; seed <= N; seed++) {
      const r = ruleta(n, seed, seed % 4 === 0);
      const off = (((r.ganador - r.quien(r.gajo(T_CREEP))) % n) + n) % n;
      cuenta[off] = (cuenta[off] ?? 0) + 1;
    }
    for (const c of cuenta) {
      expect(c / (N / n)).toBeGreaterThan(0.75);
      expect(c / (N / n)).toBeLessThan(1.25);
    }
  });

  it.each([8, 18])("con %i personas, después de \"¡se traba!\" a veces gana ese gajo y a veces el siguiente", (n) => {
    const N = 1000;
    const k = [0, 0, 0, 0];
    for (let seed = 1; seed <= N; seed++) {
      const r = ruleta(n, seed, false);
      const g = r.gajo(T_LOCK) - r.gajo(T_HOLD);
      k[g] = (k[g] ?? 0) + 1;
      expect(g).toBe(r.m.gajosDespues);
    }
    // La mitad de las veces gana el gajo en que se trabó: el último que nombra el relator.
    expect((k[0] ?? 0) / N).toBeGreaterThan(0.4);
    expect((k[0] ?? 0) / N).toBeLessThan(0.6);
    expect((k[1] ?? 0) / N).toBeGreaterThan(0.3);
    expect(((k[2] ?? 0) + (k[3] ?? 0)) / N).toBeLessThan(0.15);
  });

  it("la parada falsa a veces se queda y a veces avanza uno o dos: el nombrado gana a veces", () => {
    const N = 1000;
    const k = [0, 0, 0, 0];
    for (let seed = 1; seed <= N; seed++) {
      const r = ruleta(8, seed, true);
      // Quieta durante la parada.
      expect(r.m.pos(T_HOLD + FALSA - 0.01)).toBeCloseTo(r.m.pos(T_HOLD), 9);
      const g = r.gajo(T_LOCK) - r.gajo(T_HOLD);
      k[g] = (k[g] ?? 0) + 1;
      expect(g === 0).toBe(r.m.seQueda);
    }
    expect(k[3]).toBe(0);
    for (const c of k.slice(0, 3)) expect(c / N).toBeGreaterThan(0.2);
  });

  it("es determinista: la misma semilla gira igual", () => {
    const a = ruleta(18, 99, true);
    const b = ruleta(18, 99, true);
    for (let t = 0; t <= T_LOCK; t += 0.37) expect(a.m.pos(t)).toBe(b.m.pos(t));
  });
});

/* ------------------------------------------------------------------------ issue 424 */

/** El primer lugar donde dos listas de números difieren en algún bit (también el signo del cero), o -1 si son iguales. */
function primeraDiferencia(a: readonly number[], b: readonly number[]): number {
  if (a.length !== b.length) return Math.min(a.length, b.length);
  const x = new BigUint64Array(new Float64Array(a).buffer);
  const y = new BigUint64Array(new Float64Array(b).buffer);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return i;
  return -1;
}

type PlanDelGiro = (o: Parameters<typeof planWheelMotionDeMain>[0]) => ReturnType<typeof planWheelMotionDeMain>;

/** Lo que hace un giro con 16 semillas, 200 horas, 2, 5, 18 y 40 personas, con y sin amague. */
function valoresDelGiro(plan: PlanDelGiro): number[] {
  const out: number[] = [];
  for (const n of [2, 5, 18, 40]) {
    for (let seed = 1; seed <= 16; seed++) {
      for (const falsa of [false, true]) {
        const rng = rngOf(seed * 101 + n);
        const rep = n <= 12 ? Math.max(1, Math.round(24 / n)) : 1;
        const segs = n > 24 ? 24 : n * rep;
        const ciclo = n > 24 ? 24 : n;
        const ganador = (seed * 7) % ciclo;
        const startSeg = rng() * segs;
        const winSeg = ganador + ciclo * Math.floor(rng() * (segs / ciclo));
        const landing = winSeg + 0.5 + (rng() - 0.5) * 0.6;
        const m = plan({ segs, ciclo, startSeg, landing, falsa, rng });
        for (let i = 0; i < 200; i++) {
          const t = (i / 199) * (T_LOCK + 1);
          out.push(m.pos(t), m.speed(t));
        }
        out.push(m.total, m.L, m.despues, m.gajosDespues, m.seQueda ? 1 : 0);
      }
    }
  }
  return out;
}

describe("ruleta: el giro de siempre no cambia", () => {
  it("con los tramos de siempre y sin evitar, cada posición y cada velocidad son las de main (15e7adb0), bit por bit", () => {
    // 51.840 números, contra la copia congelada del `wheel-motion.ts` de main, corrida en el mismo Node: una huella
    // fija no sirve, porque Node 22 y Node 24 no dan los mismos últimos bits.
    const deMain = valoresDelGiro(planWheelMotionDeMain);
    expect(deMain.length).toBe(51840);
    expect(primeraDiferencia(valoresDelGiro(planWheelMotion), deMain)).toBe(-1);
    expect(primeraDiferencia(valoresDelGiro((o) => planWheelMotion({ ...o, tiempos: COMPLETO })), deMain)).toBe(-1);
  });
});

/** Un giro como lo arma la cadena: con sus tramos y, si se pide, sin trabarse en las unidades tomadas. */
function giro(n: number, seed: number, falsa: boolean, tiempos: TiemposGiro, tomados?: ReadonlySet<number>) {
  const rng = rngOf(seed);
  const rep = n <= 12 ? Math.max(1, Math.round(24 / n)) : 1;
  const segs = n > 24 ? 24 : n * rep;
  const ciclo = n > 24 ? 24 : n;
  const quien = (g: number): number => ((g % ciclo) + ciclo) % ciclo;
  const ganador = (seed * 7) % ciclo;
  const startSeg = rng() * segs;
  const winSeg = ganador + ciclo * Math.floor(rng() * (segs / ciclo));
  const landing = winSeg + 0.5 + (rng() - 0.5) * 0.6;
  const evitar = tomados ? (k: number): boolean => tomados.has(quien(Math.floor(landing) - k)) : undefined;
  const m = planWheelMotion({ segs, ciclo, startSeg, landing, falsa, rng, tiempos, ...(evitar ? { evitar } : {}) });
  const gajo = (t: number): number => Math.floor(startSeg + m.pos(t));
  return { m, segs, ciclo, ganador, startSeg, landing, gajo, quien };
}

/** Desde cuándo la velocidad queda por debajo de `v` antes de `hasta`, o `hasta` si no baja. */
function bajaDe(m: { speed(t: number): number }, v: number, desde: number, hasta: number): number {
  for (let t = desde; t <= hasta; t += 0.005) if (m.speed(t) < v) return t;
  return hasta;
}

describe.each([
  ["un giro de lugar", TIEMPOS_LUGAR],
  ["el último giro", TIEMPOS_ULTIMO],
] as [string, TiemposGiro][])("ruleta: %s", (_nombre, ti) => {
  const PERSONAS = [2, 3, 5, 9, 12, 18, 24, 40, 200];

  it.each(PERSONAS)("con %i personas para dentro del gajo del ganador, sin ir para atrás ni saltar de velocidad", (n) => {
    // Lo que falla se anota y se mira al final: un `expect` por cuadro hacía la prueba cien veces más lenta.
    const fallas: string[] = [];
    let quiebres = 0;
    for (let seed = 1; seed <= 200; seed++) {
      for (const falsa of [false, true]) {
        const r = giro(n, seed, falsa, ti);
        const caso = `semilla ${seed}${falsa ? " con amague" : ""}`;
        const fin = r.startSeg + r.m.total;
        // Dentro del gajo que gana, entre el 20 y el 80 %.
        const f = fin - Math.floor(fin);
        if (f < 0.2 - 1e-9 || f > 0.8 + 1e-9) fallas.push(`${caso}: para al ${f.toFixed(2)} del gajo`);
        if (r.quien(r.gajo(ti.lock)) !== r.ganador) fallas.push(`${caso}: no para en el ganador`);
        if (Math.abs(r.m.pos(ti.lock + 2) - r.m.total) > 1e-9) fallas.push(`${caso}: se mueve después de trabarse`);
        let antes = 0;
        for (let t = 0; t <= ti.lock + 0.5; t += 0.01) {
          const p = r.m.pos(t);
          if (p < antes - 1e-9 || r.m.speed(t) < 0) fallas.push(`${caso}: va para atrás a los ${t.toFixed(3)} s`);
          antes = p;
        }
        // La velocidad no salta al cambiar de tramo.
        for (const tc of [ti.wind, ti.spin, ti.brake, ti.creep]) {
          if (Math.abs(r.m.speed(tc + 1e-7) - r.m.speed(tc - 1e-7)) >= 1e-3) fallas.push(`${caso}: salta la velocidad a los ${tc} s`);
        }
        // Y tampoco quiebra: al empezar el último tramo, la misma pendiente de los dos lados.
        const e = 1e-4;
        const antesP = (r.m.speed(ti.creep) - r.m.speed(ti.creep - e)) / e;
        const despuesP = (r.m.speed(ti.creep + e) - r.m.speed(ti.creep)) / e;
        if (Math.abs(antesP - despuesP) > 1) quiebres++;
        // El último tramo arranca más lento que a fondo y frena todo el tiempo hasta pararse.
        const hasta = falsa ? ti.hold : ti.lock;
        if (r.m.speed(ti.creep + 0.01) >= 0.75 * W0) fallas.push(`${caso}: el último tramo arranca a ${r.m.speed(ti.creep + 0.01).toFixed(1)} gajos por segundo`);
        for (let t = ti.creep; t + 0.05 <= hasta; t += 0.05) if (r.m.speed(t + 0.05) > r.m.speed(t) + 1e-9) fallas.push(`${caso}: acelera en el último tramo`);
        if (r.m.L < L_MIN) fallas.push(`${caso}: le falta menos que el mínimo`);
      }
    }
    expect(fallas.slice(0, 5)).toEqual([]);
    expect(quiebres).toBe(0);
  });

  it.each(PERSONAS)("con %i personas, antes de pararse quedan al menos 1,2 s a paso de hombre para nombrar", (n) => {
    // Menos de 2,5 gajos por segundo: cada nombre dura al menos 0,4 s bajo la flecha.
    const cortas: string[] = [];
    for (let seed = 1; seed <= 200; seed++) {
      for (const falsa of [false, true]) {
        const r = giro(n, seed, falsa, ti);
        const hasta = falsa ? ti.hold : ti.lock;
        const ventana = hasta - bajaDe(r.m, 2.5, ti.creep, hasta);
        if (ventana < 1.2) cortas.push(`semilla ${seed}${falsa ? " con amague" : ""}: ${ventana.toFixed(2)} s`);
      }
    }
    expect(cortas).toEqual([]);
  });

  it("la misma semilla da el mismo giro", () => {
    for (const n of [5, 18, 60]) {
      const a = giro(n, 31, true, ti);
      const b = giro(n, 31, true, ti);
      for (let t = 0; t <= ti.lock; t += 0.13) {
        expect(a.m.pos(t)).toBe(b.m.pos(t));
        expect(a.m.speed(t)).toBe(b.m.speed(t));
      }
    }
  });
});

describe("ruleta: sin trabarse ni amagar en quien ya ganó", () => {
  /** Las unidades tomadas de cada semilla: las de al lado del ganador (las que el avance tocaría), solas o juntas, u otras. */
  function tomadosDe(seed: number, ganador: number, ciclo: number): Set<number> {
    const m = (x: number): number => ((x % ciclo) + ciclo) % ciclo;
    const opciones = [[m(ganador - 1)], [m(ganador - 2)], [m(ganador - 1), m(ganador - 2)], [m(ganador + 3), m(ganador - 1)]];
    return new Set((opciones[seed % opciones.length] ?? []).filter((x) => x !== ganador));
  }

  it.each([
    ["el giro de siempre", COMPLETO],
    ["un giro de lugar", TIEMPOS_LUGAR],
    ["el último giro", TIEMPOS_ULTIMO],
  ] as [string, TiemposGiro][])("%s: el gajo de la parada falsa y el de la traba nunca son de quien ya ganó, y para en el ganador", (_nombre, ti) => {
    let evitados = 0;
    const fallas: string[] = [];
    for (const n of [3, 5, 8, 12, 18, 24, 40, 200]) {
      for (let seed = 1; seed <= 300; seed++) {
        for (const falsa of [false, true]) {
          const ciclo = n > 24 ? 24 : n;
          const ganador = (seed * 7) % ciclo;
          const tomados = tomadosDe(seed, ganador, ciclo);
          const libre = giro(n, seed, falsa, ti);
          const r = giro(n, seed, falsa, ti, tomados);
          const caso = `n ${n} semilla ${seed}${falsa ? " con amague" : ""}`;
          if (tomados.has(r.quien(r.gajo(ti.hold)))) fallas.push(`${caso}: se traba en quien ya ganó`);
          if (r.quien(r.gajo(ti.lock)) !== r.ganador) fallas.push(`${caso}: no para en el ganador`);
          if (tomados.has(libre.quien(libre.gajo(ti.hold)))) evitados++;
        }
      }
    }
    expect(fallas.slice(0, 5)).toEqual([]);
    // La prueba de verdad toca los casos: sin evitar, la rueda se habría trabado muchas veces en quien ya ganó.
    expect(evitados).toBeGreaterThan(500);
  });

  /** Unas unidades tomadas, de la semilla: de una hasta todas menos dos (la del ganador queda libre). */
  function tomadosAlAzar(seed: number, ganador: number, ciclo: number): Set<number> {
    const rng = rngOf(seed + 5000);
    const otros = Array.from({ length: ciclo }, (_, i) => i).filter((i) => i !== ganador);
    for (let i = otros.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [otros[i], otros[j]] = [otros[j] as number, otros[i] as number];
    }
    return new Set(otros.slice(0, 1 + Math.floor(rng() * Math.max(1, ciclo - 2))));
  }

  it.each([
    ["el giro de siempre (un Siguiente premio)", COMPLETO],
    ["un giro de lugar", TIEMPOS_LUGAR],
    ["el último giro", TIEMPOS_ULTIMO],
  ] as [string, TiemposGiro][])("%s: no sale de lo medido aunque estén tomados casi todos", (_nombre, ti) => {
    // Hasta la revisión de la rama (vuelta 2), L crecía sin techo para pasar por encima de los tomados: 180 gajos, y el
    // último tramo arrancando 1,66 veces más rápido que a fondo. Ahora crece solo mientras el último tramo aguanta lo
    // medido: arranca a menos de 0,75 de la velocidad a fondo y deja 1,2 s (en el reloj del giro) para nombrar. En el
    // caso raro (una racha larga de tomados que con eso no entra, vuelta 3) avanza igual con su arrastre propio: ahí se
    // acepta que arranque más rápido y que deje menos para nombrar, pero nunca más rápido que a fondo.
    const fallas: string[] = [];
    let mayorL = 0;
    let forzados = 0;
    for (const n of [4, 5, 8, 12, 18, 40, 200]) {
      for (let seed = 1; seed <= 150; seed++) {
        for (const falsa of [false, true]) {
          const ciclo = n > 24 ? 24 : n;
          const tomados = tomadosAlAzar(seed, (seed * 7) % ciclo, ciclo);
          const r = giro(n, seed, falsa, ti, tomados);
          const caso = `n ${n} semilla ${seed} con ${tomados.size} tomados${falsa ? " con amague" : ""}`;
          mayorL = Math.max(mayorL, r.m.L);
          if (r.m.L > L_LIMITE + 1e-9) fallas.push(`${caso}: le faltan ${r.m.L.toFixed(1)} gajos al empezar el último tramo`);
          if (r.quien(r.gajo(ti.lock)) !== r.ganador) fallas.push(`${caso}: no para en el ganador`);
          if (tomados.has(r.quien(r.gajo(ti.hold)))) fallas.push(`${caso}: se traba en quien ya ganó`);
          if (r.m.forzado) forzados++;
          const arranque = r.m.speed(ti.creep + 0.01);
          if (arranque >= (r.m.forzado ? W0 : 0.75 * W0)) fallas.push(`${caso}: el último tramo arranca a ${arranque.toFixed(1)} gajos por segundo`);
          const hasta = falsa ? ti.hold : ti.lock;
          for (let t = ti.creep; t + 0.05 <= hasta; t += 0.05) if (r.m.speed(t + 0.05) > r.m.speed(t) + 1e-9) fallas.push(`${caso}: acelera en el último tramo`);
          let antes = 0;
          for (let t = 0; t <= ti.lock + 0.5; t += 0.02) {
            if (r.m.pos(t) < antes - 1e-9) fallas.push(`${caso}: va para atrás`);
            antes = r.m.pos(t);
          }
          // La ventana para nombrar (a menos de 2,5 gajos por segundo), en el reloj del giro, salvo en el caso raro.
          if (!r.m.forzado && hasta - bajaDe(r.m, 2.5, ti.creep, hasta) < 1.2) fallas.push(`${caso}: deja menos de 1,2 s para nombrar`);
          // Sin parada falsa, la forma de siempre o más, también en el caso raro y en su extremo (vuelta 4: con 0,25 frenaba
          // en seco; vuelta 5: el extremo bajaba hasta 0,49), y se para despacio: 0,2 s antes de pararse va a menos de 1,5
          // gajos por segundo.
          if (!falsa) {
            if (r.m.forma < 1 - 1e-9) fallas.push(`${caso}: forma ${r.m.forma.toFixed(3)} con ${r.m.despues.toFixed(1)} gajos después de trabarse`);
            if (r.m.speed(ti.lock - 0.2) >= 1.5) fallas.push(`${caso}: 0,2 s antes de pararse va a ${r.m.speed(ti.lock - 0.2).toFixed(2)} gajos por segundo`);
          }
        }
      }
    }
    expect(fallas.slice(0, 5)).toEqual([]);
    // Y crece de verdad para pasar por encima de los tomados, y el caso raro aparece (si no, la prueba no mira lo que dice
    // mirar).
    expect(mayorL).toBeGreaterThan(L_TOPE);
    expect(forzados).toBeGreaterThan(0);
  });

  it("sin libres aparte de quien gana, se traba en el gajo de quien gana, nunca en el de un tomado", () => {
    // Vuelta 4: con todos tomados menos quien gana, el recorte que deja la traba adentro del gajo que gana se había perdido,
    // y el piso del arrastre la dejaba en el gajo de antes, de un tomado (17 de 12.600 giros).
    const fallas: string[] = [];
    let casos = 0;
    for (const ti of [COMPLETO, TIEMPOS_LUGAR, TIEMPOS_ULTIMO]) {
      for (const n of [3, 5, 8, 12, 18, 40, 200]) {
        for (let seed = 1; seed <= 300; seed++) {
          for (const falsa of [false, true]) {
            const ciclo = n > 24 ? 24 : n;
            const ganador = (seed * 7) % ciclo;
            const tomados = new Set(Array.from({ length: ciclo }, (_, i) => i).filter((i) => i !== ganador));
            const r = giro(n, seed, falsa, ti, tomados);
            const caso = `n ${n} semilla ${seed}${falsa ? " con amague" : ""}`;
            if (r.quien(r.gajo(ti.hold)) !== r.ganador) fallas.push(`${caso}: se traba en ${r.quien(r.gajo(ti.hold))}`);
            if (r.quien(r.gajo(ti.lock)) !== r.ganador) fallas.push(`${caso}: no para en el ganador`);
            casos++;
          }
        }
      }
    }
    expect(fallas.slice(0, 5)).toEqual([]);
    expect(casos).toBeGreaterThan(10_000);
  });

  it("si se queda en el trabado o avanza se decide como sin tomados, con el mismo azar", () => {
    // La decisión de la revisión de la rama (vuelta 3): cuántos están tomados no cambia nunca si se queda. Con alguien
    // libre además de quien gana, se queda exactamente cuando se quedaba sin nadie tomado; avanza siempre que avanzaba.
    const distintos: string[] = [];
    let avances = 0;
    for (const ti of [COMPLETO, TIEMPOS_LUGAR, TIEMPOS_ULTIMO]) {
      for (const n of [3, 4, 5, 8, 12, 18, 40, 200]) {
        for (let seed = 1; seed <= 150; seed++) {
          for (const falsa of [false, true]) {
            const ciclo = n > 24 ? 24 : n;
            const tomados = tomadosAlAzar(seed, (seed * 7) % ciclo, ciclo);
            if (tomados.size >= ciclo - 1) continue;
            const sin = giro(n, seed, falsa, ti);
            const con = giro(n, seed, falsa, ti, tomados);
            const queda = (r: ReturnType<typeof giro>): boolean => (falsa ? r.m.seQueda : r.m.gajosDespues === 0);
            if (queda(sin) !== queda(con)) distintos.push(`n ${n} semilla ${seed}${falsa ? " con amague" : ""}: sin tomados ${queda(sin) ? "se queda" : "avanza"}, con ${tomados.size} ${queda(con) ? "se queda" : "avanza"}`);
            if (!queda(con)) avances++;
          }
        }
      }
    }
    expect(distintos.slice(0, 5)).toEqual([]);
    expect(avances).toBeGreaterThan(1000);
  });

  it("sin nadie tomado, evitar no cambia nada", () => {
    for (const ti of [COMPLETO, TIEMPOS_LUGAR, TIEMPOS_ULTIMO]) {
      for (const seed of [3, 8, 21]) {
        const a = giro(18, seed, seed % 2 === 0, ti);
        const b = giro(18, seed, seed % 2 === 0, ti, new Set());
        for (let t = 0; t <= ti.lock; t += 0.25) expect(b.m.pos(t)).toBe(a.m.pos(t));
      }
    }
  });
});

/**
 * Un giro como lo arma `wheel-lugares.ts`, con los gajos de quien gana fuera de la cuenta de libres (`propio`), en la
 * rueda de `n` personas con `rep` gajos cada una (con 1, sin repetir gajos; con más de veinticuatro, en grupos).
 */
function giroCon(n: number, rep: number, seed: number, falsa: boolean, ti: TiemposGiro, tomados: ReadonlySet<number>) {
  const rng = rngOf(seed);
  const ciclo = n > 24 ? 24 : n;
  const segs = n > 24 ? 24 : n * rep;
  const quien = (g: number): number => ((g % ciclo) + ciclo) % ciclo;
  const ganador = (seed * 7) % ciclo;
  const startSeg = rng() * segs;
  const winSeg = ganador + ciclo * Math.floor(rng() * (segs / ciclo));
  const landing = winSeg + 0.5 + (rng() - 0.5) * 0.6;
  const evitar = tomados.size ? { evitar: (k: number): boolean => tomados.has(quien(Math.floor(landing) - k)), propio: (k: number): boolean => quien(Math.floor(landing) - k) === ganador } : {};
  const m = planWheelMotion({ segs, ciclo, startSeg, landing, falsa, rng, tiempos: ti, ...evitar });
  return { m, ciclo, ganador, quien, gajo: (t: number): number => Math.floor(startSeg + m.pos(t)) };
}

const otrosQue = (g: number, c: number): number[] => Array.from({ length: c }, (_, i) => i).filter((i) => i !== g);
const barajar = (rng: () => number, xs: number[]): number[] => {
  const o = [...xs];
  for (let i = o.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [o[i], o[j]] = [o[j] as number, o[i] as number];
  }
  return o;
};
/** Los tomados de cada patrón, de la semilla: nunca quien gana. */
const PATRONES: [string, (rng: () => number, g: number, c: number) => Set<number>][] = [
  ["nadie", () => new Set()],
  // Una racha de tomados justo detrás de quien gana, que deja uno, dos o tres libres.
  ["una racha larga", (rng, g, c) => new Set(Array.from({ length: Math.max(1, c - 2 - Math.floor(rng() * 3)) }, (_, i) => (((g - 1 - i) % c) + c) % c))],
  [
    "un solo libre",
    (rng, g, c) => {
      const otros = otrosQue(g, c);
      const libre = otros[Math.floor(rng() * otros.length)];
      return new Set(otros.filter((i) => i !== libre));
    },
  ],
  ["el 80 % tomado", (rng, g, c) => new Set(barajar(rng, otrosQue(g, c)).slice(0, Math.min(c - 2, Math.round(0.8 * (c - 1)))))],
  ["el 95 % tomado", (rng, g, c) => new Set(barajar(rng, otrosQue(g, c)).slice(0, Math.min(c - 2, Math.round(0.95 * (c - 1)))))],
  ["todos menos quien gana", (_rng, g, c) => new Set(otrosQue(g, c))],
];
/** Las ruedas: con 8 y 12 personas, con y sin repetir gajos; con 18 y 24, sin repetir; con 40, en grupos. */
const RUEDAS: [number, number][] = [
  [8, 1],
  [8, 3],
  [12, 1],
  [12, 2],
  [18, 1],
  [24, 1],
  [40, 1],
];

/** Lo que más frena en el último tramo, en gajos por segundo cada segundo, mirado cada 1/240 s. */
function frenadoMaximo(m: { speed(t: number): number }, ti: TiemposGiro): number {
  const dt = 1 / 240;
  let max = 0;
  for (let t = ti.creep; t + dt <= ti.lock; t += dt) max = Math.max(max, (m.speed(t) - m.speed(t + dt)) / dt);
  return max;
}

describe("ruleta: el caso raro y su extremo", () => {
  it.each([
    ["el giro de siempre (un Siguiente premio)", COMPLETO],
    ["un giro de lugar", TIEMPOS_LUGAR],
    ["el último giro", TIEMPOS_ULTIMO],
  ] as [string, TiemposGiro][])("%s: con rachas largas y casi todos tomados, nunca frena en seco ni más fuerte que un giro normal", (_nombre, ti) => {
    // Vuelta 5 de la revisión de la rama: en el extremo del caso raro la forma bajaba hasta 0,49 y la rueda frenaba en
    // seco (123,6 gajos por segundo cada segundo contra 17,1 de un giro normal). Ahora la forma nunca baja de la de
    // siempre: el extremo va en dos partes y frena desde la traba (`enDosPartes`).
    const resto = (ti.lock - ti.hold) / (ti.lock - ti.creep);
    const Dc = ti.lock - ti.creep;
    const fallas: string[] = [];
    let normal = 0;
    const forzados: { caso: string; frena: number }[] = [];
    const extremosPorN = new Map<number, number>();
    for (const [n, rep] of RUEDAS) {
      for (const [patron, tomar] of PATRONES) {
        for (let seed = 1; seed <= 100; seed++) {
          for (const falsa of [false, true]) {
            const ciclo = n > 24 ? 24 : n;
            const tomados = tomar(rngOf(seed + 7000), (seed * 7) % ciclo, ciclo);
            const r = giroCon(n, rep, seed, falsa, ti, tomados);
            const caso = `n ${n}${rep > 1 ? ` con ${rep} gajos cada una` : ""}, ${patron}, semilla ${seed}${falsa ? " con amague" : ""}`;
            if (r.quien(r.gajo(ti.lock)) !== r.ganador) fallas.push(`${caso}: no para en el ganador`);
            if (tomados.has(r.quien(r.gajo(ti.hold)))) fallas.push(`${caso}: se traba en quien ya ganó`);
            if (r.m.speed(ti.creep + 0.01) >= W0) fallas.push(`${caso}: el último tramo arranca a ${r.m.speed(ti.creep + 0.01).toFixed(1)} gajos por segundo`);
            const hasta = falsa ? ti.hold : ti.lock;
            for (let t = ti.creep; t + 0.02 <= hasta; t += 0.02) {
              if (r.m.speed(t + 0.02) > r.m.speed(t) + 1e-9) {
                fallas.push(`${caso}: acelera en el último tramo a los ${t.toFixed(2)} s`);
                break;
              }
            }
            if (falsa) continue;
            // Sin saltos de velocidad, tampoco en la traba, donde se empalman las dos partes del extremo.
            if (Math.abs(r.m.speed(ti.hold - 1e-7) - r.m.speed(ti.hold + 1e-7)) > 1e-3) fallas.push(`${caso}: salta la velocidad al trabarse`);
            // La forma de siempre o más, y se para despacio: 0,2 s antes de pararse, a menos de 1,5 gajos por segundo.
            if (r.m.forma < 1 - 1e-9) fallas.push(`${caso}: forma ${r.m.forma.toFixed(3)}`);
            if (r.m.speed(ti.lock - 0.2) >= 1.5) fallas.push(`${caso}: 0,2 s antes de pararse va a ${r.m.speed(ti.lock - 0.2).toFixed(2)} gajos por segundo`);
            const frena = frenadoMaximo(r.m, ti);
            if (!r.m.forzado) normal = Math.max(normal, frena);
            else forzados.push({ caso, frena });
            // El extremo es exactamente cuando sumar vueltas haría arrancar más rápido que a fondo: con una sola curva desde
            // el último tramo, la primera cantidad de vueltas enteras que llega a la forma de siempre arranca más rápido.
            const formaDeUnaCurva = (l: number): number => Math.log(l / r.m.despues) / Math.log(1 / resto) - 1;
            const span = ciclo * Math.ceil(8 / ciclo);
            if (r.m.extremo) {
              extremosPorN.set(n, (extremosPorN.get(n) ?? 0) + 1);
              let l = r.m.L;
              while (formaDeUnaCurva(l) < 1) l += span;
              while (l - span >= L_MIN && formaDeUnaCurva(l - span) >= 1) l -= span;
              const arranque = ((formaDeUnaCurva(l) + 1) * l) / Dc;
              if (arranque <= W0) fallas.push(`${caso}: va en dos partes, y con la forma de siempre arrancaba a ${arranque.toFixed(1)}`);
            } else if (r.m.forzado && Math.abs(formaDeUnaCurva(r.m.L) - r.m.forma) > 1e-9) {
              fallas.push(`${caso}: forzado sin extremo, y no frena con una sola curva`);
            }
          }
        }
      }
    }
    expect(fallas.slice(0, 5)).toEqual([]);
    // Ninguno forzado frena más fuerte que el giro normal que más frena, en estos mismos tramos.
    const peor = forzados.reduce((a, b) => (b.frena > a.frena ? b : a), { caso: "ninguno", frena: 0 });
    expect(peor.frena, `${peor.caso}: frena ${peor.frena.toFixed(2)} contra ${normal.toFixed(2)} de un giro normal`).toBeLessThanOrEqual(normal);
    // Y la prueba mira lo que dice mirar: forzados, extremos, y extremos sin grupos con 12 y 18 personas.
    expect(forzados.length).toBeGreaterThan(200);
    expect(extremosPorN.get(12) ?? 0).toBeGreaterThan(0);
    expect(extremosPorN.get(18) ?? 0).toBeGreaterThan(10);
  });
});

describe("ruleta: el avance después de la parada falsa con quien ya ganó", () => {
  /** Como en la cadena de un show de varios premios: uno o dos tomados, la mitad de las veces uno justo detrás de quien gana. */
  const comoEnLaCadena = (rng: () => number, g: number, c: number): Set<number> => {
    const otros = barajar(rng, otrosQue(g, c));
    const tomados = new Set<number>();
    if (rng() < 0.5) tomados.add((((g - 1) % c) + c) % c);
    const cuantos = 1 + Math.floor(rng() * 2);
    while (tomados.size < cuantos && otros.length) tomados.add(otros.pop() as number);
    return tomados;
  };
  const patrones: [string, (rng: () => number, g: number, c: number) => Set<number>][] = [...PATRONES, ["como en la cadena", comoEnLaCadena]];
  /** Con 4 y 5 personas, las ruedas donde la cadena avanza más después del amague; y las de siempre. */
  const ruedas: [number, number][] = [[4, 6], [5, 5], ...RUEDAS];
  /**
   * Lo que la prueba tiene que ver en cada reloj, cerca de lo medido con la regla de la vuelta 7 (si amaga lo decide lo que
   * se ve desde todos los gajos encendidos): avances de más de cuatro gajos (hay 498, 18 y 289) y, de los 4.500 sustos con
   * tomados, los que dejan de amagar (1.935, 3.411 y 2.620). Decidiéndolo desde el señuelo de cada ganador eran 1.147, 2.589
   * y 1.803: el piso avisa si se vuelve a esa regla.
   */
  const MEDIDO = new Map<TiemposGiro, { largos: number; sinAmague: [number, number] }>([
    [COMPLETO, { largos: 420, sinAmague: [1750, 2150] }],
    [TIEMPOS_LUGAR, { largos: 15, sinAmague: [3100, 3750] }],
    [TIEMPOS_ULTIMO, { largos: 245, sinAmague: [2350, 2900] }],
  ]);

  it.each([
    ["en un Siguiente premio", COMPLETO],
    ["en un giro de lugar de la cadena", TIEMPOS_LUGAR],
    ["en el último giro de la cadena", TIEMPOS_ULTIMO],
  ] as [string, TiemposGiro][])("%s: se destraba antes si hace falta, frena parejo y llega despacio", (_nombre, ti) => {
    // Revisión de la rama, vuelta 5: después del amague la rueda avanzaba con una joroba en tiempo fijo, y con una racha de
    // tomados frenaba en seco (41,6 gajos por segundo cada segundo en un Siguiente premio, 53,5 en la cadena). Ahora frena
    // como el último tramo. Vuelta 6: cuánto dura la parada sale solo de lo que se ve desde el señuelo
    // (`vistaDesdeElSenuelo`), se quede o avance, y se acorta hasta `paradaMinima`. Vuelta 7: si desde algún gajo encendido
    // ni así entra (`vistaMasLarga`), ese giro no amaga (`sinAmague`), gane quien gane: se arma sin parada falsa y termina
    // con la traba de siempre.
    const fallas: string[] = [];
    let normal = 0;
    /** Lo que frena cada giro que se ve con quien ya ganó y el arco del amague: con amague, o sin él si no entraba. */
    const vistos: { caso: string; frena: number }[] = [];
    let acortadas = 0;
    let acortadasQueSeQuedan = 0;
    let largos = 0;
    let sinAmague = 0;
    /** La parada de cada vista desde el señuelo: tiene que ser la misma, se quede o avance. */
    const paradaDeLaVista = new Map<number, number>();
    for (const [n, rep] of ruedas) {
      for (const [patron, tomar] of patrones) {
        for (let seed = 1; seed <= 100; seed++) {
          for (const falsa of [false, true]) {
            const ciclo = n > 24 ? 24 : n;
            const tomados = tomar(rngOf(seed + 9000), (seed * 7) % ciclo, ciclo);
            const r = giroCon(n, rep, seed, falsa, ti, tomados);
            const caso = `n ${n}${rep > 1 ? ` con ${rep} gajos cada una` : ""}, ${patron}, semilla ${seed}${falsa ? " con amague" : ""}`;
            if (!tomados.size || (!falsa && !r.m.forzado)) {
              // Lo que frena un giro normal: sin nadie tomado, con amague o sin él, y con tomados sin amague ni el caso raro.
              normal = Math.max(normal, frenadoMaximo(r.m, ti));
              if (!tomados.size && falsa && (r.m.destraba !== ti.hold + ti.falsa || r.m.formaAlFinal !== 1 || r.m.sinAmague)) fallas.push(`${caso}: sin nadie tomado, la parada falsa cambió`);
              continue;
            }
            // Una parada falsa pide dos o más todavía en juego, como en `planGiro`.
            if (!falsa || tomados.size >= ciclo - 1) continue;
            if (r.m.sinAmague) {
              // No entra ni con la parada más corta: quien arma el giro lo vuelve a armar sin amague, con la traba de siempre.
              sinAmague++;
              // Como en la cadena amaga siempre, con cualquier rueda. La única excepción es un giro de lugar con 4 personas y
              // dos tomados, que en la cadena no existe: el giro de lugar es siempre el 2.º de tres (`GIROS_MAX`), con un solo
              // tomado. Ahí, con 6 gajos por persona y la mitad de la rueda apagada, desde algún gajo encendido se ven 6,65 o
              // 7,65 gajos, que no entran en el 1,25 s que queda después de la parada más corta (5,65 sí): no amaga ninguno de
              // los 45 giros con dos tomados. En el último giro, con 1,6 s, amagan todos.
              const noExisteEnLaCadena = ti === TIEMPOS_LUGAR && tomados.size === 2 && n === 4;
              if (patron === "como en la cadena" && !noExisteEnLaCadena) fallas.push(`${caso}: como en la cadena deja de amagar`);
              const t = giroCon(n, rep, seed, false, ti, tomados);
              if (t.quien(t.gajo(ti.lock)) !== t.ganador) fallas.push(`${caso}, sin amague: no para en el ganador`);
              if (tomados.has(t.quien(t.gajo(ti.hold)))) fallas.push(`${caso}, sin amague: se traba en quien ya ganó`);
              if (t.m.forma < 1 - 1e-9) fallas.push(`${caso}, sin amague: forma ${t.m.forma}`);
              if (t.m.speed(ti.lock - 0.2) >= 1.5) fallas.push(`${caso}, sin amague: 0,2 s antes de pararse va a ${t.m.speed(ti.lock - 0.2).toFixed(2)}`);
              vistos.push({ caso: `${caso}, sin amague`, frena: frenadoMaximo(t.m, ti) });
              continue;
            }
            if (r.quien(r.gajo(ti.lock)) !== r.ganador) fallas.push(`${caso}: no para en el ganador`);
            if (tomados.has(r.quien(r.gajo(ti.hold)))) fallas.push(`${caso}: amaga en quien ya ganó`);
            const pausa = r.m.destraba - ti.hold;
            if (pausa < paradaMinima(ti) - 1e-9 || pausa > ti.falsa + 1e-9) fallas.push(`${caso}: la parada dura ${pausa.toFixed(3)}`);
            // La hora de destrabarse sale solo de lo que se ve desde el señuelo: la misma, se quede o avance.
            const segs = n > 24 ? 24 : n * rep;
            const vista = vistaDesdeElSenuelo(segs, ciclo, r.gajo(ti.hold), (g) => tomados.has(r.quien(g)));
            const antes0 = paradaDeLaVista.get(vista);
            if (antes0 === undefined) paradaDeLaVista.set(vista, pausa);
            else if (Math.abs(antes0 - pausa) > 1e-12) fallas.push(`${caso}: con la vista ${vista} se destraba a otra hora (${pausa.toFixed(3)} contra ${antes0.toFixed(3)})`);
            if (pausa < ti.falsa - 1e-9) {
              acortadas++;
              if (r.m.seQueda) acortadasQueSeQuedan++;
            }
            // Quieta durante la parada.
            if (Math.abs(r.m.pos(r.m.destraba - 1e-6) - r.m.pos(ti.hold)) > 1e-9) fallas.push(`${caso}: se mueve durante la parada`);
            if (r.m.seQueda) {
              vistos.push({ caso, frena: frenadoMaximo(r.m, ti) });
              continue;
            }
            if (r.m.despues > 4) largos++;
            // Después, nunca para atrás, y termina a la hora de siempre donde tiene que terminar.
            let antes = r.m.pos(r.m.destraba);
            for (let t = r.m.destraba; t <= ti.lock + 0.05; t += 0.01) {
              const p = r.m.pos(t);
              if (p < antes - 1e-9 || r.m.speed(t) < 0) {
                fallas.push(`${caso}: va para atrás a los ${t.toFixed(2)}`);
                break;
              }
              antes = p;
            }
            if (Math.abs(r.m.pos(ti.lock) - r.m.total) > 1e-9) fallas.push(`${caso}: no termina en su lugar a la hora de siempre`);
            // La forma de 1 en adelante, y despacio al final: 0,2 s antes de pararse, a menos de 1,5 gajos por segundo.
            if (r.m.formaAlFinal < 1) fallas.push(`${caso}: forma ${r.m.formaAlFinal}`);
            if (r.m.speed(ti.lock - 0.2) >= 1.5) fallas.push(`${caso}: 0,2 s antes de pararse va a ${r.m.speed(ti.lock - 0.2).toFixed(2)} gajos por segundo`);
            vistos.push({ caso, frena: frenadoMaximo(r.m, ti) });
          }
        }
      }
    }
    expect(fallas.slice(0, 5)).toEqual([]);
    // Ninguno de los que se ven, con amague o sin él, frena más que el giro normal que más frena en estos tramos.
    const peor = vistos.reduce((a, b) => (b.frena > a.frena ? b : a), { caso: "ninguno", frena: 0 });
    expect(peor.frena, `${peor.caso}: frena ${peor.frena.toFixed(2)} contra ${normal.toFixed(2)} de un giro normal`).toBeLessThanOrEqual(normal);
    // Y la prueba mira lo que dice mirar: avances largos, paradas acortadas y giros que dejan de amagar, cerca de lo medido.
    const medido = MEDIDO.get(ti) as { largos: number; sinAmague: [number, number] };
    expect(largos).toBeGreaterThan(medido.largos);
    expect(acortadas).toBeGreaterThan(20);
    expect(acortadasQueSeQuedan).toBeGreaterThan(5);
    expect(sinAmague).toBeGreaterThan(medido.sinAmague[0]);
    expect(sinAmague).toBeLessThan(medido.sinAmague[1]);
  });
});

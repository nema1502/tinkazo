import { describe, expect, it } from "vitest";
// @ts-expect-error La estadística del auditor de delatores, JavaScript sin tipos.
import { colaNormal, evaluarRegla, evaluarSenal, veredicto, veredictoP } from "../../../scripts/lib/delatores.mjs";
import { select } from "../../protocol/select";
import { writeStory } from "../drama";
import { gajoDe, repartir } from "../wheel-layout";
import { sembrar, semillaDe } from "./kit/azar";
import { COMPLETO, T_CREEP, TIEMPOS_LUGAR, TIEMPOS_ULTIMO, sePuedeNombrar } from "./wheel-beats";
import { planWheelMotion } from "./wheel-motion";
import { CORRE_LA_FLECHA, azarDelLugar, flechasA, flechasDeLosPremios, flechasEnteras, gajoTomado, personasDe, planGiro, ruedaDe, unidadDe, type PlanDeGiro, type Rueda } from "./wheel-lugares";

/**
 * El plan del giro de la ruleta (`wheel-lugares.ts`): el de siempre con uno o con varios premios, el de cada Siguiente premio con su
 * propio azar, y las flechas de los premios de más. Nada de lo que se ve antes del final de cada giro dice quién gana.
 */

type Veredicto = { veredicto: string; p: number; sentido: string | null };
const evaluar = evaluarSenal as (familia: Record<string, { acierta: boolean; azar: number }[]>, opciones?: { tamano?: boolean }) => Veredicto & { mejor: { nombre: string; tasa: number; azar: number } | null };
const juzgar = veredicto as (r: unknown, m?: number, opciones?: { tamano?: boolean }) => Veredicto;
const medir = evaluarRegla as (obs: { acierta: boolean; azar: number }[]) => { n: number; tasa: number; azar: number };
const cola = colaNormal as (z: number) => number;
const porP = veredictoP as (p: number) => string;

const hex = (rng: () => number): string => Array.from({ length: 64 }, () => Math.floor(rng() * 16).toString(16)).join("");
const bytes = (h: string): Uint8Array => Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16));
/** La huella de la lista de la escena fija: el resultado depende de la ronda, que es lo que cambia en cada prueba. */
const HUELLA = bytes("32e2099c7a8dde7b6892523dc7d3e34ac06a972fd67f142186c58dced51a21ef");

/** Un azar que anota cada número que entrega. */
function anotado(seed: number): { rng: () => number; dados: number[] } {
  const base = sembrar(seed);
  const dados: number[] = [];
  return { rng: () => { const x = base(); dados.push(x); return x; }, dados };
}

/** El giro como lo calculaba `wheel.ts` antes de que hubiera Siguiente premio, paso por paso. */
function primerGiroDeHoy(rng: () => number, n: number, ganador: number) {
  const SEGS = 24;
  const story = writeStory(rng, Math.max(2, n), ganador % Math.max(2, n));
  const falsa = story.arc === "susto" && n >= 2;
  const grupos = n > SEGS ? repartir(n) : null;
  const rep = n <= 12 ? Math.max(1, Math.round(SEGS / n)) : 1;
  const segs = grupos ? SEGS : n * rep;
  const ganUnit = grupos ? gajoDe(grupos, ganador) : ganador;
  const startSeg = rng() * segs;
  const winSeg = grupos ? ganUnit : ganador + n * Math.floor(rng() * rep);
  const landing = winSeg + 0.5 + (rng() - 0.5) * 0.6;
  const mov = planWheelMotion({ segs, ciclo: grupos ? segs : n, startSeg, landing, falsa, rng });
  return { arco: story.arc, falsa, startSeg, winSeg, landing, mov };
}

/** Los ganadores de una ronda, con la selección del protocolo. */
const ganadores = (ronda: string, n: number, k: number): number[] => select(bytes(ronda), HUELLA, n, k);

/** Los giros de un sorteo de a un premio: el primero con el azar del estadio y cada Siguiente premio con el de su lugar y los anteriores tomados. */
function show(ronda: string, n: number, premios: number): { rueda: Rueda; winners: number[]; giros: PlanDeGiro[] } {
  const rueda = ruedaDe(n);
  const winners = ganadores(ronda, n, premios);
  const primero = planGiro({ rng: sembrar(semillaDe(ronda)), rueda, ganador: winners[0] as number });
  const giros = winners.slice(1, 3).map((ganador, k) => planGiro({ rng: azarDelLugar(ronda, k + 2), rueda, ganador, tomados: new Set(winners.slice(0, k + 1)) }));
  return { rueda, winners, giros: [primero, ...giros] };
}

/** Dónde está la flecha a la hora `t` de un giro, en gajos. */
const flecha = (g: PlanDeGiro, t: number): number => g.startSeg + g.mov.pos(t);

/**
 * Lo que dice el relator en un giro, como `wheel.ts`: desde 0,6 s después de empezar el último tramo y hasta trabarse, el
 * gajo que pasa a paso de hombre (menos de 2,5 gajos por segundo), sin los de quien ya ganó, y en la parada falsa el
 * señuelo. Devuelve el
 * último nombrado, el señuelo, el gajo trabado y el del arranque del último tramo.
 */
function relato(r: Rueda, g: PlanDeGiro): { ultimo: number | null; senuelo: number | null; trabado: number; trabadoSeg: number; creep: number; creepSeg: number } {
  const ti = g.tiempos;
  // Las reglas de `wheel.ts`, del mismo módulo (`wheel-beats.ts`): lo que se mide es lo que se dice.
  const unidadEn = (t: number): number => unidadDe(r, Math.floor(flecha(g, t)));
  const creepSeg = Math.floor(flecha(g, ti.creep));
  const creep = unidadDe(r, creepSeg);
  let nombrado = creep;
  let ultimo: number | null = null;
  for (let t = ti.creep; t < ti.hold; t += 1 / 60) {
    const cur = unidadEn(t);
    if (cur === nombrado) continue;
    const sePuede = sePuedeNombrar(ti, t, g.mov.speed(t));
    if (sePuede) {
      nombrado = cur;
      if (!gajoTomado(r, Math.floor(flecha(g, t)), g.tomados)) ultimo = cur;
    }
  }
  const trabadoSeg = Math.floor(flecha(g, ti.hold));
  const trabado = unidadDe(r, trabadoSeg);
  const senuelo = g.falsa ? trabado : null;
  return { ultimo: senuelo ?? ultimo, senuelo, trabado, trabadoSeg, creep, creepSeg };
}

describe("el plan de cada giro", () => {
  it("el giro gasta el azar del estadio exactamente como siempre", () => {
    for (const n of [2, 3, 5, 8, 12, 18, 24, 40, 200]) {
      for (let seed = 1; seed <= 60; seed++) {
        const ganador = (seed * 13) % n;
        const a = anotado(seed * 977 + n);
        const b = anotado(seed * 977 + n);
        const nuevo = planGiro({ rng: a.rng, rueda: ruedaDe(n), ganador });
        const viejo = primerGiroDeHoy(b.rng, n, ganador);
        expect(a.dados).toEqual(b.dados);
        expect([nuevo.arco, nuevo.falsa, nuevo.startSeg, nuevo.winSeg, nuevo.landing]).toEqual([viejo.arco, viejo.falsa, viejo.startSeg, viejo.winSeg, viejo.landing]);
        for (let t = 0; t <= 18; t += 0.7) expect(nuevo.mov.pos(t)).toBe(viejo.mov.pos(t));
      }
    }
  });

  it("con uno o con varios premios el giro es el mismo, cuadro por cuadro: las flechas de más no gastan azar", () => {
    const gen = sembrar(77);
    for (let i = 0; i < 40; i++) {
      const ronda = hex(gen), rueda = ruedaDe(18), winners = ganadores(ronda, 18, 5), conCinco = anotado(semillaDe(ronda));
      const primero = planGiro({ rng: conCinco.rng, rueda, ganador: winners[0] as number }), gastados = conCinco.dados.length;
      flechasDeLosPremios({ rueda, winners, landing: primero.landing, flechas: 5 });
      expect(conCinco.dados.length).toBe(gastados);
      const conUno = planGiro({ rng: sembrar(semillaDe(ronda)), rueda, ganador: winners[0] as number });
      expect(conUno.landing).toBe(primero.landing);
      for (let t = 0; t <= 18; t += 0.9) expect(conUno.mov.pos(t)).toBe(primero.mov.pos(t));
    }
  });

  it("cada giro para en quien gana su premio, o en su grupo, y nunca se traba en quien ya ganó", () => {
    const gen = sembrar(4242);
    for (const n of [3, 4, 5, 8, 12, 18, 24, 25, 60, 200]) {
      for (let i = 0; i < 80; i++) {
        const ronda = hex(gen);
        const premios = Math.min(5, n - 1);
        const s = show(ronda, n, premios);
        expect(s.giros).toHaveLength(Math.min(3, premios));
        s.giros.forEach((g, k) => {
          const fin = Math.floor(flecha(g, g.tiempos.lock));
          expect(personasDe(s.rueda, unidadDe(s.rueda, fin))).toContain(s.winners[k]);
          expect(g.ganador).toBe(s.winners[k]);
          expect(g.tiempos).toBe(COMPLETO);
          expect([...g.tomados].sort()).toEqual(s.winners.slice(0, k).sort());
          if (k > 0) expect(gajoTomado(s.rueda, Math.floor(flecha(g, g.tiempos.hold)), g.tomados)).toBe(false);
        });
      }
    }
  });

  it("cada Siguiente premio gira con el azar de su lugar: no es un calco del primero ni se traba en quien ya ganó", () => {
    // El show de un premio del lugar k (`lugarDelShow`): los tramos de siempre, el azar del lugar y los anteriores tomados.
    const gen = sembrar(31337);
    let iguales = 0;
    let rondas = 0;
    for (const n of [5, 18, 60]) {
      const rueda = ruedaDe(n);
      for (let i = 0; i < 120; i++) {
        const ronda = hex(gen);
        const w = ganadores(ronda, n, 3);
        const primero = planGiro({ rng: sembrar(semillaDe(ronda)), rueda, ganador: w[0] as number });
        for (const lugar of [2, 3]) {
          const tomados = new Set(w.slice(0, lugar - 1));
          const g = planGiro({ rng: azarDelLugar(ronda, lugar), rueda, ganador: w[lugar - 1] as number, tomados });
          rondas++;
          if (g.startSeg === primero.startSeg || (g.arco === primero.arco && g.mov.L === primero.mov.L)) iguales++;
          expect(gajoTomado(rueda, Math.floor(flecha(g, g.tiempos.hold)), tomados), `n ${n} lugar ${lugar}`).toBe(false);
          expect(personasDe(rueda, unidadDe(rueda, Math.floor(flecha(g, g.tiempos.lock))))).toContain(w[lugar - 1]);
        }
      }
    }
    expect(iguales).toBe(0);
    expect(rondas).toBe(720);
  });

  it("del último al primero (issue #630): quienes ganaron los lugares de después quedan tomados y la rueda nunca se traba en su gajo", () => {
    // Con premios distintos la sala ve el lugar 3, después el 2 y al final el 1: en el show del lugar k quedan tomados los
    // ganadores de los lugares mayores que k, que ya se vieron.
    const gen = sembrar(630);
    for (const n of [4, 5, 18, 60]) {
      const rueda = ruedaDe(n);
      for (let i = 0; i < 80; i++) {
        const ronda = hex(gen);
        const w = ganadores(ronda, n, 3);
        for (const lugar of [2, 1]) {
          const tomados = new Set(w.slice(lugar));
          const g = planGiro({ rng: azarDelLugar(ronda, lugar), rueda, ganador: w[lugar - 1] as number, tomados });
          const caso = `n ${n} lugar ${lugar} ronda ${ronda.slice(0, 8)}`;
          expect(gajoTomado(rueda, Math.floor(flecha(g, g.tiempos.hold)), tomados), caso).toBe(false);
          expect(personasDe(rueda, unidadDe(rueda, Math.floor(flecha(g, g.tiempos.lock))))).toContain(w[lugar - 1]);
          expect(g.ganador).toBe(w[lugar - 1]);
        }
      }
    }
  });

  it("la misma ronda da los mismos giros, y cada premio tiene su azar", () => {
    const ronda = "6e049991d7e23bdc566d3adfff08cd81798c644bc54dd5daa18eb0a8938b2829";
    const a = show(ronda, 18, 3);
    const b = show(ronda, 18, 3);
    a.giros.forEach((g, k) => {
      const h = b.giros[k] as PlanDeGiro;
      for (let t = 0; t <= 12; t += 0.37) expect(h.mov.pos(t)).toBe(g.mov.pos(t));
    });
    expect(azarDelLugar(ronda, 2)()).not.toBe(azarDelLugar(ronda, 3)());
    expect(azarDelLugar(ronda, 2)()).toBe(azarDelLugar(ronda, 2)());
  });

  /** Lo que más frena en el último tramo, en gajos por segundo cada segundo, mirado cada 1/240 s. */
  const frenado = (g: PlanDeGiro): number => {
    let max = 0;
    for (let t = g.tiempos.creep; t + 1 / 240 <= g.tiempos.lock; t += 1 / 240) max = Math.max(max, (g.mov.speed(t) - g.mov.speed(t + 1 / 240)) * 240);
    return max;
  };

  it("con un avance largo después de quien ya ganó no amaga: termina con la traba de siempre en el gajo del ganador", () => {
    // Vuelta 5 de la revisión de la rama: un amague que después corre quince gajos o más no se lee como susto sino como otro
    // arranque, y no entra en el frenado de un giro normal. Ese giro no amaga (`sinAmague` en wheel-motion.ts). Se mira en
    // los últimos Siguiente premio, con casi todos los premios dados.
    const gen = sembrar(4242);
    let sustos = 0;
    let sinAmague = 0;
    let normal = 0;
    let peor = 0;
    for (const n of [12, 18, 24, 40]) {
      const rueda = ruedaDe(n);
      for (let i = 0; i < 50; i++) {
        const ronda = hex(gen);
        const todos = ganadores(ronda, n, n - 1);
        normal = Math.max(normal, frenado(planGiro({ rng: sembrar(semillaDe(ronda)), rueda, ganador: todos[0] as number })));
        for (let lugar = Math.max(2, n - 10); lugar <= todos.length; lugar++) {
          const tomados = new Set(todos.slice(0, lugar - 1));
          const ganador = todos[lugar - 1] as number;
          const g = planGiro({ rng: azarDelLugar(ronda, lugar), rueda, ganador, tomados });
          if (g.arco !== "susto" || n - tomados.size < 2) {
            // Lo que frena un giro de siempre, también con quien ya ganó, salvo el caso raro.
            if (!g.mov.forzado) normal = Math.max(normal, frenado(g));
            continue;
          }
          sustos++;
          peor = Math.max(peor, frenado(g));
          if (g.falsa) {
            expect(g.mov.sinAmague).toBe(false);
            continue;
          }
          sinAmague++;
          const caso = `n ${n}, lugar ${lugar}, ronda ${ronda.slice(0, 8)}`;
          // Sin amague: se traba en un gajo que no es de quien ya ganó y para en quien gana, despacio y con la forma de siempre.
          expect(g.mov.sinAmague, caso).toBe(false);
          expect(gajoTomado(rueda, Math.floor(flecha(g, g.tiempos.hold)), tomados), caso).toBe(false);
          expect(personasDe(rueda, unidadDe(rueda, Math.floor(flecha(g, g.tiempos.lock)))), caso).toContain(ganador);
          expect(g.mov.forma, caso).toBeGreaterThanOrEqual(1 - 1e-9);
          expect(g.mov.speed(g.tiempos.lock - 0.2), caso).toBeLessThan(1.5);
        }
      }
    }
    // Ninguno, con amague o sin él, frena más que el giro de siempre que más frena en las mismas rondas y con quien ya ganó.
    expect(peor).toBeLessThanOrEqual(normal);
    // Y la prueba mira lo que dice mirar: sustos que dejan de amagar, entre topes fijos cerca de lo medido. En estos últimos
    // premios, con casi todos dados, dejan de amagar 233 de 517 sustos (45,1 %). Con los ganadores del protocolo en todos
    // los lugares, de 8 a 40 personas, son 1.005 de 4.998 (20,1 %, docs/juegos.md). Hasta la vuelta 7 de la revisión, cuando
    // se decidía desde el señuelo de cada ganador, eran 111 de 517 y 524 de 4.998.
    expect(sinAmague / sustos).toBeGreaterThan(0.4);
    expect(sinAmague / sustos).toBeLessThan(0.5);
  });

  it("que un susto amague o no depende solo de quiénes ya ganaron: es lo mismo para todos los ganadores posibles", () => {
    // Vuelta 7 de la revisión: decidirlo desde el señuelo de cada ganador hacía que, con nueve tomados pegados o más, el
    // giro no amagara nunca con el señuelo justo antes de la racha, y un giro sin amague hacía hasta 1,27 veces más
    // probables a los vecinos de la racha (con 24 personas). Ahora lo decide lo que ve la sala, desde todos los gajos
    // encendidos (`vistaMasLarga` en wheel-motion.ts), en los tres relojes. Con la regla de antes, 71 de estos 252 casos
    // (84 listas en tres relojes) daban decisiones distintas según quién ganaba.
    const gen = sembrar(9191);
    let todosAmagan = 0;
    let nadieAmaga = 0;
    for (const n of [4, 5, 8, 12, 18, 24, 40]) {
      const rueda = ruedaDe(n);
      for (let i = 0; i < 12; i++) {
        // Quienes ya ganaron: de 1 a n - 2, al azar o en una racha pegada.
        const cuantos = 1 + Math.floor(gen() * (n - 2));
        const lista = Array.from({ length: n }, (_, p) => p);
        if (i % 2 === 0) {
          for (let j = n - 1; j > 0; j--) {
            const k = Math.floor(gen() * (j + 1));
            [lista[j], lista[k]] = [lista[k] as number, lista[j] as number];
          }
        } else {
          const desde = Math.floor(gen() * n);
          for (let j = 0; j < n; j++) lista[j] = (desde + j) % n;
        }
        const tomados = new Set(lista.slice(0, cuantos));
        const candidatos = Array.from({ length: n }, (_, p) => p).filter((p) => !tomados.has(p));
        for (const tiempos of [COMPLETO, TIEMPOS_LUGAR, TIEMPOS_ULTIMO]) {
          // Dos sustos por cada ganador posible, cada uno con su azar: todos amagan o ninguno.
          const decisiones = new Set<boolean>();
          for (const ganador of candidatos) {
            let sustos = 0;
            for (let semilla = 1; sustos < 2 && semilla < 400; semilla++) {
              const g = planGiro({ rng: sembrar(semilla * 7919 + ganador), rueda, ganador, tomados, tiempos });
              if (g.arco !== "susto") continue;
              sustos++;
              decisiones.add(g.falsa);
            }
          }
          expect([...decisiones], `n ${n}, ya ganaron ${[...tomados].join(", ")}, ${tiempos === COMPLETO ? "Siguiente premio" : tiempos === TIEMPOS_LUGAR ? "giro de lugar" : "último giro"}`).toHaveLength(1);
          if (decisiones.has(true)) todosAmagan++;
          else nadieAmaga++;
        }
      }
    }
    // Y la prueba mira lo que dice mirar: listas con las que amagan todos (163) y listas con las que no amaga nadie (89).
    expect(todosAmagan).toBeGreaterThan(100);
    expect(nadieAmaga).toBeGreaterThan(50);
  });

  it("sin nadie tomado, el arco del susto amaga siempre: la regla de los avances largos no cambia nada", () => {
    const gen = sembrar(2424);
    let sustos = 0;
    for (const n of [5, 18, 60]) {
      const rueda = ruedaDe(n);
      for (let i = 0; i < 200; i++) {
        const ronda = hex(gen);
        const g = planGiro({ rng: sembrar(semillaDe(ronda)), rueda, ganador: ganadores(ronda, n, 1)[0] as number });
        expect(g.falsa).toBe(g.arco === "susto");
        expect(g.mov.sinAmague).toBe(false);
        if (g.falsa) sustos++;
      }
    }
    expect(sustos).toBeGreaterThan(50);
  });
});

describe("el gajo trabado y el señuelo no dependen de qué vecinos están tomados", () => {
  /**
   * Quien mira sabe quiénes ya ganaron y ve el gajo donde la rueda se traba o amaga, antes de la marca. Si los gajos que
   * siguen están tomados, la rueda no puede avanzar a ellos: hasta la revisión de la rama (vuelta 1) bajaba a cero, y con
   * los dos siguientes tomados el trabado ganaba dos de cada tres veces.
   *
   * Hasta la vuelta 3, cuando ningún gajo libre entraba la rueda se quedaba: con una racha larga de tomados detrás del
   * trabado (4 o más en un giro de lugar, 6 o más en un Siguiente premio), el trabado ganaba siempre.
   *
   * Por largo de la racha de tomados que siguen al trabado (0, 1, 2... hasta 8 o más), la tasa con que gana el trabado
   * (o el señuelo), contra la de la racha 0 de los mismos giros: los mismos tramos y la misma señal (el 2.º,
   * el 3.º y un Siguiente premio cualquiera, cada uno con su vara). Con los Siguiente premio hasta el último lugar (n - 1), con 5,
   * 8, 12, 18 y 40 personas y dos semillas. Delata si el umbral de `scripts/lib/delatores.mjs` entero (con su tamaño
   * mínimo) lo dice, o si el desvío pasa la prueba del umbral y es de 0,10 o más: con varas de 0,35 a 0,5, el tamaño
   * mínimo (1,25 veces) dejaba pasar desvíos que un ojo atento aprende.
   *
   * Un Siguiente premio por ronda, de un lugar al azar: el umbral supone vistas sueltas, y los lugares de una misma ronda
   * se parecen entre sí (la misma rueda, casi los mismos tomados). Con todos los lugares de cada ronda, una semilla daba
   * 0,68 contra 0,51 en la racha 6 con 18 personas, y diez semillas más, con 1.919 vistas, daban 0,51: era ruido.
   */
  const SEMILLAS = [21, 22];
  const RONDAS_POR_N: Record<number, number> = { 5: 4000, 8: 5000, 12: 6000, 18: 6000, 40: 6000 };
  /** Lo que ve quien mira en un giro con quienes ya ganaron: el grupo (tramos y señal), la racha y si acierta. */
  type Vista = { grupo: string; racha: number; acierta: boolean };
  /** Cuántos gajos tomados siguen al gajo `seg`, de corrido. */
  const rachaTras = (r: Rueda, seg: number, tomados: ReadonlySet<number>): number => {
    let k = 0;
    while (k < r.segs && gajoTomado(r, seg + k + 1, tomados)) k++;
    return k;
  };
  const observar = (r: Rueda, g: PlanDeGiro, tramos: string): Vista => {
    const v = relato(r, g);
    return {
      grupo: `${tramos} ${g.falsa ? "señuelo" : "trabado"}`,
      racha: rachaTras(r, v.trabadoSeg, g.tomados),
      acierta: personasDe(r, v.trabado).includes(g.ganador),
    };
  };
  /** Las rachas que delatan contra la racha 0 de su grupo, con 40 vistas o más de cada lado, y cuáles se midieron. */
  function delatan(vistas: readonly Vista[]): { mal: string[]; medidos: number; claves: string[] } {
    const porGrupo = new Map<string, Map<number, boolean[]>>();
    for (const x of vistas) {
      const g = porGrupo.get(x.grupo) ?? new Map<number, boolean[]>();
      const k = Math.min(8, x.racha);
      g.set(k, [...(g.get(k) ?? []), x.acierta]);
      porGrupo.set(x.grupo, g);
    }
    const pares: [string, boolean[], number][] = [];
    for (const [grupo, rachas] of porGrupo) {
      const vara = rachas.get(0) ?? [];
      if (vara.length < 40) continue;
      const tasa = vara.filter(Boolean).length / vara.length;
      for (const [k, aciertos] of rachas) if (k > 0 && aciertos.length >= 40) pares.push([`${grupo}, racha ${k === 8 ? "8 o más" : k}, contra la racha 0 (${tasa.toFixed(3)})`, aciertos, tasa]);
    }
    const mal: string[] = [];
    for (const [clave, aciertos, tasa] of pares) {
      const obs = aciertos.map((acierta) => ({ acierta, azar: tasa }));
      const conTamano = juzgar(medir(obs), pares.length);
      const sinTamano = juzgar(medir(obs), pares.length, { tamano: false });
      const tasaAca = aciertos.filter(Boolean).length / aciertos.length;
      if (conTamano.veredicto === "delator" || (sinTamano.veredicto === "delator" && Math.abs(tasaAca - tasa) >= 0.1)) mal.push(`${clave}: ${tasaAca.toFixed(3)} de ${aciertos.length}`);
    }
    return { mal, medidos: pares.length, claves: pares.map(([clave]) => clave) };
  }

  for (const n of [5, 8, 12, 18, 40]) {
    for (const semilla of SEMILLAS) {
      it(`con ${n} personas, semilla ${semilla}: el 2.º y el 3.º, y cada Siguiente premio hasta el último`, () => {
        const gen = sembrar(semilla * 1000 + n);
        const vistas: Vista[] = [];
        for (let i = 0; i < (RONDAS_POR_N[n] ?? 500); i++) {
          const ronda = hex(gen);
          const s = show(ronda, n, 3);
          s.giros.slice(1).forEach((g, k) => vistas.push(observar(s.rueda, g, k ? "tercero" : "segundo")));
          // El sorteo de a uno: un Siguiente premio, de un lugar al azar del 2.º al último, es un show de un premio con los
          // anteriores tomados (`wheel.ts`).
          const lugar = 2 + Math.floor(gen() * (n - 2));
          const todos = ganadores(ronda, n, lugar);
          const g = planGiro({ rng: azarDelLugar(ronda, lugar), rueda: s.rueda, ganador: todos[lugar - 1] as number, tomados: new Set(todos.slice(0, lugar - 1)) });
          vistas.push(observar(s.rueda, g, "siguiente"));
        }
        const { mal, medidos, claves } = delatan(vistas);
        // Las rachas con tomados tienen que aparecer: si no, la prueba no mira lo que dice mirar. Con 8 personas o más, también
        // las largas del Siguiente premio (6 o más), que son las del arreglo de la vuelta 3.
        expect(medidos).toBeGreaterThan(3);
        if (n >= 8) expect(claves.some((c) => /^siguiente trabado, racha (6|7|8 o más),/.test(c)), claves.join(" | ")).toBe(true);
        expect(mal).toEqual([]);
      });
    }
  }
});

describe("delatores a nivel del plan: los giros 2 y 3", () => {
  /**
   * Como la medida de la carrera: 1.500 rondas con 5, 18, 60 y 200 personas y tres premios, con el umbral del auditor de
   * delatores (`scripts/lib/delatores.mjs`) sin pedirle tamaño: con tantas rondas, un desvío chico y real ya se ve.
   */
  const RONDAS = 1500;

  for (const n of [5, 18, 60, 200]) {
    describe(`con ${n} personas`, () => {
      const gen = sembrar(9000 + n);
      const datos = Array.from({ length: RONDAS }, () => {
        const s = show(hex(gen), n, 3);
        return { ...s, relatos: s.giros.map((g) => relato(s.rueda, g)) };
      });

      it("el gajo bajo la flecha al empezar el último tramo no le acierta a quien gana más que el azar", () => {
        for (const k of [1, 2]) {
          const familia: Record<string, { acierta: boolean; azar: number }[]> = { "el-del-gajo": [], "el-siguiente": [], "el-anterior": [] };
          for (const d of datos) {
            const g = d.giros[k] as PlanDeGiro;
            const v = d.relatos[k] as ReturnType<typeof relato>;
            const vivos = n - g.tomados.size;
            const apuesta = (seg: number): { acierta: boolean; azar: number } => {
              const G = personasDe(d.rueda, unidadDe(d.rueda, seg)).filter((p) => !g.tomados.has(p));
              return { acierta: G.includes(g.ganador), azar: G.length / vivos };
            };
            familia["el-del-gajo"]?.push(apuesta(v.creepSeg));
            familia["el-siguiente"]?.push(apuesta(v.creepSeg + 1));
            familia["el-anterior"]?.push(apuesta(v.creepSeg - 1));
          }
          const r = evaluar(familia, { tamano: false });
          expect(r.veredicto, `giro ${k + 1}: ${JSON.stringify(r.mejor)}`).not.toBe("delator");
        }
      });

      it("el último nombrado, el gajo trabado y el señuelo no ganan más ni menos que en el primer giro", () => {
        /** Cuántas veces gana lo que señala `que` en el giro `k`, sobre cuántas lo señala. */
        const tasa = (k: number, que: (v: ReturnType<typeof relato>, g: PlanDeGiro) => number | null): { a: number; n: number } => {
          let a = 0, total = 0;
          for (const d of datos) {
            const g = d.giros[k] as PlanDeGiro;
            const u = que(d.relatos[k] as ReturnType<typeof relato>, g);
            if (u === null) continue;
            total++;
            if (personasDe(d.rueda, u).includes(g.ganador)) a++;
          }
          return { a, n: total };
        };
        const reglas: [string, (v: ReturnType<typeof relato>, g: PlanDeGiro) => number | null][] = [
          ["el último nombrado", (v) => v.ultimo],
          ["el gajo trabado", (v, g) => (g.falsa ? null : v.trabado)],
          ["el señuelo", (v) => v.senuelo],
        ];
        // Seis comparaciones (tres señales por dos giros): la probabilidad se corrige por las seis, como el auditor.
        const m = reglas.length * 2;
        for (const [nombre, que] of reglas) {
          const hoy = tasa(0, que);
          for (const k of [1, 2]) {
            const ahora = tasa(k, que);
            const p0 = (hoy.a + ahora.a) / (hoy.n + ahora.n);
            const z = (ahora.a / ahora.n - hoy.a / hoy.n) / Math.sqrt(p0 * (1 - p0) * (1 / hoy.n + 1 / ahora.n));
            const p = Math.min(1, m * cola(z));
            expect(porP(p), `${nombre}, giro ${k + 1}: ${(ahora.a / ahora.n).toFixed(3)} contra ${(hoy.a / hoy.n).toFixed(3)} en el primero`).not.toBe("delator");
          }
        }
      });

      it("los giros de una misma ronda no repiten arco, recorrido ni avance más que el azar", () => {
        const pares: [number, number][] = [[0, 1], [0, 2], [1, 2]];
        const rasgos: [string, (g: PlanDeGiro) => number | string][] = [
          ["arco", (g) => g.arco],
          ["lo que falta al empezar el último tramo", (g) => Math.floor(g.mov.L)],
          ["lo que avanza después de trabarse", (g) => g.mov.gajosDespues],
        ];
        for (const [nombre, rasgo] of rasgos) {
          for (const [i, j] of pares) {
            // Lo que se espera por azar: el mismo par de giros, pero de rondas distintas.
            const azar = datos.filter((d, r) => rasgo(d.giros[i] as PlanDeGiro) === rasgo((datos[(r + 1) % RONDAS] as (typeof datos)[number]).giros[j] as PlanDeGiro)).length / RONDAS;
            const obs = datos.map((d) => ({ acierta: rasgo(d.giros[i] as PlanDeGiro) === rasgo(d.giros[j] as PlanDeGiro), azar }));
            const r = juzgar(medir(obs), pares.length * rasgos.length, { tamano: false });
            expect(r.veredicto, `${nombre}, giros ${i + 1} y ${j + 1}`).not.toBe("delator");
          }
        }
      });
    });
  }
});

describe("las flechas de los premios de más", () => {
  /** Lo que separa dos lugares de una rueda de `segs`, por el lado más corto. */
  const lejos = (a: number, b: number, segs: number): number => Math.min((((a - b) % segs) + segs) % segs, (((b - a) % segs) + segs) % segs);

  it("cada una termina en el gajo de quien gana su premio, y todas a gajos enteros de la de arriba", () => {
    const gen = sembrar(606);
    for (const n of [3, 4, 5, 8, 12, 18, 24, 25, 60, 200]) for (let i = 0; i < 40; i++) {
      const ronda = hex(gen), rueda = ruedaDe(n), k = Math.min(10, n - 1), winners = ganadores(ronda, n, k);
      const g = planGiro({ rng: sembrar(semillaDe(ronda)), rueda, ganador: winners[0] as number }), f = flechasDeLosPremios({ rueda, winners, landing: g.landing, flechas: k });
      expect(f.corren[0]).toBe(0);
      expect(new Set(f.corren).size).toBe(f.corren.length);
      expect(f.de).toHaveLength(k);
      f.de.forEach((de, j) => {
        const corre = f.corren[de] as number;
        expect(Number.isInteger(corre)).toBe(true);
        expect(personasDe(rueda, unidadDe(rueda, Math.floor(flecha(g, g.tiempos.lock) + corre))), `n ${n}, premio ${j + 1}`).toContain(winners[j]);
      });
      // Sin grupos cada premio tiene su gajo, y su flecha.
      if (!rueda.grupos) expect(f.corren).toHaveLength(k);
    }
  });

  it("con varios gajos por persona, ninguna otra elección las separa más", () => {
    const gen = sembrar(707);
    for (const n of [3, 5, 8, 12]) for (let i = 0; i < 60; i++) {
      const ronda = hex(gen), rueda = ruedaDe(n), winners = ganadores(ronda, n, 2), g = planGiro({ rng: sembrar(semillaDe(ronda)), rueda, ganador: winners[0] as number });
      const { corren } = flechasDeLosPremios({ rueda, winners, landing: g.landing, flechas: 2 });
      const posibles = Array.from({ length: rueda.rep }, (_, k) => lejos((winners[1] as number) + k * n, Math.floor(g.landing), rueda.segs));
      expect(lejos(corren[1] as number, 0, rueda.segs)).toBe(Math.max(...posibles));
    }
  });

  it("hasta el último tramo están todas arriba, y después corren por el lado más corto hasta su lugar", () => {
    const f = { corren: [0, 5, 20], de: [0, 1, 2] };
    for (const t of [0, 3, T_CREEP]) expect(flechasA(f, 24, t, T_CREEP).map(Math.abs)).toEqual([0, 0, 0]);
    const medio = flechasA(f, 24, T_CREEP + CORRE_LA_FLECHA / 2, T_CREEP);
    expect(medio[1]).toBeCloseTo(2.5, 9);
    expect(medio[2]).toBeCloseTo(-2, 9);
    expect(flechasA(f, 24, T_CREEP + CORRE_LA_FLECHA, T_CREEP)).toEqual([0, 5, 20]);
    expect(flechasEnteras(medio)).toEqual([0]);
    expect(flechasEnteras(flechasA(f, 24, T_CREEP + CORRE_LA_FLECHA, T_CREEP))).toEqual([0, 5, 20]);
  });

  it("lo que separa dos flechas no favorece a nadie: con la misma separación, cada quien gana lo mismo", () => {
    // Quien mira ve las flechas ya separadas mientras la rueda se arrastra. Con el empate roto por el número del gajo, con seis personas
    // la separación decía quién era: acá, para cada separación, todos los pares con esa diferencia tienen que dar la misma.
    for (const n of [2, 3, 4, 5, 6, 8, 11, 12, 18, 24]) {
      const rueda = ruedaDe(n);
      for (let salto = 1; salto < n; salto++) {
        const vistas = new Set<number>();
        for (let a = 0; a < n; a++) for (let v = 0; v < rueda.rep; v++) {
          vistas.add(flechasDeLosPremios({ rueda, winners: [a, (a + salto) % n], landing: a + v * n + 0.4, flechas: 2 }).corren[1] as number);
        }
        expect(vistas.size, `n ${n}, a ${salto} de distancia`).toBe(1);
      }
    }
  });

  it("si alguien ya ganó, un giro con varios premios no amaga", () => {
    const gen = sembrar(808);
    let sustos = 0;
    for (let i = 0; i < 120; i++) {
      const ronda = hex(gen), rueda = ruedaDe(18), w = ganadores(ronda, 18, 4), o = { rng: () => 0.5, rueda, ganador: w[1] as number, tomados: new Set([w[0] as number]) };
      const g = planGiro({ ...o, rng: azarDelLugar(ronda, 2), amaga: false });
      expect(g.falsa).toBe(false);
      expect(personasDe(rueda, unidadDe(rueda, Math.floor(flecha(g, g.tiempos.lock))))).toContain(w[1]);
      if (g.arco === "susto") sustos++;
    }
    expect(sustos).toBeGreaterThan(5);
  });
});

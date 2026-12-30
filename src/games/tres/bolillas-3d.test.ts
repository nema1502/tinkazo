import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gsap } from "gsap";
import { Quaternion } from "three";
import { describe, expect, it, vi } from "vitest";
import { CANICAS_MAX, PIES, bolillaDe, duenosDe, estanciaDe, hoyoEn, radioDe, type Datos } from "../pixi/bolillas-plan";
import { planDePrueba } from "../pixi/bolillas-de-prueba";
import { BOLILLA_R, PUNTAS } from "../pixi/bolillas-tierra";
import { golpesDePremios } from "../pixi/kit/golpes";
import { MARCAS_MAX, reservaDeMarcas } from "../pixi/kit/marcador";
import { DE_SIEMPRE, altoDeVarios } from "../pixi/cartel-de-varios";
import { LEGIBLE } from "../pixi/letra";
import { altoCartelDe, centroCartel, filasEnCartel, nombresEnCartel } from "../pixi/stage-cartel";
import { giroDe, golpesConPeso } from "./bolillas-3d";
import { crearActos, crearAndares } from "./bolillas-3d-gente";
import {
  SALTO, alLadoDelHoyo, altoDe, claroDe, atrasEnElPasto, caraEn, crearMira, deCerca, delContador, elPasto, enElBanco, enLaRaya, enPantalla, esParada, filaDeMarcas, lasMarcas, lomaEn, lugarDe, luzDe, puestoDeGanar, renglonesDeMas, solDe, tomaDelLugar,
  type P3, type Pant, type Puesto,
} from "./bolillas-3d-mira";
import { perfilDelHoyo } from "./bolillas-3d-claro";
import { tiene3D } from "./registro";
import { JUEGOS_CON_3D, ofrece3D } from "./ofrecidos";

/**
 * Bolillas en 3D, sin navegador: dónde está cada persona, la cámara, lo que hace la gente y lo que podría decir antes de tiempo quién gana.
 * Cómo se ve se mira en capturas.
 */

const datosDe = (n: number, premios: number, s: number, apurado = false): Datos => planDePrueba(n, premios, s, apurado).datos;
const lejos = (a: P3, b: P3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const NADA: P3 = [0, 0, 0];
const PANTALLAS = {
  tele: { w: 1920, h: 1080, k: 1.5, top: 82, bottom: 974 },
  laptop: { w: 1366, h: 768, k: 1.067, top: 60, bottom: 655 },
  celular: { w: 390, h: 844, k: 0.93, top: 100, bottom: 726 },
  acostado: { w: 844, h: 390, k: 0.62, top: 40, bottom: 335 },
} as const;
const CASOS = [[2, 1], [3, 2], [5, 1], [8, 1], [8, 3], [12, 1], [12, 5], [12, 11], [18, 1], [60, 2]] as const;
type Caja = { x0: number; y0: number; x1: number; y1: number };

/** El cartel de quien gana, como lo pone el estadio (crece desde los 0,12 s del golpe): su medio, la mitad de su alto y hasta dónde dice que llega (`placaBajo`). En un celular, con cada nombre en dos renglones. */
const cartelDe = (p: Pick<Pant, "w" | "h" | "k">, premios: number) => {
  const parada = esParada(p), titulo = 1.2 * LEGIBLE.prin * p.k, filas = filasEnCartel(premios, false, parada);
  const alto = filas > DE_SIEMPRE ? altoDeVarios(filas, parada, p.k, titulo) : altoCartelDe(filas + (parada ? nombresEnCartel(premios, false, parada) : 0), p.k, titulo), medio = centroCartel(alto, p.k, p.h, parada);
  return { medio, mitad: alto / 2, llega: medio + alto / 2 + 10 * p.k };
};

/** Qué parte de `a` tapa `b`. */
const tapado = (a: Caja, b: Caja): number =>
  (Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0))) / ((a.x1 - a.x0) * (a.y1 - a.y0));


/** Lo mismo con quien pierde en el lugar de quien gana: hasta que una bolilla cae, nada puede cambiar. */
const alReves = (d: Datos): Datos => ({ ...d, ganador: d.rival, ganadores: [d.rival, ...d.ganadores.slice(1)], rival: d.ganador, final: { ...d.final, pierde: d.ganador } });

describe("la cámara", () => {
  it("el hoyo, a quien tira, a quien va ganando y las caras del banco se ven siempre, en las cuatro pantallas, y el horizonte va derecho", () => {
    for (const [nombre, p] of Object.entries(PANTALLAS)) for (const n of [2, 5, 8, 12, 30, 60]) {
      const d = datosDe(n, 1, 2), parada = esParada(p), mira = crearMira(d, p), alto = altoDe(n, parada, true), contador = delContador(p, n), hasta = (d.tiros.at(-1)?.tTira ?? 0) - 0.1;
      for (let t = 2.5 * d.E; t < hasta; t += 0.5) {
        const toma = mira({ t, tr: 0 }), caso = `${n} en ${nombre}, segundo ${t.toFixed(1)}`;
        for (const x of [-0.13, 0.13]) {
          const q = enPantalla(toma, p, [x, 0, 0]);
          expect(q.x, caso).toBeGreaterThan(0);
          expect(q.x, caso).toBeLessThan(p.w);
          expect(q.y, caso).toBeGreaterThan(p.top);
          expect(q.y, caso).toBeLessThan(p.bottom);
        }
        // En el primer tiro se mira la mano de cerca: ahí alcanza con quien tira y el hoyo.
        const cerca = deCerca(d, t) > 0, caras = (cerca ? [enLaRaya(PUNTAS[0], alto)] : [...PUNTAS.map((s) => enLaRaya(s, alto)), alLadoDelHoyo(0, 1, alto)]).map((q) => caraEn(toma, p, q));
        for (const a of caras) {
          expect(tapado(a, { x0: 0, y0: p.top, x1: p.w, y1: p.bottom }), caso).toBeGreaterThan(0.95);
          expect(tapado(a, contador), caso).toBeLessThan(0.1);
        }
        expect(enPantalla(toma, p, [-1, 0, 0]).y).toBeCloseTo(enPantalla(toma, p, [1, 0, 0]).y, 6);
        expect(toma.pos[0]).toBeCloseTo(toma.mira[0], 9);
      }
    }
  });

  it("la bolilla mide cerca de un cuarto de la persona, y en el hoyo entra una sola", () => {
    for (const n of [2, 8, 12]) {
      const parte = (2 * BOLILLA_R) / altoDe(n);
      expect(parte).toBeGreaterThan(0.2);
      expect(parte).toBeLessThan(0.28);
    }
    const d = datosDe(12, 1, 1);
    expect(hoyoEn(d, 5) / BOLILLA_R).toBeCloseTo(1.5, 6);
  });

  it("no pega saltos: de un cuadro al otro se mueve poco", () => {
    for (const [n, premios] of [[2, 1], [8, 1], [12, 3], [60, 1]] as const) for (const p of [PANTALLAS.tele, PANTALLAS.celular]) {
      const d = datosDe(n, premios, 2), mira = crearMira(d, p);
      let antes = mira({ t: 0, tr: 0 });
      for (let t = d.E / 60; t < d.duracion; t += d.E / 60) {
        const c = mira({ t, tr: 0 });
        expect(lejos(c.pos, antes.pos), `con ${n}, segundo ${t.toFixed(2)}`).toBeLessThan(0.15);
        antes = c;
      }
    }
  });

  it("no dice quién gana: con otro en su lugar, la toma, la luz y lo que se sacude son iguales hasta que una cae", () => {
    for (const p of [PANTALLAS.tele, PANTALLAS.celular]) for (const premios of [1, 3]) for (let s = 1; s <= 6; s++) {
      const d = datosDe(12, premios, s), otro = alReves(d), a = crearMira(d, p), b = crearMira(otro, p), x = golpesConPeso(d), y = golpesConPeso(otro);
      expect(y.tierra).toEqual(x.tierra);
      for (let t = 0; t < d.duracion; t += 0.2) {
        expect(b({ t, tr: 0 })).toEqual(a({ t, tr: 0 }));
        expect(luzDe(otro, { t, tr: 0 })).toEqual(luzDe(d, { t, tr: 0 }));
        expect(y.sacude(t)).toEqual(x.sacude(t));
      }
    }
  });

  it("el sol baja con cada tiro y nunca vuelve a subir", () => {
    const d = datosDe(12, 1, 3);
    let antes = 0;
    for (let t = 0; t < d.duracion; t += 0.1) {
      const { baja, golpe } = luzDe(d, { t, tr: 0 });
      expect(baja).toBeGreaterThanOrEqual(antes - 1e-9);
      expect(golpe).toBe(0);
      antes = baja;
    }
    expect(antes).toBeGreaterThan(0.95);
  });
});

describe("todos se ven", () => {
  it("antes del primer tiro de verdad, la cara de cada quien del banco está a la vista: ni debajo del contador, ni detrás de otra, y se reconoce de lejos", () => {
    for (const [nombre, p] of Object.entries(PANTALLAS)) for (const n of [2, 3, 5, 8, 12, 18, 30, 60]) {
      const d = datosDe(n, 1, 3), parada = esParada(p), acto = crearActos(d, parada), t = n <= CANICAS_MAX ? d.tTroya : 2.6 * d.E, andar = crearAndares(d, parada), toma = crearMira(d, p)({ t, tr: 0 }), contador = delContador(p, n);
      const caras = Array.from({ length: n }, (_, i) => i).filter((i) => estanciaDe(d, i, t).ahora.donde === "banco" && andar(i, t).u >= 1).map((i) => caraEn(toma, p, acto(i, { t, tr: 0 }, NADA).en));
      const mal = caras.filter((a) => tapado(a, { x0: 0, y0: p.top, x1: p.w, y1: p.h }) < 0.9 || tapado(a, contador) > 0.1 || caras.some((b) => b !== a && b.fondo < a.fondo && tapado(a, b) > 0.55));
      expect(mal.length, `${n} en ${nombre}`).toBe(0);
      expect(Math.min(...caras.map((a) => (a.y1 - a.y0) / p.k)), `${n} en ${nombre}`).toBeGreaterThan(n <= 12 ? 30 : n <= 30 ? 20 : 15);
    }
  });

  it("mientras se juega, nadie tapa la cara de quien tira ni la de quien va ganando", () => {
    for (const [nombre, p] of Object.entries(PANTALLAS)) for (const n of [3, 8, 12, 30]) for (const s of [1, 2, 3]) {
      const d = datosDe(n, 1, s), parada = esParada(p), acto = crearActos(d, parada), andar = crearAndares(d, parada), mira = crearMira(d, p);
      // Quien se va pasa caminando por delante un instante: se mira a quienes ya están en su lugar.
      for (const x of d.tiros.filter((y) => !y.practica && y.como !== "vueltas")) {
        const t = x.tTira, toma = mira({ t, tr: 0 }), van = d.finalistas.map((i) => ({ i, donde: estanciaDe(d, i, t).ahora.donde, cara: caraEn(toma, p, acto(i, { t, tr: 0 }, NADA).en) }));
        for (const a of van.filter((y) => y.i === x.quien || duenosDe(d, t).includes(y.i))) {
          const tapan = van.filter((b) => b.i !== a.i && b.donde !== "raya" && andar(b.i, t).u >= 1 && b.cara.fondo < a.cara.fondo && tapado(a.cara, b.cara) > 0.4);
          expect(tapan.map((b) => b.donde), `${n} en ${nombre}, ronda ${s}, tiro de ${x.quien}`).toEqual([]);
        }
      }
    }
  });

  it("con el golpe, la cabeza de nadie que gana queda detrás del cartel, ni en el salto ni con el rebote, y quien gana el primer premio es lo más grande de la pantalla", () => {
    // Los dos rebotes con los que entra el cartel en el estadio: el de siempre y, con muchos nombres, uno más corto.
    const rebotes = { siempre: [gsap.parseEase("elastic.out(1, 0.55)"), 0.9], muchos: [gsap.parseEase("back.out(1.2)"), 0.6] } as const, fallas: string[] = [];
    for (const [nombre, p] of Object.entries(PANTALLAS)) for (const [n, premios] of [[2, 1], [12, 1], [60, 1], [12, 2], [12, 3], [12, 4], [12, 5], [12, 7], [12, 10], [12, 11], [60, 8]] as const) for (let s = 1; s <= 4; s++) {
      const d = datosDe(n, premios, s), parada = esParada(p), acto = crearActos(d, parada), cartel = cartelDe(p, premios), mira = crearMira(d, { ...p, cartel: cartel.llega });
      const golpe = golpesDePremios(premios, n).en[0] as number, [rebote, dura] = filasEnCartel(premios, false, parada) > DE_SIEMPRE ? rebotes.muchos : rebotes.siempre, caso = `${nombre}, ${n} personas, ${premios} premios, semilla ${s}`;
      for (let pasa = 0; pasa < 4; pasa += 1 / 30) {
        const h = { t: d.duracion + golpe + pasa, tr: golpe + pasa }, toma = mira(h), entra = Math.min(1, (pasa - 0.12) / dura), bajo = entra > 0 ? cartel.medio + cartel.mitad * rebote(entra) : 0;
        for (const i of d.ganadores) {
          const q = acto(i, h, [0, 0, 0]).en, cabeza = enPantalla(toma, p, [q.x, q.y + 1.08 * q.alto, q.z]).y, pies = enPantalla(toma, p, [q.x, q.y, q.z]).y;
          if (cabeza < bajo) fallas.push(`${caso}: a los ${pasa.toFixed(2)} s el cartel le tapa ${(bajo - cabeza).toFixed(0)} px`);
          // Ya parado adelante: por lo menos un tercio de lo que hay entre el cartel y el relator, y la mitad si gana una sola persona.
          if (i === d.ganador && pasa > 1 && pies - cabeza < (p.bottom - cartel.llega) * (premios === 1 ? 0.5 : 1 / 3)) fallas.push(`${caso}: mide ${(pies - cabeza).toFixed(0)} px`);
        }
      }
    }
    expect(fallas.slice(0, 8), `${fallas.length} en total`).toEqual([]);
  });

  it("con varios premios, todos los que ganan caen adelante, a cara vista y adentro de la pantalla", () => {
    for (const [nombre, p] of Object.entries(PANTALLAS)) for (let premios = 2; premios <= 11; premios++) {
      const d = datosDe(12, premios, 4), parada = esParada(p), toma = crearMira(d, { ...p, cartel: cartelDe(p, premios).llega })({ t: d.duracion + 9, tr: 9 }), caras = d.ganadores.map((_, i) => caraEn(toma, p, puestoDeGanar(i, premios, parada)));
      caras.forEach((a, lugar) => {
        const caso = `${nombre}, el premio ${lugar + 1} de ${premios}`;
        expect(Math.min(a.x0, p.w - a.x1), caso).toBeGreaterThan(0);
        expect(Math.max(0, ...caras.filter((b) => b.fondo < a.fondo - 1e-6).map((b) => tapado(a, b))), caso).toBeLessThan(0.35);
        expect((a.y1 - a.y0) / p.k, caso).toBeGreaterThan(24);
      });
    }
    // Y nadie cae en el círculo, donde siguen las canicas, ni encima de otro.
    for (const parada of [false, true]) for (let premios = 2; premios <= 11; premios++) {
      const ps = Array.from({ length: premios }, (_, i) => puestoDeGanar(i, premios, parada));
      ps.forEach((a, i) => {
        expect(Math.hypot(a.x, a.z)).toBeGreaterThan(1.1);
        for (const b of ps.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.2 * (a.alto + b.alto));
      });
    }
  });

  it("en el final, nadie del pasto se pone delante de los dos dueños ni del hoyo", () => {
    for (const [nombre, p] of Object.entries(PANTALLAS)) for (const n of [3, 8, 12, 30]) for (const s of [1, 2, 3]) {
      const d = datosDe(n, 1, s), parada = esParada(p), acto = crearActos(d, parada), h = { t: d.final.tCae - 0.05, tr: 0 }, toma = crearMira(d, p)(h), ojo = 0.3;
      const van = Array.from({ length: n }, (_, i) => ({ i, cara: caraEn(toma, p, acto(i, h, NADA).en) })).filter((x) => x.cara.fondo > ojo), hoyo = enPantalla(toma, p, NADA);
      for (const a of van.filter((x) => d.final.quienes.includes(x.i))) {
        expect(tapado(a.cara, { x0: 0, y0: p.top, x1: p.w, y1: p.bottom }), `${n} en ${nombre}`).toBeGreaterThan(0.85);
        for (const b of van) if (b.i !== a.i && b.cara.fondo < a.cara.fondo) expect(tapado(a.cara, b.cara), `${n} en ${nombre}, ronda ${s}`).toBeLessThan(0.35);
      }
      for (const b of van) if (!d.final.quienes.includes(b.i)) expect(hoyo.x > b.cara.x0 && hoyo.x < b.cara.x1 && hoyo.y > b.cara.y0 && hoyo.y < b.cara.y1 + (b.cara.y1 - b.cara.y0), `${n} en ${nombre}`).toBe(false);
    }
  });

  it("al ganar, los pies y el nombre de quienes suben quedan arriba de lo que dice el relator, también con muchos premios", () => {
    for (const p of Object.values(PANTALLAS)) for (const [n, premios] of [[12, 1], [12, 3], [12, 5], [12, 11], [60, 8]] as const) {
      const d = datosDe(n, premios, 4), toma = crearMira(d, p)({ t: d.duracion + 3, tr: 5 }), hasta = p.bottom - renglonesDeMas(p, premios);
      if (premios > 3) expect(renglonesDeMas(p, premios)).toBeGreaterThan(40 * p.k);
      for (let lugar = 0; lugar < Math.min(3, premios); lugar++) {
        const q = puestoDeGanar(lugar, premios, esParada(p));
        expect(enPantalla(toma, p, [q.x, 0, q.z]).y).toBeLessThan(hasta - 20 * p.k);
        expect(enPantalla(toma, p, [q.x, q.alto * 1.3, q.z]).y).toBeGreaterThan(p.top);
      }
    }
  });
});

describe("las marcas del contador", () => {
  it("a lo ancho quedan en su esquina y entran las de todos, y en una pantalla parada van como siempre", () => {
    for (const [nombre, p] of Object.entries(PANTALLAS)) for (const n of [2, 12, 24, MARCAS_MAX]) {
      const m = lasMarcas(p, n), cual = `${nombre} con ${n}`;
      if (esParada(p)) expect(m, cual).toEqual(reservaDeMarcas(n, p.k, p.w));
      else {
        expect(m.ancho, cual).toBeGreaterThan(0);
        expect(m.ancho, cual).toBeLessThanOrEqual(p.w * 0.27 + 5 * p.k);
      }
      // Lo que nadie puede tapar y lo que dibuja el contador son lo mismo.
      const lado = filaDeMarcas(p);
      expect(reservaDeMarcas(n, p.k, p.w, lado.ancho, lado.filas), cual).toEqual(m);
      expect(delContador(p, n).y1, cual).toBeGreaterThanOrEqual(p.top + 10 * p.k + m.alto);
    }
  });
});

describe("quién va ganando se lee en la luz", () => {
  it("cuando la otra empieza a caer, a quien pierde se le apaga el claro de sol, y a quien gana no. Antes, los dos lo tienen igual", () => {
    for (const [n, premios] of [[2, 1], [12, 1], [12, 3], [30, 1]] as const) for (const apurado of [false, true]) for (const s of [1, 2, 3]) {
      const d = datosDe(n, premios, s, apurado), { tCae, pierde } = d.final, caso = `${n} con ${premios}, ronda ${s}`;
      for (const i of d.final.quienes) expect(solDe(d, i, tCae), caso).toBeCloseTo(solDe(d, pierde, tCae), 1);
      expect(solDe(d, pierde, tCae - 0.01), caso).toBeGreaterThan(0.4);
      // Sigue parado al lado del hoyo hasta el final y detrás del cartel: ahí, a oscuras.
      for (const t of [tCae + 0.3 * d.E, d.duracion, d.duracion + 3]) {
        expect(estanciaDe(d, pierde, t).ahora.donde, caso).toBe("hoyo");
        expect(solDe(d, pierde, t), caso).toBe(0);
        for (const i of d.ganadores) expect(solDe(d, i, t), caso).toBeGreaterThan(0.4);
      }
    }
  });

  it("en la jugada de muestra se ve cómo se gana: la primera deja su lugar, y la que la sacó llega y se queda un segundo entero en su claro de sol", () => {
    for (const n of [2, 3, 5, 12]) for (const parada of [false, true]) for (let s = 1; s <= 6; s++) {
      const d = datosDe(n, 1, s), andar = crearAndares(d, parada), [una, otra] = d.tiros.filter((x) => x.practica) as [Datos["tiros"][number], Datos["tiros"][number]], lugar = alLadoDelHoyo(0, 1, 1), caso = `${n} personas, ronda ${s}`;
      const ahi = (i: number, t: number): boolean => { const a = andar(i, t); return a.u >= 1 && Math.hypot(a.en.x - lugar.x, a.en.z - lugar.z) < 0.01; };
      // La primera ya estaba parada ahí cuando le pegan.
      expect(ahi(una.quien, otra.t - 0.05 * d.E), caso).toBe(true);
      let dura = 0;
      for (let t = otra.t; t < d.tTroya; t += 0.02 * d.E) {
        if (ahi(otra.quien, t) && solDe(d, otra.quien, t) > 0.5) dura += 0.02;
        if (t > otra.t + 0.5 * d.E) expect(ahi(una.quien, t), caso).toBe(false);
      }
      expect(dura, caso).toBeGreaterThan(0.95);
      expect(bolillaDe(d, otra.quien, otra.t + 1.5 * d.E).p, caso).toMatchObject({ x: 0, y: 0 });
    }
    // En Rápido no hay tanto lugar: llega, se la ve, y vuelve.
    for (let s = 1; s <= 6; s++) {
      const d = datosDe(12, 1, s, true), otra = d.tiros.filter((x) => x.practica)[1] as Datos["tiros"][number], andar = crearAndares(d, false);
      let llego = false;
      for (let t = otra.t; t < d.tTroya; t += 0.02 * d.E) llego ||= andar(otra.quien, t).u >= 1 && estanciaDe(d, otra.quien, t).ahora.donde === "hoyo";
      expect(llego, `ronda ${s}`).toBe(true);
    }
  });

  it("con más de doce, quien ya tiró y sigue espera al lado del hoyo con su luz, y no en su asiento entre los que no tiraron", () => {
    for (const n of [13, 24, 30, 60]) for (const apurado of [false, true]) {
      const d = datosDe(n, 1, 3, apurado), andar = crearAndares(d, false);
      d.tandas.slice(0, -1).forEach((y, k) => {
        const t = (d.tandas[k + 1] as Datos["tandas"][number]).t;
        for (const i of y.siguen) {
          const a = andar(i, t);
          expect(a.ahora.donde, `${n} personas`).toBe("hoyo");
          expect(a.u, `${n} personas`).toBe(1);
          expect(solDe(d, i, t), `${n} personas`).toBeGreaterThan(0.4);
          for (const j of y.siguen) if (j !== i) expect(Math.hypot(a.en.x - andar(j, t).en.x, a.en.z - andar(j, t).en.z) / a.en.alto, `${n} personas`).toBeGreaterThan(0.38);
        }
      });
      for (const i of d.finalistas) expect(d.estancias[i]?.some((x) => x.donde === "banco" && x.desde >= d.tAchica), `${n} personas`).toBe(true);
    }
  });
});

describe("el celular", () => {
  const p = PANTALLAS.celular;
  it("con doce, la gente llena la franja libre: se la ve más grande que antes, y el hoyo queda abajo y no a la mitad", () => {
    for (let s = 1; s <= 3; s++) {
      const d = datosDe(12, 1, s), mira = crearMira(d, p), hasta = d.tiros.at(-1)?.tTira ?? 0;
      const cara = (t: number, i: number): number => { const c = caraEn(mira({ t, tr: 0 }), p, crearAndares(d, true)(i, t).en); return c.y1 - c.y0; };
      // La cara medía 45 píxeles todo el juego, con el hoyo a la altura 458.
      expect(enPantalla(mira({ t: d.tTroya, tr: 0 }), p, NADA).y).toBeGreaterThan(p.top + 0.8 * (p.bottom - p.top));
      for (let t = d.tTroya; t < hasta; t += 1.5) expect(d.finalistas.reduce((a, i) => a + cara(t, i), 0) / 12, `ronda ${s}, segundo ${t.toFixed(1)}`).toBeGreaterThan(46);
      expect(Math.max(...d.finalistas.map((i) => cara(d.tTroya, i)))).toBeGreaterThan(54);
    }
  });

  it("los doce del banco tienen su nombre debajo de la cara: entra en la pantalla y no le tapa los ojos a quien está adelante", () => {
    for (const q of [p, { w: 360, h: 740, k: 0.822, top: 100, bottom: 622 }, { w: 412, h: 915, k: 0.98, top: 100, bottom: 797 }]) {
      const d = datosDe(12, 1, 2), t = 1.8 * d.E, c = crearMira(d, q)({ t, tr: 0 }), lugares = d.finalistas.map((i) => lugarDe(d, i, { desde: -Infinity, donde: "banco", cual: i }, true)), ancho = 113 * q.k, alto = 35 * q.k;
      const en = lugares.map((x) => { const arriba = enPantalla(c, q, [x.x, x.y + x.alto, x.z]).y, abajo = enPantalla(c, q, [x.x, x.y, x.z]), y = arriba + 0.66 * (abajo.y - arriba); return { arriba, mide: abajo.y - arriba, x0: abajo.x - ancho / 2, x1: abajo.x + ancho / 2, y0: y, y1: y + alto }; });
      en.forEach((a, i) => {
        expect(a.x0, `${q.w}, ${i}`).toBeGreaterThan(-4);
        expect(a.x1, `${q.w}, ${i}`).toBeLessThan(q.w + 22);
        for (const b of en) if (b !== a) {
          const pisan = a.x0 < b.x1 - 6 && a.x1 > b.x0 + 6 && a.y0 < b.y1 && a.y1 > b.y0;
          expect(pisan, `${q.w}, ${i}`).toBe(false);
          // Los ojos quedan a dos quintos del alto, desde arriba.
          if (a.x0 < (b.x0 + b.x1) / 2 && a.x1 > (b.x0 + b.x1) / 2 && b.arriba > a.arriba) expect(a.y1, `${q.w}, ${i}`).toBeLessThan(b.arriba + 0.36 * b.mide);
        }
      });
    }
  });

  it("en el último tiro, quien tira no queda afuera de la pantalla: tampoco cuando son dos y tiran a la vez", () => {
    for (const n of [2, 5, 12]) for (const s of [1, 2, 3]) {
      const d = datosDe(n, 1, s), andar = crearAndares(d, true), mira = crearMira(d, p);
      for (const x of d.tiros.filter((y) => y.como === "vueltas")) for (const t of [x.tTira, d.final.t]) {
        const cara = caraEn(mira({ t, tr: 0 }), p, andar(x.quien, t).en);
        expect(tapado(cara, { x0: 0, y0: p.top, x1: p.w, y1: p.bottom }), `${n} personas, ronda ${s}`).toBeGreaterThan(0.9);
      }
    }
  });

  it("antes de empezar, en la carta, la gente sigue junta: es otra cámara", () => {
    expect(claroDe(6, true)).not.toEqual(claroDe(6, true, true));
    expect(claroDe(6, true).arbol).toEqual({ x: 0, z: 0 });
    for (const n of [2, 6, 12]) expect(enElBanco(n, false, 0.66, true)).toEqual(enElBanco(n, false, 0.66));
    // Sus fotos ya están en la herramienta: si cambia dónde va el pasto de la carta, el cielo salta cuando llega el 3D.
    expect(elPasto(6, 1, true, false).at(-1)?.z).toBeCloseTo(1.67, 2);
    expect(elPasto(6, 1, true).at(-1)?.z).not.toBeCloseTo(1.67, 2);
  });
});

describe("el dedo", () => {
  it("en el primer tiro la cámara se acerca a la mano, con el hoyo a la vista, y vuelve antes de que siga el próximo", () => {
    for (const [nombre, p] of Object.entries(PANTALLAS)) for (const n of [2, 5, 12, 30]) {
      const d = datosDe(n, 1, 2), mira = crearMira(d, p), tiro = d.tiros.find((x) => x.como === "entra") as Datos["tiros"][number], sigue = d.tiros[d.tiros.indexOf(tiro) + 1] as Datos["tiros"][number], quien = enLaRaya(PUNTAS[0], altoDe(Math.min(n, CANICAS_MAX), esParada(p), true));
      const mide = (t: number): number => { const c = caraEn(mira({ t, tr: 0 }), p, quien); return c.y1 - c.y0; };
      expect(deCerca(d, tiro.tTira), nombre).toBe(1);
      if (d.tiros.some((x) => x.practica)) expect(deCerca(d, sigue.tTira), nombre).toBe(0);
      expect(mide(tiro.tTira) / mide(sigue.t + 0.3 * d.E), `${n} en ${nombre}`).toBeGreaterThan(n > 2 ? 1.15 : 1);
      const hoyo = enPantalla(mira({ t: tiro.t, tr: 0 }), p, NADA);
      expect(hoyo.x).toBeGreaterThan(0);
      expect(hoyo.x).toBeLessThan(p.w);
    }
    // En Rápido no hay tiempo para acercarse.
    const d = datosDe(12, 1, 2, true);
    for (let t = 0; t < d.duracion; t += 0.1) expect(deCerca(d, t)).toBe(0);
  });
});

describe("la gente", () => {
  const junto = (ps: readonly Puesto[]): number => {
    let menos = 9;
    ps.forEach((a, i) => ps.slice(i + 1).forEach((b) => (menos = Math.min(menos, Math.hypot(a.x - b.x, a.z - b.z) / Math.min(a.alto, b.alto)))));
    return menos;
  };

  it("en ningún lugar hay alguien encima de otro, y los cuatro lugares no se mezclan", () => {
    for (const parada of [false, true]) for (const n of [2, 3, 5, 8, 12, 13, 30, 60]) {
      const alto = n > 12 ? 0.44 : altoDe(n, parada), banco = enElBanco(n, parada, alto), pasto = elPasto(n, 1, parada), raya = PUNTAS.map((s) => enLaRaya(s, alto)), hoyo = [alLadoDelHoyo(0, 1, alto), alLadoDelHoyo(1, 1, alto)], caso = `${n}, parada ${parada}`;
      expect(junto(banco), caso).toBeGreaterThan(0.36);
      expect(junto(pasto), caso).toBeGreaterThan(0.33);
      expect(junto([...raya, hoyo[0] as Puesto]), caso).toBeGreaterThan(0.6);
      for (const q of [...banco, ...pasto]) expect(junto([q, ...hoyo]), caso).toBeGreaterThan(0.36);
      for (const q of banco) expect(q.z, caso).toBeLessThan(-1.2);
      // Quien está atrás del banco pisa la loma, y ninguna cabeza queda más baja que la de adelante.
      for (const q of banco) expect(q.y).toBe(lomaEn(q.z));
    }
    for (let m = 2; m <= 11; m++) expect(junto(Array.from({ length: m + 1 }, (_, i) => alLadoDelHoyo(i, m, 0.66))), `${m} premios`).toBeGreaterThan(0.36);
  });

  it("nadie está parado adentro del hoyo ni sobre el camino de la bolilla que tira", () => {
    for (const n of [3, 12, 30]) for (const s of [1, 2, 3, 4]) {
      const d = datosDe(n, 1, s), andar = crearAndares(d, false);
      for (let t = d.tTroya; t < d.final.t; t += 0.05) for (const i of d.finalistas) {
        const q = andar(i, t).en;
        expect(Math.hypot(q.x, q.z), `${n}, ronda ${s}, segundo ${t.toFixed(2)}`).toBeGreaterThan(hoyoEn(d, t));
        // Su propia bolilla rueda de la mano para adelante: nunca pasa por su rodilla.
        const b = bolillaDe(d, i, t);
        if (b.donde === "tierra" && b.p && estanciaDe(d, i, t).ahora.donde === "raya") expect(Math.hypot(b.p.x - q.x, b.p.y - q.z), `${n}, ronda ${s}`).toBeGreaterThan(radioDe(d, i, t) + 0.12 * q.alto);
      }
    }
  });

  it("ninguna bolilla que rueda pasa por los pies de nadie: ni de quien va ganando, ni de quien espera, ni de quien ya tiró", () => {
    let peor = { cuanto: 0, caso: "" };
    for (const [n, premios] of [[5, 1], [8, 1], [12, 1], [30, 1], [5, 2], [8, 3], [12, 6], [30, 3]] as const) for (const apurado of [false, true]) for (const s of [1, 4, 6, 7, 10]) {
      const d = datosDe(n, premios, s, apurado);
      for (const parada of [false, true]) {
        const andar = crearAndares(d, parada);
        for (let t = 0; t < d.duracion; t += 0.04 * d.E) {
          const ruedan = Array.from({ length: n }, (_, i) => ({ i, b: bolillaDe(d, i, t) })).filter((x) => x.b.donde === "tierra" && x.b.rueda);
          if (!ruedan.length) continue;
          for (let j = 0; j < n; j++) {
            const a = andar(j, t);
            if (a.u < 1) continue;
            for (const { i, b } of ruedan) if (i !== j && b.p && b.p.h < 0.5 * a.en.alto) {
              const cuanto = 1 - Math.hypot(b.p.x - a.en.x, b.p.y - a.en.z) / (radioDe(d, i, t) + PIES * a.en.alto);
              if (cuanto > peor.cuanto) peor = { cuanto, caso: `${n} con ${premios}, ronda ${s}${apurado ? ", rápido" : ""}, ${parada ? "parada" : "ancha"}, segundo ${(t / d.E).toFixed(2)}: la de ${i} contra ${j}, en ${a.ahora.donde}` };
            }
          }
        }
      }
    }
    // Llegaba a 0,98: pasaba por el medio de las piernas.
    expect(peor.cuanto, peor.caso).toBeLessThan(0.15);
  });

  it("en la raya cada quien tiene su lugar: nadie se arrodilla donde todavía está otro, tampoco en Rápido", () => {
    for (const [n, premios] of [[3, 1], [8, 1], [10, 1], [12, 1], [13, 1], [30, 1], [5, 2], [12, 2], [8, 3], [12, 3], [12, 11]] as const) for (const apurado of [false, true]) for (const s of [1, 2, 3, 4]) {
      const d = datosDe(n, premios, s, apurado), andar = crearAndares(d, false);
      for (let t = d.tAchica; t < d.duracion; t += 0.04 * d.E) {
        const estan = d.finalistas.map((i) => andar(i, t)).filter((a) => a.ahora.donde === "raya" && a.u >= 1).map((a) => a.en);
        if (estan.length > 1) expect(junto(estan), `${n} con ${premios}, ronda ${s}${apurado ? ", rápido" : ""}, segundo ${(t / d.E).toFixed(2)}`).toBeGreaterThan(0.5);
      }
    }
  });

  it("camina, no aparece: de un cuadro al otro nadie salta de lugar", () => {
    for (const [n, premios, apurado] of [[2, 1, false], [12, 1, false], [12, 1, true], [12, 5, false], [30, 1, false]] as const) for (const parada of [false, true]) {
      const d = datosDe(n, premios, 4, apurado), andar = crearAndares(d, parada);
      for (let i = 0; i < n; i++) {
        let antes = andar(i, 0).en;
        for (let t = d.E / 60; t < d.duracion; t += d.E / 60) {
          const q = andar(i, t).en;
          expect(Math.hypot(q.x - antes.x, q.z - antes.z), `${n} personas, ${i}, segundo ${t.toFixed(2)}`).toBeLessThan(0.15);
          antes = q;
        }
      }
    }
  });

  it("nadie se pone de oro antes de su golpe, y cada premio tiene el suyo", () => {
    for (const [n, premios] of CASOS) {
      const d = datosDe(n, premios, 6), acto = crearActos(d, false), golpes = golpesDePremios(premios, n).en;
      for (let t = 0; t < d.duracion; t += 0.2) for (let i = 0; i < n; i++) expect(acto(i, { t, tr: 0 }, NADA).oro).toBe(false);
      d.ganadores.forEach((quien, lugar) => {
        const g = golpes[lugar] as number, en = (tr: number) => acto(quien, { t: d.duracion + tr / 2, tr }, NADA);
        if (g > 0) expect(en(g - 0.01).oro).toBe(false);
        expect(en(g + 0.01).oro).toBe(true);
        const cae = en(g + SALTO + 0.01).en, suyo = puestoDeGanar(lugar, premios, false);
        expect(Math.hypot(cae.x - suyo.x, cae.y, cae.z - suyo.z)).toBeLessThan(1e-6);
      });
      for (let i = 0; i < n; i++) if (!d.ganadores.includes(i)) expect(acto(i, { t: d.duracion + 2, tr: 3 }, NADA).oro).toBe(false);
    }
  });

  it("hasta que una cae, quienes quedan hacen lo mismo y nadie hace algo distinto porque gane otro", () => {
    const como = (x: ReturnType<ReturnType<typeof crearActos>>): string => JSON.stringify([x.pose, x.oro, x.en, { ...x.como, arregla: undefined }]);
    for (const [n, premios] of [[2, 1], [8, 1], [12, 1], [12, 3], [18, 1]] as const) for (const s of [1, 2, 3]) {
      const d = datosDe(n, premios, s), a = crearActos(d, false), b = crearActos(alReves(d), false);
      for (let t = 0; t < d.duracion; t += 0.1) for (let i = 0; i < n; i++) expect(como(b(i, { t, tr: 0 }, NADA)), `${n}, ronda ${s}, segundo ${t.toFixed(1)}`).toBe(como(a(i, { t, tr: 0 }, NADA)));
      // Con las bolillas dando vueltas, todos con las manos en la cabeza.
      const poses = d.final.quienes.map((i) => a(i, { t: d.final.tCae - 0.2, tr: 0 }, NADA).pose);
      expect(new Set(poses)).toEqual(new Set(["lamenta"]));
    }
  });

  it("en una pantalla parada, quienes no ganaron se corren atrás: no quedan encima de nadie que gana", () => {
    for (const [n, premios] of [[12, 1], [12, 2], [12, 3], [12, 5], [30, 3], [60, 3]] as const) {
      const m = n - premios, alto = n > 12 ? 0.44 : altoDe(n, true), atras = Array.from({ length: m }, (_, i) => atrasEnElPasto(i, m, alto, premios));
      expect(junto(atras), `${n} con ${premios}`).toBeGreaterThan(0.33);
      for (let i = 0; i < premios; i++) for (const q of atras) expect(junto([puestoDeGanar(i, premios, true), q]), `${n} con ${premios}`).toBeGreaterThan(0.6);
    }
  });
});

describe("las bolillas", () => {
  it("giran lo que ruedan y ninguna vuelve de golpe a como estaba", () => {
    const a = new Quaternion(), b = new Quaternion();
    for (const [n, premios] of [[8, 1], [12, 3]] as const) {
      const d = datosDe(n, premios, 4);
      for (let i = 0; i < n; i++) for (let t = 0; t < d.duracion; t += 1 / 60) {
        giroDe(d, i, t, a);
        giroDe(d, i, t + 1 / 60, b);
        // Al salir disparada da casi media vuelta entre dos cuadros.
        expect(a.angleTo(b), `${n} personas, ${i}, segundo ${t.toFixed(2)}`).toBeLessThan(1.6);
      }
    }
  });

  it("la que está en el hoyo entra entera en el cuenco: no atraviesa la tierra", () => {
    for (const m of [1, 2, 5, 11]) {
      const d = datosDe(12, m, 1), hoyo = hoyoEn(d, d.tTroya), t = (d.tiros.filter((x) => !x.practica)[m]?.tTira ?? 0) - 0.02;
      for (const i of duenosDe(d, t)) {
        const p = bolillaDe(d, i, t).p;
        if (!p) continue;
        for (let u = 0; u <= 1; u += 0.1) for (let g = 0; g < 6.28; g += 0.5) {
          const x = p.x + u * BOLILLA_R * Math.cos(g), z = p.y + u * BOLILLA_R * Math.sin(g), abajo = p.h - BOLILLA_R * Math.sqrt(1 - u * u);
          expect(abajo - perfilDelHoyo(Math.hypot(x, z), hoyo, BOLILLA_R), `${m} premios`).toBeGreaterThan(-0.12 * BOLILLA_R);
        }
      }
    }
  });
});

describe("el cableado", () => {
  const vista = readFileSync(join(process.cwd(), "src/games/tres/bolillas-3d.ts"), "utf8");
  it("está en el registro del 3D y se ve en 3D en todo equipo que puede", () => {
    expect(tiene3D("bolillas")).toBe(true);
    expect(JUEGOS_CON_3D).toContain("bolillas");
    expect(ofrece3D("bolillas")).toBe(true);
    expect(vista).toContain('import("../pixi/bolillas")');
    expect(vista).toMatch(/m\.bolillasPixi3D\(montaje/);
  });

  it("el mundo se arma con la escena, antes de que corra el reloj, y no en el primer cuadro del juego", () => {
    const juego = readFileSync(join(process.cwd(), "src/games/pixi/bolillas.ts"), "utf8"), arma = juego.slice(juego.indexOf("  arma(k, plan, previa)"), juego.indexOf("  cuadro(k, plan, e, t)"));
    expect(arma).toMatch(/!previa\) v3\.frame\(llenar\([^\n]*, 0\)\)/);
  });

  it("no usa el azar ni suena por su cuenta: la voz es la del juego", () => {
    for (const f of ["", "-gente", "-mira", "-claro", "-vidrio", "-dedo", "-luces"]) {
      const src = readFileSync(join(process.cwd(), `src/games/tres/bolillas-3d${f}.ts`), "utf8");
      expect(src).not.toMatch(/Math\.random|Date\.now|performance\.now/);
      expect(src).not.toMatch(/(from |import\()"[^"]*\/(sound|music|sonido|voz|audio)"/);
      expect(src).not.toMatch(/\bbeep\(|AudioContext|\.tono\(|\.escalera\(/);
    }
  });

  it("lo mismo a la misma hora", () => {
    const azar = vi.spyOn(Math, "random"), d = datosDe(12, 3, 8), a = crearActos(d, false), b = crearActos(datosDe(12, 3, 8), false), mira = crearMira(d, PANTALLAS.tele);
    for (const t of [0.4, 7.7, 13.2, 3.1, d.duracion]) {
      for (let i = 0; i < 12; i++) expect(a(i, { t, tr: 0 }, NADA).en).toEqual(b(i, { t, tr: 0 }, NADA).en);
      expect(mira({ t, tr: 0 })).toEqual(crearMira(d, PANTALLAS.tele)({ t, tr: 0 }));
    }
    expect(tomaDelLugar(PANTALLAS.tele, 12, 1)).toEqual(tomaDelLugar(PANTALLAS.tele, 12, 1));
    expect(azar).not.toHaveBeenCalled();
    azar.mockRestore();
  });
});

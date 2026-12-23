import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Quaternion } from "three";
import { describe, expect, it, vi } from "vitest";
import { writeStory } from "../drama";
import { azarDe, sembrar } from "../pixi/kit/azar";
import type { Contexto } from "../pixi/kit/tipos";
import { CONTACTO_MANO, MANO_LARGA, RODAR_ENTRA, contactoDe, planBolillas, trayectoriaDe, type Datos } from "../pixi/bolillas-plan";
import { golpesDePremios } from "../pixi/kit/golpes";
import { RADIO_MANO, RADIO_VIDRIO } from "../pixi/bolillas-arte";
import { dejoLaCanica, ladosDe, lugarDelNombre, masTapada } from "../pixi/bolillas-nombres";
import { carasDe, nombreDeLaQueSale } from "../pixi/bolillas-nombres-3d";
import { TEXTOS } from "../pixi/bolillas-textos";
import { giroDe, ultimoSol } from "./bolillas-3d";
import { crearActos } from "./bolillas-3d-gente";
import { caraEn, crearMira, delContador, enPantalla, esParada, horaDelSol, horaDelUltimo, puestoDeGanar, puestosEnGradas, puestosEnRonda, puestosQueMiran, renglonesDeMas, vitralesDe, type P3, type Puesto } from "./bolillas-3d-mira";
import { BAJAN, BAJAR_DURA, SALTO, VUELVE, armarCoreografia, enAlto } from "./bolillas-3d-vuelos";
import { tiene3D } from "./registro";
import { JUEGOS_CON_3D, ofrece3D } from "./ofrecidos";

/**
 * Bolillas en 3D, sin navegador: las canicas en el aire, la cámara, los nombres sobre lo que ella ve, lo que hace la gente y lo que
 * podría decir antes de tiempo quién gana. Cómo se ve se mira en capturas.
 */

function datosDe(n: number, premios: number, s: number): Datos {
  const rng = sembrar(s), ronda = String(s).padStart(8, "0").repeat(8);
  const ganadores = Array.from({ length: premios }, (_, i) => (s + i) % n);
  const ctx: Contexto = {
    nombres: Array.from({ length: n }, (_, i) => `Persona ${i + 1}`), ganadores, ronda, rng, idioma: "es",
    txt: (clave, ...args) => {
      const v = (TEXTOS.es as Record<string, unknown>)[clave];
      return typeof v === "function" ? (v as (...a: readonly unknown[]) => string)(...args) : String(v ?? clave);
    },
    azar: (etiqueta) => azarDe(ronda, etiqueta),
    historia: (actores, ganador) => writeStory(rng, actores, ganador),
  };
  return planBolillas(ctx).datos;
}

const lejos = (a: P3, b: P3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const PANTALLAS = {
  tele: { w: 1920, h: 1080, k: 1.5, top: 82, bottom: 974 },
  laptop: { w: 1366, h: 768, k: 1.067, top: 60, bottom: 655 },
  celular: { w: 390, h: 844, k: 0.93, top: 100, bottom: 726 },
  acostado: { w: 844, h: 390, k: 0.62, top: 40, bottom: 335 },
} as const;
const CASOS = [[2, 1], [3, 2], [5, 1], [8, 1], [8, 3], [12, 1], [12, 5], [12, 11], [18, 1], [60, 2]] as const;

describe("las canicas en el aire", () => {
  it("ninguna atraviesa a otra: ni al entrar, ni la que tiran, ni la que vuelve a la mano", () => {
    let peor = 0, donde = "";
    for (const parada of [false, true]) for (const [n, premios] of CASOS) for (let s = 1; s <= 8; s++) {
      const d = datosDe(n, premios, s), c = armarCoreografia(d, parada);
      for (let t = 0; t < d.duracion; t += 0.04) {
        const cs = d.canicas.map((_, i) => ({ ...c.canica(i, { t, tr: 0 }), r: RADIO_VIDRIO })).filter((x) => x.donde !== "mano").map(({ p, r }) => ({ p, r }));
        for (const x of c.deMano(t)) if (x.vuela) cs.push({ p: x.p, r: RADIO_MANO });
        for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
          const [a, b] = [cs[i] as (typeof cs)[number], cs[j] as (typeof cs)[number]], encima = 1 - lejos(a.p, b.p) / (a.r + b.r);
          if (encima > peor) [peor, donde] = [encima, `${n} personas, ${premios} premios, semilla ${s}, segundo ${t.toFixed(2)}`];
        }
      }
    }
    // El auditor de física perdona un 12 %.
    expect(peor, donde).toBeLessThan(0.05);
  });

  it("la que tiran sale de la mano de quien le toca y llega al punto del plan en el segundo del plan", () => {
    for (const [n, premios] of CASOS) {
      const d = datosDe(n, premios, 5), c = armarCoreografia(d, false);
      for (const x of d.tiros) {
        const toca = contactoDe(x.desde, x.choque), justo = c.deMano(x.tMano).find((y) => y.vuela), sale = c.deMano(x.tMano - MANO_LARGA + 1e-6).find((y) => y.vuela);
        expect(justo?.quien).toBe(x.tirador);
        expect(lejos(justo?.p as P3, [toca.x, RADIO_MANO, toca.y])).toBeLessThan(1e-6);
        expect(Math.hypot(toca.x - x.choque.x, toca.y - x.choque.y)).toBeCloseTo(CONTACTO_MANO, 6);
        const q = c.puestoDe(x.mio);
        expect(lejos(sale?.p as P3, [q.x, q.y + 0.6 * q.alto, q.z])).toBeLessThan(0.5 * q.alto);
        // Y no se va más bajo que la sal.
        for (let t = x.tMano - MANO_LARGA; t < x.tMano + 0.5; t += 0.02) for (const y of c.deMano(t)) expect(y.p[1]).toBeGreaterThanOrEqual(RADIO_MANO - 1e-9);
      }
    }
  });

  it("la que sale cruza la tiza como dice el plan y, medio segundo después, está en la mano de su dueño hasta el final", () => {
    for (const [n, premios] of CASOS) {
      const d = datosDe(n, premios, 9), c = armarCoreografia(d, false);
      for (const x of d.tiros) {
        const cruza = x.t + x.salida.vuelo, ve = (t: number) => c.canica(x.slot, { t, tr: 0 });
        expect(ve(cruza - 0.01).donde).toBe("suelo");
        expect(lejos(ve(cruza + 1e-6).p, [x.salida.tiza.x, RADIO_VIDRIO, x.salida.tiza.y])).toBeLessThan(1e-3);
        expect(ve(cruza + VUELVE + 0.01)).toMatchObject({ donde: "mano", p: enAlto(c.puestoDe(x.slot)) });
        expect(ve(d.duracion + 3).donde).toBe("mano");
      }
      // Rodando, las que siguen están donde las pone el plan.
      const t = d.tTroya + 0.3;
      d.canicas.forEach((_, s) => {
        const { p } = trayectoriaDe(d, s, t), q = c.canica(s, { t, tr: 0 }).p;
        expect(Math.hypot(p.x - q[0], p.y - q[2])).toBeLessThan(0.03);
      });
    }
  });

  it("entra desde la mano de su dueño y llega a su lugar en el segundo del plan", () => {
    const d = datosDe(12, 1, 3), c = armarCoreografia(d, false);
    d.entradas.forEach((en, s) => {
      expect(c.canica(s, { t: en.t - 0.01, tr: 0 }).donde).toBe("mano");
      const llega = c.canica(s, { t: en.t + RODAR_ENTRA - 1e-6, tr: 0 }).p, p = d.posiciones[s] as { x: number; y: number };
      expect(lejos(llega, [p.x, RADIO_VIDRIO, p.y])).toBeLessThan(1e-3);
    });
  });

  it("gira lo que rueda y nunca vuelve de golpe a como estaba", () => {
    const a = new Quaternion(), b = new Quaternion();
    for (const [n, premios] of [[8, 1], [12, 3]] as const) {
      const d = datosDe(n, premios, 4);
      d.canicas.forEach((_, s) => {
        for (let t = (d.entradas[s]?.t ?? 0) + RODAR_ENTRA + 0.02; t < d.duracion; t += 1 / 60) {
          giroDe(d, s, t, a);
          giroDe(d, s, t + 1 / 60, b);
          // Lo más rápido que rueda una canica es la que sale disparada, y en el aire da una vuelta en medio segundo.
          expect(a.angleTo(b), `${n} personas, asiento ${s}, segundo ${t.toFixed(2)}`).toBeLessThan(0.9);
        }
      });
    }
  });
});

describe("la cámara", () => {
  it("el círculo entero se ve en toda la troya, en las cuatro pantallas, y el horizonte va derecho", () => {
    for (const [nombre, p] of Object.entries(PANTALLAS)) for (const n of [2, 5, 8, 12]) for (let s = 1; s <= 4; s++) {
      const d = datosDe(n, 1, s), mira = crearMira(d, p);
      for (let t = d.tTroya; t < horaDelUltimo(d); t += 0.25) {
        const toma = mira({ t, tr: 0 });
        for (let a = 0; a < 6.28; a += 0.3) {
          const q = enPantalla(toma, p, [Math.cos(a), 0, Math.sin(a)]);
          expect(q.x, `${nombre} con ${n}`).toBeGreaterThanOrEqual(-1);
          expect(q.x, `${nombre} con ${n}`).toBeLessThanOrEqual(p.w + 1);
          expect(q.y, `${nombre} con ${n}`).toBeGreaterThanOrEqual(p.top - 1);
          expect(q.y, `${nombre} con ${n}`).toBeLessThanOrEqual(p.bottom + 1);
        }
        // Dos puntos a la misma altura del mundo, a un lado y al otro, quedan a la misma altura de la pantalla.
        expect(enPantalla(toma, p, [-1, 0, 0]).y).toBeCloseTo(enPantalla(toma, p, [1, 0, 0]).y, 6);
        expect(toma.pos[0]).toBeCloseTo(toma.mira[0], 9);
      }
    }
  });

  it("no pega saltos: de un cuadro al otro se mueve poco", () => {
    for (const [n, premios] of [[2, 1], [8, 1], [12, 3], [60, 1]] as const) {
      const d = datosDe(n, premios, 2), mira = crearMira(d, PANTALLAS.tele);
      let antes = mira({ t: 0, tr: 0 });
      for (let t = 1 / 60; t < d.duracion; t += 1 / 60) {
        const c = mira({ t, tr: 0 });
        expect(lejos(c.pos, antes.pos), `con ${n}, segundo ${t.toFixed(2)}`).toBeLessThan(0.16);
        antes = c;
      }
    }
  });

  it("no dice quién gana: con otro en su lugar, la toma es la misma hasta el golpe", () => {
    const horas = (d: Datos, hasta: number): number[] => Array.from({ length: 60 }, (_, i) => (i * hasta) / 60);
    for (const p of [PANTALLAS.tele, PANTALLAS.celular]) for (let s = 1; s <= 6; s++) {
      // Con uno: hasta que la cámara se acerca al último tiro, y ahí encuadra a las dos que quedan por igual.
      const uno = datosDe(12, 1, s), rival = { ...uno, ganador: uno.rival, ganadores: [uno.rival], rival: uno.ganador }, a = crearMira(uno, p), b = crearMira(rival, p);
      for (const t of horas(uno, horaDelUltimo(uno))) expect(a({ t, tr: 0 })).toEqual(b({ t, tr: 0 }));
      // Con varios, hasta el golpe: el orden de los premios no mueve nada.
      const tres = datosDe(12, 3, s), alReves = { ...tres, ganadores: [...tres.ganadores].reverse(), ganador: tres.ganadores[2] as number }, c = crearMira(tres, p), e = crearMira(alReves, p);
      for (const t of horas(tres, tres.duracion)) expect(c({ t, tr: 0 })).toEqual(e({ t, tr: 0 }));
    }
  });

  it("los nombres no se tapan entre ellos: se acomodan sobre lo que ve la cámara", () => {
    const cuenta = (p: (typeof PANTALLAS)[keyof typeof PANTALLAS], n: number): { pares: number; encima: number } => {
      let pares = 0, encima = 0;
      for (let s = 1; s <= 24; s++) {
        const d = datosDe(n, 1, s), mira = crearMira(d, p);
        d.tiros.forEach((_, k) => {
          const previo = d.tiros[k - 1], t = Math.max(d.tTroya, previo ? previo.t + previo.salida.vuelo : 0) + 0.35, toma = mira({ t, tr: 0 });
          const cs = d.canicas.flatMap((quien, slot) => {
            if (d.tiros.slice(0, k).some((x) => x.diana === quien)) return [];
            const q = trayectoriaDe(d, slot, t).p, a = enPantalla(toma, p, [q.x, RADIO_VIDRIO, q.y]);
            // Un nombre de trece letras, y en un celular parado con muchas, el nombre y la inicial.
            return [{ x: a.x, y: a.y, r: (RADIO_VIDRIO * p.h) / 2 / Math.tan(toma.fov / 2) / a.fondo, w: ((esParada(p) && n > 6 ? 9 : 13) * 11.2 + 30) * p.k, h: 39 * p.k }];
          });
          const lados = ladosDe(cs, { x0: 4, y0: p.top, x1: p.w - 4, y1: p.bottom }, 5 * p.k), cajas = cs.map((c, i) => ({ ...lugarDelNombre(c, lados[i] as (typeof lados)[number], 5 * p.k), w: c.w, h: c.h }));
          cajas.forEach((a, i) => cajas.slice(i + 1).forEach((b) => {
            pares++;
            const area = Math.max(0, (a.w + b.w) / 2 - Math.abs(a.x - b.x)) * Math.max(0, (a.h + b.h) / 2 - Math.abs(a.y - b.y));
            if (area > 0.04 * a.w * a.h) encima++;
          }));
        });
      }
      return { pares, encima };
    };
    for (const n of [2, 5, 8]) for (const [nombre, p] of Object.entries(PANTALLAS)) expect(cuenta(p, n).encima / Math.max(1, cuenta(p, n).pares), `${nombre} con ${n}`).toBeLessThan(0.004);
    // Con el círculo lleno, uno de cada mil pares en una pantalla ancha, y en la palma de la mano, pocos más.
    for (const nombre of ["tele", "laptop"] as const) expect(cuenta(PANTALLAS[nombre], 12).encima / cuenta(PANTALLAS[nombre], 12).pares, nombre).toBeLessThan(0.002);
    expect(cuenta(PANTALLAS.acostado, 12).encima / cuenta(PANTALLAS.acostado, 12).pares).toBeLessThan(0.015);
    // Parada, la gente va grande y al círculo le queda menos alto: dos de cada cien pares se tocan en una punta.
    expect(cuenta(PANTALLAS.celular, 12).encima / cuenta(PANTALLAS.celular, 12).pares).toBeLessThan(0.022);
  });
});

describe("ningún nombre en la cara de nadie", () => {
  it.each(Object.entries(PANTALLAS))("en %s, ni el de las que juegan ni el de la que vuelve a su dueño tapan más de un 10 % de una cara", (nombre, p) => {
    for (const n of [5, 8, 12, 18, 24]) for (const s of [2, 5, 9]) {
      const d = datosDe(n, 1, s), parada = esParada(p), c = armarCoreografia(d, parada), acto = crearActos(d, c, parada), mira = crearMira(d, p);
      const w = ((n > d.canicas.length || (parada && d.canicas.length > 6) ? 9 : 13) * 11.2 + 30) * p.k, h = 39 * p.k, aire = 5 * p.k;
      const caja = (x: number, y: number) => ({ x0: x - w / 2, x1: x + w / 2, y0: y - h / 2, y1: y + h / 2 });
      const caras = (t: number) => Array.from({ length: n }, (_, i) => caraEn(mira({ t, tr: 0 }), p, acto(i, { t, tr: 0 }, [0, 0, 0]).en));
      let lados: ReturnType<typeof ladosDe> = [], quedan: number[] = [];
      d.tiros.forEach((x, k) => {
        const previo = d.tiros[k - 1], t = Math.max(d.tTroya, previo ? previo.t + previo.salida.vuelo : 0), toma = mira({ t: t + 0.7, tr: 0 }), antes = new Map(quedan.map((slot, i) => [slot, lados[i]]));
        quedan = d.canicas.map((_, slot) => slot).filter((slot) => !d.tiros.slice(0, k).some((y) => y.slot === slot));
        const cs = quedan.map((slot) => {
          const q = trayectoriaDe(d, slot, t).p, a = enPantalla(toma, p, [q.x, RADIO_VIDRIO, q.y]);
          return { x: a.x, y: a.y, r: (RADIO_VIDRIO * p.h) / 2 / Math.tan(toma.fov / 2) / a.fondo, w: w + 10 * p.k, h: h + 7 * p.k };
        });
        lados = ladosDe(cs, { x0: 4, y0: p.top, x1: p.w - 4, y1: p.bottom }, aire, [delContador(p, n)], quedan.map((slot) => antes.get(slot)), carasDe(d, toma, p));
        const estas = caras(t + 0.7);
        cs.forEach((q, i) => {
          const l = lugarDelNombre(q, lados[i] as (typeof lados)[number], aire);
          expect(masTapada(caja(l.x, l.y), estas), `${n} en ${nombre}, semilla ${s}, tiro ${k + 1}`).toBeLessThan(0.16);
        });
        const cruza = x.t + x.salida.vuelo;
        for (let u = 0.01; u < 1.9; u += 0.2) {
          const a = enPantalla(mira({ t: cruza + u, tr: 0 }), p, c.canica(x.slot, { t: cruza + u, tr: 0 }).p), l = nombreDeLaQueSale(d, mira, p, x.slot, cruza + u, { x: a.x, y: a.y }, { w, h, aire });
          if (l.alfa > 0.1) expect(masTapada(caja(l.x, l.y), caras(cruza + u)), `la que sale, ${n} en ${nombre}, semilla ${s}, tiro ${k + 1}, a los ${u.toFixed(1)}`).toBeLessThan(0.1);
        }
      });
    }
  });

  it("del cuarto premio en adelante el nombre sigue con su canica después de su golpe, y recién se muda cuando ya está el del primero", () => {
    const golpes = golpesDePremios(6, 12).en, primero = golpes[0] as number;
    for (let lugar = 1; lugar < 6; lugar++) {
      const suyo = golpes[lugar] as number;
      expect(dejoLaCanica(lugar, suyo - 0.01, golpes)).toBe(false);
      expect(dejoLaCanica(lugar, suyo + 0.05, golpes)).toBe(lugar < 3);
      expect(dejoLaCanica(lugar, primero + 0.9, golpes)).toBe(true);
    }
    expect(dejoLaCanica(0, primero + 2, golpes)).toBe(false);
  });
});

describe("todos se ven", () => {
  /** Qué parte de `a` tapa `b`. */
  const tapado = (a: { x0: number; y0: number; x1: number; y1: number }, b: typeof a): number =>
    (Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0))) / ((a.x1 - a.x0) * (a.y1 - a.y0));

  it.each(Object.entries(PANTALLAS))("con 2 a 60 personas, en %s la cara de cada una está a la vista desde el primer cuadro hasta el golpe", (nombre, p) => {
    for (const n of [2, 5, 8, 12, 18, 24, 40, 60]) for (const s of [3, 7]) {
      const d = datosDe(n, 1, s), parada = esParada(p), c = armarCoreografia(d, parada), acto = crearActos(d, c, parada), mira = crearMira(d, p), contador = delContador(p, n), u = d.tiros.at(-1);
      const horas = { empieza: 0.3, lista: d.tGrilla ? d.tGrilla - 1 : 3, juegan: d.tTroya + 0.5, mitad: (d.tTroya + (u?.tMano ?? 0)) / 2, casi: d.casi.t + 1.5, sol: d.duracion - 0.1 };
      for (const [cuando, t] of Object.entries(horas)) {
        const toma = mira({ t, tr: 0 }), caras = Array.from({ length: n }, (_, i) => caraEn(toma, p, acto(i, { t, tr: 0 }, [0, 0, 0]).en));
        const mal = caras.filter((a) => a.fondo < 0.2 || tapado(a, { x0: 0, y0: p.top, x1: p.w, y1: p.h }) < 0.8 || tapado(a, contador) > 0.1 || caras.some((b) => b !== a && b.fondo < a.fondo && tapado(a, b) > 0.5));
        expect(mal.length, `${n} en ${nombre}, ${cuando}, semilla ${s}`).toBe(0);
        // Con hasta doce, la cara se reconoce de lejos. En las gradas es más chica, pero sigue siendo alguien.
        expect(Math.min(...caras.map((a) => (a.y1 - a.y0) / p.k)), `${n} en ${nombre}, ${cuando}`).toBeGreaterThan(n <= 12 ? 32 : 16);
      }
    }
  });

  it("en la palma de la mano la gente llena la pantalla: con hasta doce, caras de más de cuarenta", () => {
    const celulares = { c360: { w: 360, h: 740, k: 0.82, top: 92, bottom: 630 }, c390: PANTALLAS.celular, c414: { w: 414, h: 896, k: 0.985, top: 104, bottom: 772 } };
    for (const [nombre, p] of Object.entries(celulares)) for (const [n, juegan, casi] of [[2, 80, 80], [5, 58, 60], [12, 45, 45], [24, 27, 28]] as const) {
      const d = datosDe(n, 1, 3), c = armarCoreografia(d, true), acto = crearActos(d, c, true), mira = crearMira(d, p), alto = p.bottom - p.top;
      for (const [t, piso] of [[d.tTroya + 0.5, juegan], [d.duracion - 0.1, casi]] as const) {
        const caras = Array.from({ length: n }, (_, i) => caraEn(mira({ t, tr: 0 }), p, acto(i, { t, tr: 0 }, [0, 0, 0]).en));
        expect(Math.min(...caras.map((a) => (a.y1 - a.y0) / p.k)), `${n} en ${nombre}, segundo ${t.toFixed(1)}`).toBeGreaterThan(piso);
        // Ni una banda vacía arriba: la primera cara está más o menos en la mitad de arriba de lo que queda libre.
        expect(Math.min(...caras.map((a) => a.y0)), `${n} en ${nombre}, segundo ${t.toFixed(1)}`).toBeLessThan(p.top + alto * (n === 2 ? 0.56 : 0.52));
      }
    }
  });

  it("con más de sesenta, el contador no le tapa la cara a nadie de las gradas que se ven", () => {
    for (const [nombre, p] of Object.entries(PANTALLAS)) for (const n of [61, 100, 200]) {
      const d = datosDe(n, 1, 3), parada = esParada(p), acto = crearActos(d, armarCoreografia(d, parada), parada), mira = crearMira(d, p), tapa = delContador(p, n), u = d.tiros.at(-1);
      // El aire que lleva alrededor no tapa nada.
      const contador = { ...tapa, x1: tapa.x1 - 10 * p.k, y1: tapa.y1 - 10 * p.k };
      for (const t of [d.tTroya + 0.5, (d.tTroya + (u?.tMano ?? 0)) / 2, d.casi.t + 1.5, d.duracion - 0.1]) {
        const caras = Array.from({ length: n }, (_, i) => caraEn(mira({ t, tr: 0 }), p, acto(i, { t, tr: 0 }, [0, 0, 0]).en)).filter((a) => a.fondo > 0.2 && a.y1 > p.top);
        expect(caras.filter((a) => tapado(a, contador) > 0.1).length, `${n} en ${nombre}, segundo ${t.toFixed(1)}`).toBe(0);
      }
    }
  });

  it("con el golpe se mira desde más arriba y los vitrales de quienes jugaron quedan a la vista", () => {
    for (const [nombre, p] of Object.entries(PANTALLAS)) for (const [n, premios] of [[12, 1], [12, 3], [18, 1]] as const) {
      const d = datosDe(n, premios, 4), parada = esParada(p), c = armarCoreografia(d, parada), manchas = vitralesDe(c.ronda, parada), toma = crearMira(d, p)({ t: d.duracion + 3, tr: 5 });
      expect((Math.atan2(toma.pos[1] - toma.mira[1], toma.pos[2] - toma.mira[2]) * 180) / Math.PI, nombre).toBeGreaterThan(17);
      const adelante = Array.from({ length: Math.min(3, premios) }, (_, i) => {
        const q = puestoDeGanar(i, premios, parada), pies = enPantalla(toma, p, [q.x, 0, q.z]), cabeza = enPantalla(toma, p, [q.x, q.alto, q.z]);
        return { x: pies.x, mitad: (pies.y - cabeza.y) * 0.3, y0: cabeza.y, y1: pies.y };
      });
      const seVen = d.tiros.filter((x) => {
        const m = manchas[c.enLaRonda.indexOf(x.diana)], s = m && enPantalla(toma, p, [m.x, 0, m.z]);
        return s && s.x > 0 && s.x < p.w && !adelante.some((a) => Math.abs(a.x - s.x) < a.mitad && s.y > a.y0 && s.y < a.y1);
      }).length;
      expect(seVen / d.tiros.length, `${n} con ${premios} en ${nombre}`).toBeGreaterThan(premios === 1 ? 0.55 : 0.4);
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

describe("la gente", () => {
  it("en la ronda y en las gradas nadie está encima de nadie, y en una pantalla parada tampoco", () => {
    for (const parada of [false, true]) {
      for (let m = 2; m <= 12; m++) {
        const ps = puestosEnRonda(m, parada);
        ps.forEach((a, i) => ps.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.z - b.z), `${m} en la ronda`).toBeGreaterThan(0.36 * a.alto)));
        for (const q of ps) expect(Math.hypot(q.x, q.z)).toBeGreaterThan(1.2);
      }
      for (const m of [13, 60, 200, 2000]) {
        const ps = puestosEnGradas(m, parada);
        expect(ps).toHaveLength(m);
        let junto = 9;
        for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) junto = Math.min(junto, Math.hypot((ps[i] as Puesto).x - (ps[j] as Puesto).x, (ps[i] as Puesto).z - (ps[j] as Puesto).z) / (ps[i] as Puesto).alto);
        expect(junto, `${m} en las gradas`).toBeGreaterThan(0.36);
        expect(Math.min(...ps.map((q) => Math.hypot(q.x, q.z)))).toBeGreaterThan(2);
      }
    }
  });

  it("cuando bajan las doce, quienes miran se juntan en el orden de la lista y no queda nadie solo", () => {
    for (const parada of [false, true]) for (const n of [13, 14, 18, 24, 40, 60]) {
      const d = datosDe(n, 1, 5), c = armarCoreografia(d, parada), baja = d.tGrilla + BAJAN, antes = c.enGradas(0, baja), miran = Array.from({ length: n }, (_, i) => i).filter((i) => !d.canicas.includes(i));
      expect(antes).toEqual(c.gradas[0]);
      const son = miran.map((i) => c.enGradas(i, baja + BAJAR_DURA + 0.01));
      puestosQueMiran(n - 12, parada).forEach((q, i) => expect(lejos([q.x, q.y, q.z], [son[i]?.x ?? 9, son[i]?.y ?? 9, son[i]?.z ?? 9])).toBeLessThan(1e-9));
      if (son.length > 1) son.forEach((q, i) => expect(Math.min(...son.filter((_, j) => j !== i).map((o) => Math.hypot(o.x - q.x, o.z - q.z))) / q.alto, `${n}, parada ${parada}`).toBeLessThan(1));
      // Nadie cae encima de la ronda ni del de al lado.
      for (const q of son) for (const o of [...c.ronda, ...son.filter((x) => x !== q)]) expect(Math.hypot(o.x - q.x, o.z - q.z)).toBeGreaterThan(0.36 * q.alto);
      expect([c.bajaron(baja), c.bajaron(baja + BAJAR_DURA)]).toEqual([0, 1]);
    }
    // Con más, cada quien se queda en su grada.
    const d = datosDe(100, 1, 5), c = armarCoreografia(d, false);
    for (let i = 0; i < 100; i++) expect(c.enGradas(i, d.tTroya)).toBe(c.gradas[i]);
  });

  it("los vitrales van uno por persona, sin encimarse en una pantalla parada y sin taparle la tiza al círculo", () => {
    for (let m = 2; m <= 12; m++) {
      const son = vitralesDe(puestosEnRonda(m, true), true);
      expect(son).toHaveLength(m);
      son.forEach((a, i) => {
        expect(Math.hypot(a.x, a.z) - a.r).toBeGreaterThan(0.99);
        for (const b of son.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(a.r + b.r - 1e-6);
      });
    }
  });

  it("nadie se pone de oro antes de su golpe, y cada premio tiene el suyo", () => {
    for (const [n, premios] of CASOS) {
      const d = datosDe(n, premios, 6), c = armarCoreografia(d, false), acto = crearActos(d, c, false), golpes = golpesDePremios(premios, n).en, nada: P3 = [0, 0, 0];
      for (let t = 0; t < d.duracion; t += 0.2) for (let i = 0; i < n; i++) expect(acto(i, { t, tr: 0 }, nada).oro).toBe(false);
      d.ganadores.forEach((quien, lugar) => {
        const g = golpes[lugar] as number, en = (tr: number) => acto(quien, { t: d.duracion + tr / 2, tr }, nada);
        if (g > 0) expect(en(g - 0.01).oro).toBe(false);
        expect(en(g + 0.01).oro).toBe(true);
        // Los tres primeros caen adelante del círculo.
        if (lugar < 3) expect(en(g + SALTO + 0.01).en.z).toBeGreaterThan(1.1);
      });
      for (let i = 0; i < n; i++) if (!d.ganadores.includes(i)) expect(acto(i, { t: d.duracion + 2, tr: 3 }, nada).oro).toBe(false);
    }
  });

  it("en el último turno todos los que quedan hacen lo mismo hasta que uno suelta", () => {
    for (const [n, premios] of CASOS) for (let s = 1; s <= 4; s++) {
      const d = datosDe(n, premios, s), u = d.tiros.at(-1), c = armarCoreografia(d, false), acto = crearActos(d, c, false);
      if (!u) continue;
      const quedan = d.canicas.filter((i) => i === u.diana || d.ganadores.includes(i)), larga = u.tMano - MANO_LARGA;
      for (let t = larga - 0.28; t < larga; t += 0.02) {
        const poses = quedan.map((i) => { const a = acto(i, { t, tr: 0 }, [0, 0, 0]); return JSON.stringify([a.pose, a.como, (a.en.y - c.puestoDe(d.canicas.indexOf(i)).y).toFixed(3)]); });
        expect(new Set(poses).size, `${n} personas, ${premios} premios`).toBe(1);
        const manos = c.deMano(t).filter((x) => quedan.includes(x.quien) && !x.vuela);
        expect(new Set(manos.map((x) => x.quien)).size).toBe(quedan.length);
        expect(new Set(manos.map((x) => x.crece)).size).toBe(1);
      }
    }
  });
});

describe("el último sol", () => {
  it("se mete después de que cruza la última que sale, y el rayo no busca a nadie", () => {
    for (const [n, premios] of CASOS) for (let s = 1; s <= 6; s++) {
      const d = datosDe(n, premios, s), u = d.tiros.at(-1), sol = horaDelSol(d);
      if (u) expect(sol).toBeGreaterThanOrEqual(Math.min(d.duracion - 0.4, u.t + u.salida.vuelo) - 1e-9);
      expect(ultimoSol(d, { t: sol - 0.01, tr: 0 })).toMatchObject({ rayo: { fuerza: 0 }, pozo: { fuerza: 0 } });
      const lugares = new Set<string>();
      for (let t = sol + 0.02; t < d.duracion; t += 0.05) {
        const { rayo, pozo } = ultimoSol(d, { t, tr: 0 });
        if (rayo.fuerza > 0) lugares.add(`${rayo.x} ${rayo.z}`);
        if (premios > 1) {
          // Con varios, la penumbra se cierra sobre el círculo entero: no dice cuál es cuál, y no hay rayo hasta su golpe.
          expect(rayo.fuerza).toBe(0);
          expect([pozo.x, pozo.z]).toEqual([0, 0]);
          expect(pozo.r).toBeGreaterThan(1.1);
        }
      }
      if (premios === 1) expect(lugares.size).toBe(1);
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
    for (const f of ["", "-gente", "-mira", "-salar", "-vidrio", "-vuelos"]) {
      const src = readFileSync(join(process.cwd(), `src/games/tres/bolillas-3d${f}.ts`), "utf8");
      expect(src).not.toMatch(/Math\.random|Date\.now|performance\.now/);
      expect(src).not.toMatch(/(from |import\()"[^"]*\/(sound|music|sonido|voz|audio)"/);
      expect(src).not.toMatch(/\bbeep\(|AudioContext|\.tono\(|\.escalera\(/);
    }
  });

  it("lo mismo a la misma hora", () => {
    const azar = vi.spyOn(Math, "random"), d = datosDe(12, 3, 8), a = armarCoreografia(d, false), b = armarCoreografia(datosDe(12, 3, 8), false), mira = crearMira(d, PANTALLAS.tele), otra = crearMira(d, PANTALLAS.tele);
    for (const t of [0.4, 7.7, 13.2, 3.1, d.duracion]) {
      expect(d.canicas.map((_, s) => a.canica(s, { t, tr: 0 }))).toEqual(d.canicas.map((_, s) => b.canica(s, { t, tr: 0 })));
      expect(mira({ t, tr: 0 })).toEqual(otra({ t, tr: 0 }));
    }
    expect(azar).not.toHaveBeenCalled();
    azar.mockRestore();
  });
});

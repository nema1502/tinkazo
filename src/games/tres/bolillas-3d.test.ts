// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { writeStory } from "../drama";
import { CANICA_R, CIRCULO_R, CONTACTO_MANO, SE_VE, planBolillas } from "../pixi/bolillas-plan";
import type { Mapeo, Tiro } from "../pixi/bolillas-plan";
import { trayectoriaDe } from "../pixi/bolillas-plan";
import { TEXTOS } from "../pixi/bolillas-textos";
import { azarDe, sembrar } from "../pixi/kit/azar";
import type { Contexto } from "../pixi/kit/tipos";
import { PerspectiveCamera, Vector3 } from "three";
import { aplicarPose, crearMapa, poseCamara } from "./camara";
import { JUEGOS_CON_3D, ofrece3D } from "./ofrecidos";
import { tiene3D } from "./registro";
import {
  CONTACTO_MANO_3D, ESTALLIDO_ENEMIGO, ESTALLIDO_MANO, ESTRELLA_PUNTAS, LINEAS_N, MANO_ESCALA, R_DIBUJO, R_MANO_3D, SACUDIDA_MAX,
  T_DESVIO, TIRADOR, canicaDeMano3D, tiroDeLaMano,
  LLEGADA_TITILA, TEETER_ALTO, TEETER_FRECUENCIA, 
  DESTELLO_ALFA, DESTELLO_RADIO_TOPE, DESTELLO_VIDA, destelloDe,
  estallidoDe, estallidosDe, lugarDelMundo, mezclarPose, perfilBolillas, poseSacudida,
  contactoDe3D, poseTiro, rodadoDe, rodadoDelTurno, sacudidaDe, teeterDelCasi, titileo, ventanaCadena,
  type EntradaBolillas, type Estallido,
} from "./bolillas-3d";
import { dibujoDe, RADIO_DIBUJO, RADIO_MANO, RADIO_VIDRIO } from "../pixi/bolillas-arte";

/**
 * Bolillas en 3D no decide nada: dibuja lo que el plan puro (`pixi/bolillas-plan.ts`) ya puso. Estas pruebas cuidan
 * las cuentas puras (el lugar del mundo, la pose de cada tiro, el titileo en la tiza), que la cámara no depende de
 * quién gana, y el cableado: el módulo está en el registro del 3D pero Bolillas no se ofrece en 3D por defecto (D3).
 */

// Bajo jsdom `import.meta.url` no es `file://`: se resuelve desde la raíz del repo.
const fuente = (f: string): string => readFileSync(resolve(process.cwd(), "src/games/tres", f), "utf8");

/** Un tiro de ejemplo, con sus datos tal como el plan los trae (unidades del círculo). */
const TIRO: Tiro = {
  tirador: 1,
  mio: 1,
  diana: 3,
  slot: 2,
  t: 10,
  tMano: 9.6,
  choque: { x: 0.1, y: 0.2 },
  empuje: { dir: { x: 0.8, y: -0.6 }, donde: { x: 0.5, y: -0.2 }, hasta: { x: 0.42, y: -0.14 }, vuelo: 0.4 },
  mano: { hasta: { x: 0.14, y: 0.07 } },
  desde: { x: 1.4, y: 0.3 },
  impacto: { x: 0.5, y: -0.2 },
  salida: { dir: { x: 0.6, y: 0.8 }, tiza: { x: 0.86, y: 0.48 }, fuerza: 1.1, vuelo: 0.4 },
  deflexion: { dir: { x: -0.8, y: 0.6 }, hasta: { x: 0.14, y: 0.07 } },
};

/** Pantallas de ejemplo: el mapa de la casa con la unidad de cada una. */
const PANTALLAS = [
  { nombre: "ancho", u: 1.067, mapeo: { cx: 683, cy: 330, e: 300 } as Mapeo },
  { nombre: "celular", u: 0.54, mapeo: { cx: 195, cy: 380, e: 130 } as Mapeo },
];

describe("el mundo 3D se apoya donde el 2D puso el círculo", () => {
  for (const pant of PANTALLAS) {
    it(`${pant.nombre}: un punto del plan, por el grupo del mundo, cae donde la cuenta de la casa lo lleva`, () => {
      const mapa = crearMapa(perfilBolillas(), pant.u);
      const { px, pz, K, Kz } = lugarDelMundo(mapa, pant.mapeo);
      for (const q of [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 0, y: 1 },
        { x: -0.7, y: 0.55 },
        { x: 1.55, y: -1.2 },
      ]) {
        const [x3, , z3] = mapa.a3D(pant.mapeo.cx + q.x * pant.mapeo.e, pant.mapeo.cy + q.y * pant.mapeo.e, 0);
        // El grupo (posición + escala) y la cuenta directa llegan al mismo lugar.
        expect(px + K * q.x).toBeCloseTo(x3, 6);
        expect(pz + Kz * q.y).toBeCloseTo(z3, 6);
      }
      // La altura escala por K: `alto` plan-units son `alto * e` píxeles del dibujo (la misma cuenta del sapo).
      const [, y3] = mapa.a3D(0, 0, 2 * pant.mapeo.e);
      expect(K * 2).toBeCloseTo(y3, 6);
    });
  }
});

const RONDA = "6e049991d7e23bdc566d3adfff08cd81798c644bc54dd5daa18eb0a8938b2829";

/** El contexto de un plan de verdad, el mismo de las pruebas del 2D. */
function contexto(n: number, ganadores: number[], semilla = 7): Contexto {
  const rng = sembrar(semilla);
  return {
    nombres: Array.from({ length: n }, (_, i) => `Persona ${i + 1}`),
    ganadores,
    ronda: RONDA,
    rng,
    idioma: "es",
    txt: (clave, ...args) => {
      const v = (TEXTOS.es as Record<string, string | ((...a: unknown[]) => string)>)[clave];
      return typeof v === "function" ? v(...args) : (v ?? clave);
    },
    azar: (etiqueta) => azarDe(RONDA, etiqueta),
    historia: (actores, ganador) => writeStory(rng, actores, ganador),
  };
}

/** Un plan mínimo para mirar la cadena del tiro: las canicas donde el fixture las deja y un casi que no se usa acá. */
const PLAN_CADENA = {
  posiciones: [{ x: 1, y: 1 }, { x: 1, y: 1 }, { x: 0.5, y: -0.2 }, { x: -0.4, y: 0.6 }],
  tiros: [TIRO],
  casi: { t: 20, ganador: 0, slot: 0, desde: { x: 0, y: 0 }, dir: { x: 0, y: 1 }, titila: { x: 0, y: 0.94 } },
  duracion: 23.4,
};

describe("la cadena del turno en 3D (S23): de la mano a mi canica y a la del enemigo (S21)", () => {
  it("las ventanas del turno salen del plan y van en orden: suelte, toque, empuje, salida", () => {
    const v = ventanaCadena(TIRO);
    expect(v.suelte).toBeCloseTo(TIRO.tMano - TIRADOR, 9);
    expect(v.tMano).toBe(TIRO.tMano);
    expect(v.t).toBe(TIRO.t);
    expect(v.finMano).toBeCloseTo(TIRO.tMano + T_DESVIO, 9);
    expect(v.tiza).toBeCloseTo(TIRO.t + TIRO.salida.vuelo, 9);
    expect(v.suelte).toBeLessThan(v.tMano);
    expect(v.tMano).toBeLessThan(v.t);
    expect(ventanaCadena(TIRO)).toEqual(ventanaCadena(TIRO));
  });

  it("la mano larga de `desde`, toca mi canica (pegada, no encima) a la hora `tMano` y de ahí deriva a `mano.hasta`", () => {
    const largada = poseTiro(TIRO, TIRO.tMano - TIRADOR);
    expect(largada?.estado).toBe("ida");
    expect(largada?.x).toBeCloseTo(TIRO.desde.x, 9);
    expect(largada?.y).toBeCloseTo(TIRO.desde.y, 9);
    const medio = poseTiro(TIRO, TIRO.tMano - TIRADOR / 2) as { x: number; y: number; estado: string; f: number };
    expect(medio.f).toBeCloseTo(0.5, 9);
    const contacto = contactoDe3D(TIRO);
    expect(medio.x).toBeCloseTo((TIRO.desde.x + contacto.x) / 2, 9);
    expect(medio.y).toBeCloseTo((TIRO.desde.y + contacto.y) / 2, 9);
    const toque = poseTiro(TIRO, TIRO.tMano);
    expect(toque?.estado).toBe("ida");
    expect(toque?.f).toBeCloseTo(1, 9);
    expect(toque?.x).toBeCloseTo(contacto.x, 9);
    expect(toque?.y).toBeCloseTo(contacto.y, 9);
    expect(Math.hypot((toque?.x ?? 0) - TIRO.choque.x, (toque?.y ?? 0) - TIRO.choque.y)).toBeCloseTo(CONTACTO_MANO_3D, 9);
    // La mano ya no va contra la canica del enemigo: el primer choque es con la mía.
    expect(Math.hypot((toque?.x ?? 0) - TIRO.impacto.x, (toque?.y ?? 0) - TIRO.impacto.y)).toBeGreaterThan(CANICA_R);
    const desvio = poseTiro(TIRO, TIRO.tMano + 0.001);
    expect(desvio?.estado).toBe("desvio");
    const freno = poseTiro(TIRO, TIRO.tMano + T_DESVIO);
    expect(freno?.x).toBeCloseTo(TIRO.mano.hasta.x, 9);
    expect(freno?.y).toBeCloseTo(TIRO.mano.hasta.y, 9);
    expect(poseTiro(TIRO, TIRO.tMano - TIRADOR - 0.001)).toBeNull();
    expect(poseTiro(TIRO, TIRO.tMano + T_DESVIO + 0.001)).toBeNull();
    for (let i = 0; i < 20; i++) {
      const t = TIRO.tMano - TIRADOR + (i / 19) * (TIRADOR + T_DESVIO);
      expect(poseTiro(TIRO, t)).toEqual(poseTiro(TIRO, t));
    }
  });

  it("el 3D dibuja con los radios del plan y la de la mano se frena con los vidrios pegados (13 de diciembre de 2026)", () => {
    // Las canicas del 3D son la esfera de radio 1 escalada por `R_DIBUJO`, y la de la mano, por `R_MANO_3D`: los mismos
    // vidrios que dibuja el 2D, que son los que usa el plan. El contacto es el del plan.
    expect(R_DIBUJO).toBe(RADIO_VIDRIO);
    expect(R_MANO_3D).toBe(RADIO_MANO);
    expect(R_MANO_3D).toBeLessThan(R_DIBUJO);
    expect(CONTACTO_MANO_3D).toBeCloseTo(R_DIBUJO + R_MANO_3D, 12);
    expect(CONTACTO_MANO_3D).toBeCloseTo(CONTACTO_MANO, 12);
    // La mano se achica con su canica: se modeló alrededor de una de 0,085.
    expect(MANO_ESCALA).toBeCloseTo(R_MANO_3D / 0.085, 9);
    const src = fuente("bolillas-3d.ts");
    expect(src).toMatch(/brazo\.scale\.setScalar\(R_MANO_3D\)/);
    expect(src).toMatch(/armarCanica\(coloresCanica\(slot\), R_DIBUJO\)/);
    expect(src).toMatch(/armarCanica\(coloresCanica\(-1\), R_MANO_3D\)/);
    // Mientras vuela no se mete en mi canica, que espera quieta en `choque` hasta `tMano`, y al tocarla queda pegada.
    for (let i = 0; i <= 40; i++) {
      const p = poseTiro(TIRO, TIRO.tMano - TIRADOR + (i / 40) * TIRADOR) as { x: number; y: number };
      expect(Math.hypot(p.x - TIRO.choque.x, p.y - TIRO.choque.y)).toBeGreaterThanOrEqual(CONTACTO_MANO_3D - 1e-9);
    }
    const toque = contactoDe3D(TIRO);
    expect(Math.hypot(toque.x - TIRO.choque.x, toque.y - TIRO.choque.y)).toBeCloseTo(CONTACTO_MANO_3D, 12);
  });

  /** Los premios de una ronda de prueba: `k` puestos sembrados entre los `n`, siempre los mismos para la misma semilla. */
  const premiosDe = (n: number, k: number, semilla: number): number[] => {
    const r = sembrar(1000 + semilla);
    const xs = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [xs[i], xs[j]] = [xs[j] as number, xs[i] as number];
    }
    return xs.slice(0, k);
  };

  /**
   * Lo más encimados que quedan dos cuerpos que el 3D dibuja, cada 0,04 s de toda la ronda: las canicas donde las pone
   * `dibujoDe` con su vidrio (`R_DIBUJO`) y la de la mano donde la pone `canicaDeMano3D` (`R_MANO_3D`), las que se ven
   * (`SE_VE`). En fracción de la suma de los radios, como audit-fisica.
   */
  const peorEn3D = (d: ReturnType<typeof planBolillas>["datos"]): { solape: number; t: number; que: string } => {
    let peor = { solape: 0, t: 0, que: "" };
    for (let k = 0; k * 0.04 <= d.duracion + 0.5; k++) {
      const t = k * 0.04;
      const cuerpos: { x: number; y: number; r: number; que: string }[] = [];
      d.canicas.forEach((_persona, slot) => {
        const dib = dibujoDe(d, slot, t);
        if (dib && dib.velo >= SE_VE) cuerpos.push({ x: dib.p.x, y: dib.p.y, r: R_DIBUJO, que: `canica ${slot}` });
      });
      const tiro = tiroDeLaMano(d.tiros, t);
      const suya = tiro ? canicaDeMano3D(tiro, t) : null;
      if (suya && suya.velo >= SE_VE) cuerpos.push({ x: suya.x, y: suya.y, r: R_MANO_3D, que: "la de la mano" });
      for (let i = 0; i < cuerpos.length; i++) {
        for (let j = i + 1; j < cuerpos.length; j++) {
          const a = cuerpos[i] as (typeof cuerpos)[number];
          const b = cuerpos[j] as (typeof cuerpos)[number];
          const solape = (a.r + b.r - Math.hypot(a.x - b.x, a.y - b.y)) / (a.r + b.r);
          if (solape > peor.solape) peor = { solape, t, que: `${a.que} con ${b.que}` };
        }
      }
    }
    return peor;
  };

  it("en rondas de verdad, cada 0,04 s, nada se encima en el 3D más de lo que permite audit-fisica (12 %)", () => {
    const casos: [number, number][] = [[2, 1], [3, 2], [5, 3], [8, 1], [8, 3], [12, 2], [12, 11], [13, 1], [13, 11], [18, 5], [60, 3], [200, 1], [200, 11]];
    for (const [n, k] of casos) {
      for (let semilla = 1; semilla <= 12; semilla++) {
        const d = planBolillas(contexto(n, premiosDe(n, k, semilla), semilla)).datos;
        const p = peorEn3D(d);
        expect(p.solape, `con ${n} y ${k} premios, semilla ${semilla}: ${p.que} a los ${p.t.toFixed(2)} s`).toBeLessThanOrEqual(0.12);
      }
    }
  });

  it("la canica de la mano: en el agarre hasta el suelte, en la pose del plan después, y se apaga sin volver a la mano", () => {
    // Antes de soltar va en la mano, afuera de la tiza.
    const agarre = canicaDeMano3D(TIRO, TIRO.tMano - TIRADOR - 0.2);
    expect(agarre?.pose).toBeNull();
    expect(Math.hypot(agarre?.x ?? 0, agarre?.y ?? 0)).toBeGreaterThan(CIRCULO_R);
    // Volando y en el desvío, la pose del plan.
    for (const t of [TIRO.tMano - TIRADOR / 2, TIRO.tMano, TIRO.tMano + T_DESVIO / 2]) {
      const suya = canicaDeMano3D(TIRO, t);
      const pose = poseTiro(TIRO, t);
      expect(suya?.x).toBeCloseTo(pose?.x ?? NaN, 12);
      expect(suya?.y).toBeCloseTo(pose?.y ?? NaN, 12);
      expect(suya?.velo).toBe(1);
    }
    // Se apaga en el último tramo del desvío, como en el 2D, y después no está.
    expect(canicaDeMano3D(TIRO, TIRO.tMano + T_DESVIO * 0.8)?.velo).toBeCloseTo(0.5, 9);
    expect(canicaDeMano3D(TIRO, TIRO.tMano + T_DESVIO)?.velo).toBeCloseTo(0, 9);
    expect(canicaDeMano3D(TIRO, TIRO.tMano + T_DESVIO + 0.1)).toBeNull();
    // La mano se ve un rato antes de soltar y un rato después del desvío.
    expect(tiroDeLaMano([TIRO], TIRO.tMano - TIRADOR - 0.45)).toBe(TIRO);
    expect(tiroDeLaMano([TIRO], TIRO.tMano + T_DESVIO + 0.25)).toBe(TIRO);
    expect(tiroDeLaMano([TIRO], TIRO.tMano + T_DESVIO + 0.3)).toBeUndefined();
  });

  it("mi canica rueda de `choque` a `empuje.hasta` entre tMano y t, y la del enemigo cruza la tiza en su vuelo", () => {
    const antes = trayectoriaDe(PLAN_CADENA, TIRO.mio, TIRO.tMano - 0.01);
    expect(antes.estado).toBe("dentro");
    const arranque = trayectoriaDe(PLAN_CADENA, TIRO.mio, TIRO.tMano);
    expect(arranque.estado).toBe("vuela");
    expect(arranque.p.x).toBeCloseTo(TIRO.choque.x, 9);
    const medio = trayectoriaDe(PLAN_CADENA, TIRO.mio, (TIRO.tMano + TIRO.t) / 2);
    expect(medio.estado).toBe("vuela");
    expect(Math.hypot(medio.p.x - TIRO.choque.x, medio.p.y - TIRO.choque.y)).toBeGreaterThan(0);
    const freno = trayectoriaDe(PLAN_CADENA, TIRO.mio, TIRO.t);
    expect(freno.estado).toBe("dentro");
    expect(freno.p.x).toBeCloseTo(TIRO.empuje.hasta.x, 9);
    expect(freno.p.y).toBeCloseTo(TIRO.empuje.hasta.y, 9);

    const enemigo = trayectoriaDe(PLAN_CADENA, TIRO.slot, TIRO.t);
    expect(enemigo.estado).toBe("vuela");
    expect(enemigo.p.x).toBeCloseTo(TIRO.empuje.donde.x, 9);
    const aMitad = trayectoriaDe(PLAN_CADENA, TIRO.slot, TIRO.t + TIRO.salida.vuelo / 2);
    expect(aMitad.estado).toBe("vuela");
    const afuera = trayectoriaDe(PLAN_CADENA, TIRO.slot, TIRO.t + TIRO.salida.vuelo);
    expect(afuera.estado).toBe("afuera");
    // Cruza a lo largo de `salida.dir` desde el empuje, nunca de vuelta (S21): la distancia que vuela es
    // la que el plan mide entre `empuje.donde` y su `salida.tiza`.
    const largo = Math.hypot(TIRO.salida.tiza.x - TIRO.empuje.donde.x, TIRO.salida.tiza.y - TIRO.empuje.donde.y);
    expect(afuera.p.x).toBeCloseTo(TIRO.empuje.donde.x + TIRO.salida.dir.x * largo, 9);
    expect(afuera.p.y).toBeCloseTo(TIRO.empuje.donde.y + TIRO.salida.dir.y * largo, 9);
    // S21: cruza la tiza hacia afuera (el fixture no trae la salida alineada al empuje; la alineación del
    // plan se prueba en su propia suite, acá solo se cuida que la vista la saque hacia afuera).
    expect(Math.hypot(TIRO.salida.tiza.x, TIRO.salida.tiza.y)).toBeGreaterThan(Math.hypot(TIRO.empuje.donde.x, TIRO.empuje.donde.y));
  });
});

describe("el rodado de la cadena: mi canica gira mientras empuja", () => {
  it("el eje es perpendicular al viaje y los radianes son la distancia rodada sobre el radio", () => {
    const r = rodadoDe({ x: 0, y: 0 }, { x: 0, y: 2 }, 0.5, 2);
    expect(Math.hypot(r.eje.x, r.eje.y)).toBeCloseTo(1, 9);
    expect(r.eje.x * 0 + r.eje.y * 2).toBeCloseTo(0, 9);
    expect(r.giro).toBeCloseTo(0.5, 9);
    expect(rodadoDe({ x: 0, y: 0 }, { x: 1, y: 0 }, -1, 1).giro).toBe(0);
    expect(rodadoDe({ x: 0, y: 0 }, { x: 1, y: 0 }, 5, 1).giro).toBeCloseTo(1, 9);
    expect(rodadoDe({ x: 0, y: 0 }, { x: 0, y: 0 }, 0.5, 1).giro).toBe(0);
    expect(rodadoDe({ x: 0.2, y: -0.1 }, { x: 0.2, y: -0.1 }, 0.5, 1)).toEqual(rodadoDe({ x: 0.2, y: -0.1 }, { x: 0.2, y: -0.1 }, 0.5, 1));
  });

  it("mi canica gira solo mientras rueda el empuje; en la hora `t` se frena; la del enemigo gira al salir", () => {
    expect(rodadoDelTurno(PLAN_CADENA, TIRO.mio, TIRO.tMano - 0.01, 1)).toBeNull();
    const medio = rodadoDelTurno(PLAN_CADENA, TIRO.mio, TIRO.tMano + (TIRO.t - TIRO.tMano) / 2, 1) as { giro: number };
    expect(medio.giro).toBeGreaterThan(0);
    // Rueda lo que el plan dice que se movió: los radianes son la distancia viva sobre el radio.
    const medioTray = trayectoriaDe(PLAN_CADENA, TIRO.mio, TIRO.tMano + (TIRO.t - TIRO.tMano) / 2);
    const rodado = Math.hypot(medioTray.p.x - TIRO.choque.x, medioTray.p.y - TIRO.choque.y);
    expect(medio.giro).toBeCloseTo(rodado, 9);
    const antes = rodadoDelTurno(PLAN_CADENA, TIRO.mio, TIRO.tMano + 0.05, 1) as { giro: number };
    const despues = rodadoDelTurno(PLAN_CADENA, TIRO.mio, TIRO.tMano + 0.15, 1) as { giro: number };
    expect(despues.giro).toBeGreaterThan(antes.giro);
    expect(rodadoDelTurno(PLAN_CADENA, TIRO.mio, TIRO.t, 1)).toBeNull();
    const salida = rodadoDelTurno(PLAN_CADENA, TIRO.slot, TIRO.t + TIRO.salida.vuelo / 2, 1) as { giro: number };
    expect(salida.giro).toBeGreaterThan(0);
    expect(rodadoDelTurno(PLAN_CADENA, TIRO.slot, TIRO.t - 0.01, 1)).toBeNull();
    expect(rodadoDelTurno(PLAN_CADENA, TIRO.mio, TIRO.tMano + 0.1, 1)).toEqual(rodadoDelTurno(PLAN_CADENA, TIRO.mio, TIRO.tMano + 0.1, 1));
  });

  it("si la misma canica empuja en dos turnos (la rotación puede repetir), gira en el que está rodando", () => {
    const segundo: Tiro = {
      ...TIRO,
      tMano: 12,
      t: 12.4,
      desde: { x: -1.4, y: 0.5 },
      choque: { x: -0.2, y: 0.1 },
      empuje: { dir: { x: 0.9, y: 0.2 }, donde: { x: 0.7, y: 0.3 }, hasta: { x: 0.55, y: 0.28 }, vuelo: 0.4 },
      mano: { hasta: { x: -0.15, y: 0.3 } },
    };
    const d = { tiros: [TIRO, segundo] };
    expect(rodadoDelTurno(d, TIRO.mio, 11, 1)).toBeNull();
    const r = rodadoDelTurno(d, TIRO.mio, 12.2, 1) as { giro: number };
    expect(r.giro).toBeGreaterThan(0);
    expect(rodadoDelTurno(d, TIRO.mio, 12.4, 1)).toBeNull();
  });
});

describe("el estallido de pelea en los dos choques del turno (S22)", () => {
  it("hay uno en cada impacto: el de la mano en `choque`/`tMano` y el grande en `empuje.donde`/`t`", () => {
    const mano = estallidoDe(TIRO, "mano", TIRO.tMano) as Estallido;
    expect(mano.golpe).toBe("mano");
    expect(mano.t0).toBe(TIRO.tMano);
    expect(mano.x).toBeCloseTo(TIRO.choque.x, 9);
    expect(mano.y).toBeCloseTo(TIRO.choque.y, 9);
    expect(mano.vida).toBe(ESTALLIDO_MANO);
    const enemigo = estallidoDe(TIRO, "enemigo", TIRO.t) as Estallido;
    expect(enemigo.golpe).toBe("enemigo");
    expect(enemigo.t0).toBe(TIRO.t);
    expect(enemigo.x).toBeCloseTo(TIRO.empuje.donde.x, 9);
    expect(enemigo.y).toBeCloseTo(TIRO.empuje.donde.y, 9);
    expect(enemigo.vida).toBe(ESTALLIDO_ENEMIGO);
    // La ventana de cada estallido: antes no hay, y muere exacto al final.
    expect(estallidoDe(TIRO, "mano", TIRO.tMano - 0.001)).toBeNull();
    expect(estallidoDe(TIRO, "mano", TIRO.tMano + ESTALLIDO_MANO + 1e-6)).toBeNull();
    expect(estallidoDe(TIRO, "enemigo", TIRO.t + ESTALLIDO_ENEMIGO + 1e-6)).toBeNull();
  });

  it("la estrella y las líneas de velocidad radian del impacto, y el golpe grande es más grande y más largo", () => {
    const medioMano = estallidoDe(TIRO, "mano", TIRO.tMano + ESTALLIDO_MANO * 0.45) as Estallido;
    const medioEnemigo = estallidoDe(TIRO, "enemigo", TIRO.t + ESTALLIDO_ENEMIGO * 0.45) as Estallido;
    expect(medioMano.puntas).toHaveLength(ESTRELLA_PUNTAS);
    expect(medioMano.lineas).toHaveLength(LINEAS_N);
    expect(medioEnemigo.puntas).toHaveLength(ESTRELLA_PUNTAS);
    expect(medioEnemigo.lineas).toHaveLength(LINEAS_N);
    for (const p of medioMano.puntas) {
      expect(Number.isFinite(p.a)).toBe(true);
      expect(p.largo).toBeGreaterThan(0);
    }
    for (const l of medioEnemigo.lineas) {
      expect(l.de).toBeGreaterThan(0);
      expect(l.hasta).toBeGreaterThan(l.de);
    }
    expect(medioEnemigo.radio).toBeGreaterThan(medioMano.radio);
    expect(ESTALLIDO_ENEMIGO).toBeGreaterThan(ESTALLIDO_MANO);
    expect(medioMano.velo).toBeGreaterThan(0);
    expect(medioMano.velo).toBeLessThanOrEqual(1);
  });

  it("es determinista y cosmético: es función de `t` y del plan, sin azar ni al ganador", () => {
    for (const t of [TIRO.tMano, TIRO.tMano + 0.1, TIRO.t, TIRO.t + 0.2, TIRO.t + 0.5]) {
      expect(estallidosDe(PLAN_CADENA, t)).toEqual(estallidosDe(PLAN_CADENA, t));
    }
    const src = fuente("bolillas-3d.ts");
    const tramo = src.slice(src.indexOf("export interface Estallido"), src.indexOf("export function poseSacudida"));
    expect(tramo).not.toMatch(/Math\.random|ganador/);
  });

  it("los dos choques se solapan cuando el empuje es corto, sin perder ninguno", () => {
    const corto: Tiro = { ...TIRO, t: TIRO.tMano + 0.16 };
    const est = estallidosDe({ tiros: [corto] }, corto.t);
    expect(est.map((e) => e.golpe).sort()).toEqual(["enemigo", "mano"]);
    expect(est.every((e) => e.u >= 0 && e.u < 1)).toBe(true);
  });
});

describe("la micro-sacudida de la vista en el choque (S22)", () => {
  it("es chica, sale del impacto y muere sin sacar el encuadre", () => {
    expect(sacudidaDe([])).toEqual({ x: 0, y: 0 });
    const golpe = sacudidaDe([estallidoDe(TIRO, "enemigo", TIRO.t) as Estallido]);
    const largo = Math.hypot(golpe.x, golpe.y);
    expect(largo).toBeGreaterThan(0);
    expect(largo).toBeLessThanOrEqual(SACUDIDA_MAX + 1e-9);
    const casiFinal = sacudidaDe([estallidoDe(TIRO, "enemigo", TIRO.t + ESTALLIDO_ENEMIGO - 1e-6) as Estallido]);
    expect(Math.hypot(casiFinal.x, casiFinal.y)).toBeLessThan(1e-3);
    // Dos choques solapados siguen acotados por la receta del más fuerte.
    const corto: Tiro = { ...TIRO, t: TIRO.tMano + 0.16 };
    const solape = sacudidaDe(estallidosDe({ tiros: [corto] }, corto.t));
    expect(Math.hypot(solape.x, solape.y)).toBeLessThanOrEqual(SACUDIDA_MAX * 1.6);
  });

  it("la pose sacudida mueve la cámara un pelo (el encuadre del director manda) y sin golpe no toca nada", () => {
    const pose = { pos: [0, 10, 20] as [number, number, number], mira: [0, 0, 0] as [number, number, number], fov: 0.5, giro: 0 };
    expect(poseSacudida(pose, { x: 0, y: 0 }, 100, 100)).toEqual(pose);
    const movida = poseSacudida(pose, { x: 0.02, y: -0.01 }, 100, 120);
    expect(movida.pos[0]).toBeCloseTo(2, 9);
    expect(movida.pos[1]).toBe(10);
    expect(movida.pos[2]).toBeCloseTo(18.8, 9);
    expect(movida.mira).toEqual(pose.mira);
    expect(movida.fov).toBe(pose.fov);
    expect(poseSacudida(pose, { x: 0.02, y: -0.01 }, 100, 120)).toEqual(movida);
  });
});

describe("el titileo en la tiza arranca y termina en cero (la lección del sapo)", () => {
  it("no mueve nada antes de llegar, ni después del golpe, y en los bordes vale cero", () => {
    const d = { casi: { t: 20, ganador: 0, slot: 1, desde: { x: 0.5, y: 0.5 }, dir: { x: 0, y: 1 }, titila: { x: 0.5, y: 0.94 } }, duracion: 23.4 };
    // Antes de que la canica llegue a la orilla, quieta.
    expect(teeterDelCasi(d, d.casi.t)).toBe(0);
    expect(teeterDelCasi(d, d.casi.t + LLEGADA_TITILA - 0.01)).toBeCloseTo(0, 6);
    // En los bordes de la ventana vale cero: ni salto de entrada ni de salida.
    expect(teeterDelCasi(d, d.casi.t + LLEGADA_TITILA)).toBe(0);
    expect(teeterDelCasi(d, d.duracion)).toBe(0);
    expect(teeterDelCasi(d, d.duracion + 5)).toBe(0);
    // En el medio, titila de verdad, pero sin pasar de su amplitud.
    const medio = teeterDelCasi(d, d.casi.t + LLEGADA_TITILA + 0.35);
    expect(Math.abs(medio)).toBeGreaterThan(0.01);
    expect(Math.abs(medio)).toBeLessThanOrEqual(TEETER_ALTO + 1e-9);
  });

  it("la curva es continua y determinista: ningún salto entre muestras vecinas, ninguna tirada de moneda", () => {
    const t0 = 12.4, t1 = 15.8;
    let previa = titileo(t0 - 0.01, t0, t1);
    for (let t = t0; t <= t1 + 0.5; t += 0.01) {
      const v = titileo(t, t0, t1);
      expect(Math.abs(v - previa)).toBeLessThan(0.05);
      expect(v).toBe(v);
      previa = v;
    }
    // Al volver atrás (un salto del show a un segundo anterior), lo mismo.
    expect(titileo(13, t0, t1)).toBe(titileo(13, t0, t1));
  });

  it("titila sobre su frecuencia: más de un vaivén en la ventana y nunca abajo del piso ni arriba del alto", () => {
    // Con la frecuencia de la casa, en una ventana de 1,4 s hay varios vaivenes.
    let cruces = 0;
    for (let t = 12.4; t < 15.8; t += 0.005) {
      const a = titileo(t, 12.4, 15.8);
      const b = titileo(t + 0.005, 12.4, 15.8);
      if (Math.sign(a - 0.001) !== Math.sign(b - 0.001)) cruces++;
      expect(Math.abs(a)).toBeLessThanOrEqual(TEETER_ALTO + 1e-9);
    }
    expect(cruces).toBeGreaterThanOrEqual(Math.floor(((15.8 - 12.4) * TEETER_FRECUENCIA) / (2 * Math.PI)) - 1);
  });
});

describe("la cámara 3D sigue al director y no sabe quién gana", () => {
  it("el perfil mira desde arriba (el círculo se lee como círculo) y no menciona a nadie que gane", () => {
    const p = perfilBolillas();
    expect(p.elevacion).toBeGreaterThan(0.8);
    expect(p.elevacion).toBeLessThan(1.2);
    // Fiel: las proporciones del piso del 2D se conservan.
    expect(p.zc).toBeCloseTo(1 / Math.sin(p.elevacion), 6);
    expect(p.azimut).toBe(0);
  });

  it("la canica cae en la pantalla donde el director la puso, también con el golpe acercado: el cartel no la tapa", () => {
    // Se proyecta a mano con la pose de la casa: el centro de la canica (a su altura) contra el punto del 2D.
    const w = 1280, h = 720, u = 1;
    const mapeo = { cx: 640, cy: 348, e: 239 };
    for (const zoom of [1, 1.7, 3.5]) {
      const cam = { x: 700, y: 180, zoom, rot: 0, sacudonX: 0, sacudonY: 0 };
      const perfil = perfilBolillas({ u, zoom, parada: false, alto: R_DIBUJO * mapeo.e });
      const pose = poseCamara(cam, h, u, perfil);
      const camara = new PerspectiveCamera();
      aplicarPose(camara, pose, w / h);
      const [x, y, z] = crearMapa(perfil, u).a3D(cam.x, cam.y, R_DIBUJO * mapeo.e);
      const p = new Vector3(x, y, z).project(camara);
      expect(((p.x + 1) / 2) * w, `con zoom ${zoom}`).toBeCloseTo(w / 2, 0);
      // Lo único que se corre es el pie: unos píxeles de la pantalla, los mismos con cualquier acercamiento.
      const corrida = h / 2 - ((1 - p.y) / 2) * h;
      expect(corrida, `con zoom ${zoom}`).toBeGreaterThan(5);
      expect(corrida, `con zoom ${zoom}`).toBeLessThan(24);
    }
  });

  it("la toma es la del director: la vista no elige otra ni sigue a quien gana", () => {
    const src = fuente("bolillas-3d.ts");
    expect(src).toMatch(/motor\.cuadro\(e, perfilBolillas\(\{ u: e\.u, zoom: e\.cam\.zoom/);
    expect(src).not.toMatch(/cercaDe|persecucionDe|casi\.slot|d\.ganador/);
  });
});

describe("S13 en 3D: sombras de contacto y chispas de vidrio", () => {
  it("las canicas se ven apoyadas en la tierra y cada choque echa su brillo, dibujados por la vista", () => {
    const src = fuente("bolillas-3d.ts");
    // Sombra de contacto: un plano chico debajo de cada canica (estilo de la casa, pocos polígonos).
    expect(src).toMatch(/sombra/i);
    expect(src).toMatch(/CircleGeometry/);
    // Chispas: brillo breve en el impacto, determinista por hash (sin azar propio).
    expect(src).toMatch(/Chispas/);
    expect(src).toMatch(/chispo\.nuevo/);
    expect(src).not.toContain("Math.random");
  });
});

describe("S17 en 3D: las canicas se dibujan del tamaño del 2D", () => {
  it("el vidrio, el rodado, el pivote y la sombra usan el radio dibujado, que es el vidrio del 2D (13 de diciembre de 2026)", () => {
    const src = fuente("bolillas-3d.ts");
    // La malla de la canica se arma con el radio dibujado, y el rodado y el pivote también lo usan. Es el vidrio que
    // dibuja el 2D (`RADIO_VIDRIO`, la mitad de `RADIO_DIBUJO`, que mide el diámetro): con el doble, todo se encimaba.
    expect(src).toMatch(/export const R_DIBUJO = RADIO_VIDRIO;/);
    expect(R_DIBUJO).toBeCloseTo(RADIO_DIBUJO / 2, 12);
    expect(R_DIBUJO).toBeCloseTo(CANICA_R, 12);
    expect(src).not.toContain("Math.random");
  });

});

describe("S19 en 3D: el anillo del anuncio alrededor de la diana", () => {
  it("la vista dibuja el anillo con rayas de la cuenta pura (anuncioDeDiana), con el pulso del plan, sin azar", () => {
    const src = fuente("bolillas-3d.ts");
    // La cuenta vive en el arte puro (`anuncioDeDiana`); la vista solo la dibuja, con pocos polígonos.
    expect(src).toMatch(/anuncioDeDiana/);
    expect(src).toMatch(/RingGeometry/);
    expect(src).not.toContain("Math.random");
  });

});

describe("la escena dibuja la cadena y el estallido (S21/S22/S23)", () => {
  it("el cuadro consume las cuentas nuevas: la mano en `tMano`/`choque`, el rodado de la cadena y los dos estallidos", () => {
    const src = fuente("bolillas-3d.ts");
    expect(src).toMatch(/tiro\.tMano/);
    expect(src).toMatch(/tiro\.mano\.hasta/);
    expect(src).toMatch(/rodadoDelTurno\(/);
    expect(src).toMatch(/estallidosDe\(/);
    expect(src).toMatch(/poseSacudida\(/);
    expect(src).toMatch(/chispo\.nuevo\(e\.t, tiro\.choque/);
    expect(src).not.toContain("Math.random");
  });
});

describe("el cableado: registrado en el 3D, apagado en el selector (D3)", () => {
  it("el módulo de Bolillas está en el registro del 3D", () => {
    expect(tiene3D("bolillas")).toBe(true);
  });

  it("Bolillas entra a JUEGOS_CON_3D: se ve en 3D en todo equipo que lo permite, sin interruptor (D3 actualizada)", () => {
    expect(JUEGOS_CON_3D).toContain("bolillas");
    expect(ofrece3D("bolillas")).toBe(true);
  });

  it("el lanzador conecta con el enchufe del 2D (bolillasPixi3D) y sin él sigue el 2D; nada de azar", () => {
    const src = fuente("bolillas-3d.ts");
    expect(src).toContain("export const lanzador3D");
    expect(src).toContain("bolillasPixi3D");
    expect(src).toContain("import(\"../pixi/bolillas\")");
    expect(src).not.toContain("Math.random");
  });

  it("el 3D no emite sonido propio: la voz única es la del kit, que el cuadro del 2D corre en ambos modos", () => {
    const src = fuente("bolillas-3d.ts");
    // El clic, su eco, el golpe seco de la caída y los ticks del titileo salen de `bolillas-sonido.ts` por la voz
    // del kit (`k.sonido`); si esta vista también sonara, cada choque se oiría doble.
    expect(src.split("\n").some((l) => /^\s*import\s.*\bsound\b/.test(l))).toBe(false);
    expect(src).not.toContain("beep(");
  });

  it("la entrada que el 2D le pasa es el plan y su mapeo, sin nada del ganador", () => {
    const vacia: EntradaBolillas = {
      t: 0, w: 0, h: 0, u: 1,
      cam: { x: 0, y: 0, zoom: 1, rot: 0, sacudonX: 0, sacudonY: 0 },
      plan: null,
      mapeo: { cx: 0, cy: 0, e: 100 },
    };
    expect(vacia.plan).toBeNull();
    const src = fuente("bolillas-3d.ts");
    const contrato = src.slice(src.indexOf("export interface EntradaBolillas"), src.indexOf("export function entradaBolillasVacia"));
    expect(contrato).toContain("plan: Datos | null");
    expect(contrato).toContain("mapeo: Mapeo");
    expect(contrato).not.toMatch(/ganador/);
  });
});

describe("S26 en 3D: el estallido de pelea chico y legible", () => {
  const R = R_DIBUJO;

  it("la estrella no pasa de dos canicas de ancho y las líneas no se van del golpe", () => {
    for (const golpe of ["mano", "enemigo"] as const) {
      const t0 = golpe === "mano" ? TIRO.tMano : TIRO.t;
      const vida = golpe === "mano" ? ESTALLIDO_MANO : ESTALLIDO_ENEMIGO;
      for (const u of [0, 0.2, 0.5, 0.9]) {
        const est = estallidoDe(TIRO, golpe, t0 + u * vida) as Estallido;
        expect(est.radio, `${golpe} a ${u}`).toBeLessThanOrEqual(2 * R);
        for (const p of est.puntas) expect(p.largo).toBeLessThanOrEqual(2 * R);
        for (const l of est.lineas) expect(l.hasta).toBeLessThanOrEqual(2.2 * R);
      }
    }
  });

  it("los dos golpes siguen distintos, pero los dos cortos: el grande es el más grande y el más largo", () => {
    const medioMano = estallidoDe(TIRO, "mano", TIRO.tMano + ESTALLIDO_MANO * 0.45) as Estallido;
    const medioEnemigo = estallidoDe(TIRO, "enemigo", TIRO.t + ESTALLIDO_ENEMIGO * 0.45) as Estallido;
    expect(medioEnemigo.radio).toBeGreaterThan(medioMano.radio);
    expect(ESTALLIDO_ENEMIGO).toBeGreaterThan(ESTALLIDO_MANO);
    // Un parpadeo de manga, no una nube que se queda.
    expect(ESTALLIDO_ENEMIGO).toBeLessThanOrEqual(0.5);
    expect(ESTALLIDO_MANO).toBeLessThanOrEqual(0.35);
  });

  it("el destello del vidrio sobre la canica golpeada es chico y corto, como el del 2D", () => {
    // Nace en el golpe y se apaga exacto al final de su vida.
    expect(destelloDe(0).alfa).toBe(DESTELLO_ALFA);
    expect(destelloDe(1).alfa).toBe(0);
    expect(destelloDe(2).alfa).toBe(0);
    // Pico en la mitad: ni el radio ni el velo se van de su tope.
    const pico = destelloDe(0.5);
    expect(pico.r).toBeLessThanOrEqual(DESTELLO_RADIO_TOPE * R_DIBUJO);
    expect(pico.r).toBeGreaterThan(R_DIBUJO);
    expect(pico.alto).toBeGreaterThan(0);
    expect(destelloDe(0.5).alfa).toBeLessThan(DESTELLO_ALFA);
    expect(DESTELLO_VIDA).toBeLessThanOrEqual(0.25);
    // Determinista y sin azar.
    expect(destelloDe(0.3)).toEqual(destelloDe(0.3));
  });

  it("la vista dibuja el destello y las líneas más suaves, sin tapar la tierra", () => {
    const src = fuente("bolillas-3d.ts");
    // Los velos del centro, las puntas y las líneas salen de constantes acotadas (S26).
    expect(src).toMatch(/ESTALLO_VELO_CENTRO/);
    expect(src).toMatch(/ESTALLO_VELO_PUNTA/);
    expect(src).toMatch(/ESTALLO_VELO_LINEA/);
    expect(src).not.toContain("Math.random");
  });
});

describe("S25 en 3D: la canica eliminada sale del dibujo como en el 2D", () => {
  it("la vista apaga la malla y su sombra con la cuenta pura de la salida, y olvida su lugar para el chip", () => {
    const src = fuente("bolillas-3d.ts");
    // Una sola cuenta para las dos escenas: el dibujo de la canica sale de `bolillas-arte.ts`.
    expect(src).toMatch(/dibujoDe\(/);
    expect(src).toMatch(/if \(!dib\)/);
    // Sin dibujo no hay malla, ni sombra, ni lugar para proyectar el chip.
    expect(src).toMatch(/c\.grupo\.visible = false/);
    expect(src).toMatch(/c\.sombra\.visible = false/);
    expect(src).toMatch(/puestos\.delete\(slot\)/);
    // Y la canica que se va se apaga de verdad: el vidrio baja su opacidad con el velo del arte.
    expect(src).toMatch(/dib\.velo/);
    expect(src).not.toContain("Math.random");
  });
});

describe("la línea del anuncio (S28)", () => {
  it("el anuncio de la diana dibuja también la línea punteada negra", () => {
    const src = fuente("bolillas-3d.ts");
    expect(src).toMatch(/digo\.linea/);
    expect(src).toMatch(/grupoLinea/);
    expect(src).toMatch(/0x14100c/);
  });
});

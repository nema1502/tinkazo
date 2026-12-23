import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAX_STRETCH } from "../../estiramiento";
import { cabe, dentro, enPantalla, type Caja, type Zona } from "./encuadre";
import { ATAQUE_GOLPE, zoomDeEmocion, type Golpe } from "./zoom-emocion";
import {
  ALEJA_MAX,
  BANDA_DEL_GAJO,
  GOLPE_SOSTEN_S,
  GOLPE_VUELTA_S,
  HOLGURA,
  LLEGA_S,
  MEDALLA_EN,
  RITMO_DE_ANTES,
  cajaDeLaRueda,
  cartelQueViene,
  gajoDeLaFlecha,
  gajoEnLaCorona,
  golpeDeLaCorona,
  radioDeMedalla,
  ritmoDeLaCorona,
  ritmoSinSaltos,
  techoDelRebote,
  tomaDeLaCorona,
} from "./wheel-corona";
import { wheelInBox } from "./wheel-zoom-final";

/**
 * La corona de la ruleta (issue 507): la cámara llega a la rueda entera en un segundo real y, con varios premios, ninguna
 * medalla queda debajo de la caja del relator. Las pantallas son las medidas cuadro a cuadro con `?pose=wheel` y
 * `?pose=wheel&nw=3`: el radio de la rueda, la unidad, dónde queda la rueda de ancho, la cámara del cuadro de antes del
 * cartel, el borde de abajo del cartel y el techo de la caja del relator con la línea de la corona. En el celular, con
 * tres nombres, esa línea va en tres renglones; en 1440x900 con la columna de nombres (doce personas), en dos; y en
 * 1920x1080 la caja con un renglón ya pasa de la franja del relator.
 */

interface Pantalla {
  nombre: string;
  sw: number;
  sh: number;
  R: number;
  u: number;
  /** Dónde queda el centro de la rueda de ancho, como lo arma la disposición (a la derecha con la columna de nombres). */
  cx: number;
  /** Lo que reserva el estadio para el relator (`S.bottom()`), y el techo de verdad de su caja con la línea de la corona. */
  abajo: number;
  techo: number;
  /** Dónde termina el cartel (`S.placaBajo`). */
  placa: number;
  /** La cámara en el cuadro de antes del cartel. */
  z0: number;
  y0: number;
  golpe: number;
  zMax: number;
  medallas: boolean;
}

const PANTALLAS: Pantalla[] = [
  { nombre: "1440x900, tres premios", sw: 1440, sh: 900, R: 325.75, u: 1.25, cx: 720, abajo: 106, techo: 786, placa: 384.3, z0: 2.370064, y0: -254.1, golpe: 0.3, zMax: 0.84, medallas: true },
  { nombre: "1440x900, un premio", sw: 1440, sh: 900, R: 325.75, u: 1.25, cx: 720, abajo: 106, techo: 786, placa: 335, z0: 2.299999, y0: -254.1, golpe: 0.3, zMax: 0.84, medallas: false },
  { nombre: "1440x900, tres premios con la columna (corona en dos renglones)", sw: 1440, sh: 900, R: 355.5, u: 1.25, cx: 945.5, abajo: 106, techo: 727.2, placa: 384.3, z0: 2.370064, y0: -277.29, golpe: 0.3, zMax: 0.84, medallas: true },
  { nombre: "1920x1080, un premio", sw: 1920, sh: 1080, R: 407.5, u: 1.5, cx: 960, abajo: 106, techo: 946.1, placa: 402.3, z0: 2.299999, y0: -317.85, golpe: 0.3, zMax: 0.84, medallas: false },
  { nombre: "1920x1080, tres premios", sw: 1920, sh: 1080, R: 407.5, u: 1.5, cx: 960, abajo: 106, techo: 946.1, placa: 461.9, z0: 2.370064, y0: -317.85, golpe: 0.3, zMax: 0.84, medallas: true },
  { nombre: "390x844, tres premios", sw: 390, sh: 844, R: 156, u: 0.9286, cx: 195, abajo: 118, techo: 698, placa: 353.5, z0: 1.16763, y0: -111.56, golpe: 0.55, zMax: 0.96, medallas: true },
  { nombre: "390x844, un premio", sw: 390, sh: 844, R: 156, u: 0.9286, cx: 195, abajo: 118, techo: 758, placa: 295.5, z0: 1.16763, y0: -63.58, golpe: 0.55, zMax: 0.96, medallas: false },
];

/** La franja del relator (`S.sh() - S.bottom() - 10u`). */
const franjaDe = (p: Pantalla): number => p.sh - p.abajo - 10 * p.u;
/** La zona del gajo de la flecha hasta que la cámara llega, como la arma `wheel.ts` (`zonaDelGajo`): la de siempre. */
const zonaDelGajo = (p: Pantalla): Zona => ({ x0: 8 * p.u, y0: p.placa + 12 * p.u, x1: p.sw - 8 * p.u, y1: franjaDe(p) });
/** La zona de la corona como la arma `wheel.ts` (`zonaCorona`): abajo, la franja o el techo de verdad del relator. */
const zonaDe = (p: Pantalla): Zona => ({ ...zonaDelGajo(p), y1: Math.min(franjaDe(p), p.techo - 4) });

/**
 * Los ritmos que puede tener la ruleta (`paceFactor`: los segundos del ritmo, menos el cartel y la tarjeta, sobre los
 * 17,6 de juego): rápido, normal y épico, con la tarjeta de cómo se juega y sin ella (la escena fija no la muestra).
 * Épico sin tarjeta topa en `MAX_STRETCH`.
 */
const RITMOS = [13.5 / 17.6, 17 / 17.6, 31.5 / 17.6, 35 / 17.6, 38.5 / 17.6, MAX_STRETCH];

interface Cuadro {
  t: number;
  s: number;
  x: number;
  y: number;
}

/**
 * La corona cuadro a cuadro, de a 1/64 s real como los auditores, con las cuentas de `camera.ts`: el objetivo se alcanza
 * como `update` (un paso de `1 - e^(-ritmo·dt)`), el golpe sale de `zoomDeEmocion` y lo protegido se cuida como
 * `respetar` (con `dentro`). Hasta `LLEGA_S`, el gajo de la flecha en su zona de siempre; desde ahí, la rueda entera. El
 * ritmo, pasado el cuadro del cartel, frenado con `ritmoSinSaltos`, como en `wheel.ts`. `antes` corre la corona de antes
 * del issue 507: el golpe de 0,6 y 1,1 s de juego, a ritmo 6 de juego, sobre la rueda de siempre.
 */
function corona(p: Pantalla, f: number, antes = false): Cuadro[] {
  const zona = zonaDe(p);
  const dt = 1 / 64 / f;
  const vieja = antes ? wheelInBox(p, p.placa + 10 * p.u, franjaDe(p), p.zMax, false) : null;
  const toma = vieja ?? tomaDeLaCorona(p, cajaDeLaRueda(p.R, p.u, true, p.medallas), zona, p.zMax);
  const gc = golpeDeLaCorona(f);
  const golpe: Golpe = antes ? { t0: 0, amt: p.golpe, hold: 0.6, vuelta: 1.1 } : { t0: 0, amt: p.golpe, hold: gc.sosten, vuelta: gc.vuelta };
  let x = 0, y = p.y0, zoom = p.z0, reloj = 0, escala = p.z0;
  const filas: Cuadro[] = [];
  for (let i = 0; i <= 3 * 64; i++) {
    const real = i / 64;
    let ritmo = antes ? 6 : ritmoDeLaCorona(real, f);
    if (!antes && i > 0) ritmo = ritmoSinSaltos(ritmo, zoom, toma.z, escala, zoomDeEmocion(reloj + dt, null, golpe), dt, f);
    const k = 1 - Math.exp(-ritmo * dt);
    x += (toma.x - x) * k;
    y += (toma.y - y) * k;
    zoom += (toma.z - zoom) * k;
    reloj += dt;
    let s = zoom * (1 + zoomDeEmocion(reloj, null, golpe));
    const guardia = !antes && real >= LLEGA_S ? { caja: cajaDeLaRueda(p.R, p.u, false, p.medallas), zona } : { caja: gajoDeLaFlecha(p.R), zona: zonaDelGajo(p) };
    const v = dentro(guardia.caja, guardia.zona, { x, y, z: s }, p.sw, p.sh);
    if (v.z < s) {
      zoom *= v.z / s;
      s = v.z;
    }
    x = v.x;
    y = v.y;
    escala = s;
    filas.push({ t: real, s, x, y });
  }
  return filas;
}

/** La rueda (el aro y las medallas, sin la sombra) en la pantalla, con la cámara de un cuadro. */
const ruedaEn = (p: Pantalla, c: Cuadro): Caja => enPantalla(cajaDeLaRueda(p.R, p.u, false, p.medallas), { x: c.x, y: c.y, z: c.s }, p.sw, p.sh);

/** Si la rueda entera queda encima del techo de la caja del relator, debajo del cartel y adentro de la pantalla. */
function entera(p: Pantalla, c: Cuadro): boolean {
  const b = ruedaEn(p, c);
  return b.y + b.h <= p.techo + 1e-6 && b.y >= zonaDe(p).y0 - 1e-6 && b.x >= -1e-6 && b.x + b.w <= p.sw + 1e-6;
}

/** El cambio de escala de cada cuadro contra el anterior (el primero, contra la cámara de antes del cartel). */
const cambios = (p: Pantalla, filas: Cuadro[]): number[] => filas.map((c, i) => c.s / (i ? (filas[i - 1] as Cuadro).s : p.z0) - 1);
/** El mayor cambio de escala entre dos cuadros seguidos, sin contar el del cartel. */
const mayorCambio = (p: Pantalla, filas: Cuadro[]): number => Math.max(...cambios(p, filas).slice(1).map(Math.abs));
/** Lo más que puede alejarse la escena en un cuadro de 1/64 s. */
const ALEJA_POR_CUADRO = 1 - Math.exp(-ALEJA_MAX / 64);

describe("el golpe de la corona dura en segundos reales", () => {
  it("con cualquier ritmo del selector, termina antes de que la cámara llegue", () => {
    for (const f of RITMOS) {
      const g = golpeDeLaCorona(f);
      // En la hora de la cámara (la del juego): se sostiene desde que entra, y vuelve.
      const fin = Math.max(g.sosten, ATAQUE_GOLPE) + g.vuelta;
      expect(fin * f).toBeLessThan(LLEGA_S);
      expect(g.sosten * f).toBeCloseTo(GOLPE_SOSTEN_S, 12);
      expect(g.vuelta * f).toBeCloseTo(GOLPE_VUELTA_S, 12);
      // Entra igual que antes: en la décima de juego de siempre, y se sostiene después de llegar arriba.
      expect(g.sosten).toBeGreaterThan(ATAQUE_GOLPE);
    }
  });

  it("antes duraba casi todo el cartel en el ritmo normal: 0,6 y 1,1 s de juego son 3,4 s reales", () => {
    expect((0.6 + 1.1) * (35 / 17.6)).toBeGreaterThan(3);
  });

  it("la cámara nunca llega más despacio que antes, y en segundos reales se hace más seca en el primer segundo", () => {
    for (const f of RITMOS) {
      let previo = 0;
      for (let real = 0; real <= 1.5; real += 1 / 64) {
        const r = ritmoDeLaCorona(real, f);
        expect(r).toBeGreaterThanOrEqual(RITMO_DE_ANTES);
        expect(r).toBeGreaterThanOrEqual(previo);
        previo = r;
      }
      expect(ritmoDeLaCorona(0, f) / f).toBeGreaterThanOrEqual(3);
      expect(ritmoDeLaCorona(LLEGA_S, f) / f).toBeGreaterThanOrEqual(14 - 1e-9);
    }
  });
});

describe("el freno de la cámara", () => {
  const dt = 1 / 64 / (35 / 17.6);
  const f = 35 / 17.6;

  it("sin peligro de alejarse de más, deja el ritmo como está", () => {
    expect(ritmoSinSaltos(9, 1.01, 1, 1.01, 0, dt, f)).toBe(9);
    // Acercarse no se frena: el golpe entra como siempre.
    expect(ritmoSinSaltos(9, 0.8, 1.2, 0.8, 0.3, dt, f)).toBe(9);
  });

  it("si la escena se alejaría de más, la frena justo en ALEJA_MAX por segundo real", () => {
    const zoom = 2, destino = 0.5, escala = 2.2, golpe = 0.1;
    const r = ritmoSinSaltos(40, zoom, destino, escala, golpe, dt, f);
    expect(r).toBeLessThan(40);
    const siguiente = (zoom + (destino - zoom) * (1 - Math.exp(-r * dt))) * (1 + golpe);
    expect(Math.log(escala / siguiente)).toBeCloseTo(ALEJA_MAX * dt * f, 9);
  });

  it("si el golpe solo ya la aleja de más, la cámara se queda quieta, sin ritmo negativo", () => {
    expect(ritmoSinSaltos(40, 1, 0.5, 1.5, 0, dt, f)).toBe(0);
  });

  it("el freno va en segundos reales: con cuadros más largos se aleja lo mismo por segundo", () => {
    const zoom = 2, destino = 0.5;
    for (const dtReal of [1 / 120, 1 / 64, 1 / 60, 1 / 30]) {
      const dtJuego = dtReal / f;
      const r = ritmoSinSaltos(60, zoom, destino, zoom, 0, dtJuego, f);
      const siguiente = zoom + (destino - zoom) * (1 - Math.exp(-r * dtJuego));
      expect(Math.log(zoom / siguiente) / dtReal).toBeCloseTo(ALEJA_MAX, 9);
    }
  });
});

describe("el cartel que rebota no tapa el gajo ganador", () => {
  it("el borde del cartel en el cuadro que viene: suma lo que bajó, hasta un tope, y no resta lo que subió", () => {
    expect(cartelQueViene(null, null, 10)).toBeNull();
    expect(cartelQueViene(300, null, 10)).toBeNull();
    expect(cartelQueViene(null, 300, 10)).toBe(300);
    expect(cartelQueViene(296, 300, 10)).toBe(304);
    expect(cartelQueViene(280, 300, 10)).toBe(310);
    expect(cartelQueViene(305, 300, 10)).toBe(300);
  });

  it("sin cartel no cambia nada; con cartel, la banda del gajo (desde 0,95 R) queda debajo de su borde con el margen", () => {
    expect(techoDelRebote(null, 1, 300, 2)).toBe(-Infinity);
    const R = 325.75, escala = 0.8, cartel = 420, margen = 2.5;
    const techo = techoDelRebote(cartel, escala, R, margen);
    // La guardia pone el borde de arriba del gajo de la flecha (1,02 R) en el techo: la banda queda debajo del cartel.
    const banda = techo + (gajoDeLaFlecha(R).y + BANDA_DEL_GAJO * R) * -escala;
    expect(banda).toBeCloseTo(cartel + margen, 9);
  });
});

describe("la caja de la rueda en la corona", () => {
  it("con varios premios lleva las medallas enteras, con su borde, y arriba el gajo de la flecha", () => {
    for (const p of PANTALLAS) {
      const r = radioDeMedalla(p.R, p.u);
      const medalla = MEDALLA_EN * p.R + r + Math.max(1.5, r * 0.14) / 2;
      const con = cajaDeLaRueda(p.R, p.u, false, true);
      expect(medalla).toBeGreaterThan(p.R);
      expect(-con.x).toBeCloseTo(medalla, 9);
      expect(con.x + con.w).toBeCloseTo(medalla, 9);
      expect(con.y + con.h).toBeCloseTo(medalla, 9);
      expect(-con.y).toBeGreaterThanOrEqual(Math.max(1.02 * p.R, medalla));
      const sin = cajaDeLaRueda(p.R, p.u, false, false);
      expect(sin.x).toBe(-p.R);
      expect(sin.y).toBeCloseTo(-1.02 * p.R, 9);
    }
  });

  it("con la sombra, que va corrida 10u a la derecha y 12u hacia abajo, es lo que encuadra la cámara", () => {
    const p = PANTALLAS[0] as Pantalla;
    const caja = cajaDeLaRueda(p.R, p.u, true, true);
    const sinSombra = cajaDeLaRueda(p.R, p.u, false, true);
    expect(caja.x + caja.w).toBeGreaterThanOrEqual(p.R + 10 * p.u);
    expect(caja.y + caja.h).toBeGreaterThanOrEqual(p.R + 12 * p.u);
    expect(caja.x).toBe(sinSombra.x);
    expect(caja.y).toBe(sinSombra.y);
  });

  it("la toma deja la caja entera adentro de la zona, al medio de alto, con la holgura, y no pasa de zMax", () => {
    for (const p of PANTALLAS) {
      const zona = zonaDe(p);
      const caja = cajaDeLaRueda(p.R, p.u, true, p.medallas);
      const v = tomaDeLaCorona(p, caja, zona, p.zMax);
      const b = enPantalla(caja, v, p.sw, p.sh);
      expect(v.z).toBeLessThanOrEqual(p.zMax);
      expect(v.z).toBeCloseTo(Math.min(p.zMax, cabe(caja, zona) * (1 - HOLGURA)), 9);
      expect(b.y).toBeGreaterThanOrEqual(zona.y0);
      expect(b.y + b.h).toBeLessThanOrEqual(zona.y1);
      expect(b.x).toBeGreaterThanOrEqual(zona.x0);
      expect(b.x + b.w).toBeLessThanOrEqual(zona.x1);
      expect(b.y - zona.y0).toBeCloseTo(zona.y1 - (b.y + b.h), 9);
    }
  });

  it("de ancho la deja donde la pone la disposición, acercada hacia el medio, sin salirse de la zona", () => {
    const p = PANTALLAS[1] as Pantalla;
    const zona = zonaDe(p);
    const caja = cajaDeLaRueda(p.R, p.u, true, false);
    // La rueda a la derecha, como con la columna de nombres.
    const v = tomaDeLaCorona({ ...p, cx: 1000 }, caja, zona, p.zMax);
    const centro = p.sw / 2 + (0 - v.x) * v.z;
    expect(centro).toBeCloseTo(p.sw / 2 + (1000 - p.sw / 2) * v.z, 6);
    // Demasiado a la derecha: se corre lo justo para entrar.
    const w = tomaDeLaCorona({ ...p, cx: 5000 }, caja, zona, p.zMax);
    const b = enPantalla(caja, w, p.sw, p.sh);
    expect(b.x + b.w).toBeCloseTo(zona.x1, 6);
  });
});

describe("los gajos en la corona", () => {
  it("el de cada quien que gana sale y queda prendido, aunque no haya tenido su giro, y los demás se apagan", () => {
    const de = (gana: boolean, mas: Partial<{ recien: boolean; apagado: boolean }> = {}) => gajoEnLaCorona({ gana, recien: false, apagado: false, ...mas }, 1);
    expect(de(true)).toEqual({ afuera: 1, alfa: 1 });
    expect(de(false)).toEqual({ afuera: 0, alfa: expect.closeTo(0.45) });
    // Quien ganó antes y se había apagado vuelve de a poco, y el recién salido no se mueve.
    expect(gajoEnLaCorona({ gana: true, recien: false, apagado: true }, 0)).toEqual({ afuera: 0, alfa: 0.45 });
    expect(gajoEnLaCorona({ gana: true, recien: true, apagado: true }, 0)).toEqual({ afuera: 1, alfa: 1 });
    expect(gajoEnLaCorona({ gana: false, recien: false, apagado: true }, 0)).toEqual({ afuera: 0, alfa: 0.45 });
  });

  it("la rueda se lo pregunta por todos los ganadores del show, y las medallas de quienes no giraron esperan a la corona", () => {
    const rueda = readFileSync(new URL("./wheel.ts", import.meta.url), "utf8");
    expect(rueda).toMatch(/const ganan = new Set\(winners\.map\(/);
    expect(rueda).toContain("gajoEnLaCorona({ gana: ganan.has(unidad)");
    expect(rueda).toContain("m.alFinal ? corona :");
  });
});

describe("la corona, cuadro a cuadro", () => {
  for (const p of PANTALLAS) {
    it(`${p.nombre}: desde el primer segundo la rueda entera queda entre el cartel y la caja del relator, con cualquier ritmo`, () => {
      for (const f of RITMOS) {
        const filas = corona(p, f);
        for (const c of filas.filter((x) => x.t >= LLEGA_S)) expect(entera(p, c), `ritmo ${f.toFixed(2)}, a los ${c.t.toFixed(3)} s`).toBe(true);
      }
    });

    it(`${p.nombre}: antes no llegaba en el primer segundo`, () => {
      const filas = corona(p, 35 / 17.6, true);
      expect(entera(p, filas[64] as Cuadro)).toBe(false);
    });

    it(`${p.nombre}: el cuadro del cartel no salta más que antes`, () => {
      for (const f of RITMOS) {
        const nueva = cambios(p, corona(p, f));
        const vieja = cambios(p, corona(p, f, true));
        // El gajo de la flecha protegido en la misma zona y el golpe que entra igual: el mismo cuadro, o casi.
        expect(Math.abs((1 + (nueva[0] as number)) / (1 + (vieja[0] as number)) - 1), `ritmo ${f.toFixed(2)}`).toBeLessThan(0.002);
        expect(Math.abs(nueva[0] as number), `ritmo ${f.toFixed(2)}`).toBeLessThanOrEqual(Math.abs(vieja[0] as number) + 1e-9);
      }
    });

    it(`${p.nombre}: pasado el cartel, la escena nunca se aleja más que ALEJA_MAX y el golpe no acerca más rápido que antes`, () => {
      for (const f of RITMOS) {
        const nueva = cambios(p, corona(p, f)).slice(1);
        const vieja = cambios(p, corona(p, f, true)).slice(1);
        expect(Math.max(...nueva.map((c) => -c)), `ritmo ${f.toFixed(2)}`).toBeLessThanOrEqual(ALEJA_POR_CUADRO + 1e-9);
        expect(Math.max(...nueva), `ritmo ${f.toFixed(2)}`).toBeLessThanOrEqual(Math.max(0, ...vieja) + 1e-9);
      }
    });

    it(`${p.nombre}: el golpe se sigue sintiendo`, () => {
      for (const f of RITMOS) {
        // En el primer medio segundo de juego la rueda se acerca casi tanto como antes.
        const pico = (filas: Cuadro[]): number => Math.max(...filas.filter((x) => x.t <= 0.5 * f).map((x) => x.s));
        expect(pico(corona(p, f)), `ritmo ${f.toFixed(2)}`).toBeGreaterThanOrEqual(pico(corona(p, f, true)) * 0.97);
      }
    });
  }

  it("en el escritorio, con el ritmo normal, ningún cuadro pasado el del cartel cambia más que lo que cambiaba antes", () => {
    for (const p of PANTALLAS.filter((x) => x.sw > x.sh)) {
      const f = 35 / 17.6;
      expect(mayorCambio(p, corona(p, f)), p.nombre).toBeLessThanOrEqual(mayorCambio(p, corona(p, f, true)) + 1e-9);
    }
  });

  it("es determinista: la misma corona da los mismos cuadros", () => {
    for (const p of PANTALLAS) expect(corona(p, 35 / 17.6)).toEqual(corona(p, 35 / 17.6));
  });
});

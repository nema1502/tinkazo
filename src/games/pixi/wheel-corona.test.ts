import { describe, expect, it } from "vitest";
import { MAX_STRETCH } from "../../estiramiento";
import { cabe, dentro, enPantalla, type Caja, type Zona } from "./encuadre";
import { ATAQUE_GOLPE, zoomDeEmocion, type Golpe } from "./zoom-emocion";
import {
  GOLPE_SOSTEN_S,
  GOLPE_VUELTA_S,
  HOLGURA,
  LLEGA_S,
  MEDALLA_EN,
  RITMO_DE_ANTES,
  cajaDeLaRueda,
  golpeDeLaCorona,
  radioDeMedalla,
  ritmoDeLaCorona,
  tomaDeLaCorona,
} from "./wheel-corona";
import { wheelInBox } from "./wheel-zoom-final";

/**
 * La corona de la ruleta (issue 507): la cámara llega a la rueda entera en un segundo real y, con varios premios, ninguna
 * medalla queda debajo de la caja del relator. Las pantallas son las medidas en la revisión de producción, cuadro a
 * cuadro con `?pose=wheel` y `?pose=wheel&nw=3`: el radio de la rueda, la unidad, la cámara del cuadro de antes del
 * cartel, el borde de abajo del cartel con uno y con tres premios y el techo de la caja del relator (en el celular, la
 * corona con tres nombres va en tres renglones).
 */

interface Pantalla {
  nombre: string;
  sw: number;
  sh: number;
  R: number;
  u: number;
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
  { nombre: "1440x900, tres premios", sw: 1440, sh: 900, R: 325.75, u: 1.25, abajo: 106, techo: 786, placa: 384.3, z0: 2.370064, y0: -254.1, golpe: 0.3, zMax: 0.84, medallas: true },
  { nombre: "1440x900, un premio", sw: 1440, sh: 900, R: 325.75, u: 1.25, abajo: 106, techo: 786, placa: 335, z0: 2.299999, y0: -254.1, golpe: 0.3, zMax: 0.84, medallas: false },
  { nombre: "390x844, tres premios", sw: 390, sh: 844, R: 156, u: 0.9286, abajo: 118, techo: 698, placa: 353.5, z0: 1.16763, y0: -111.56, golpe: 0.55, zMax: 0.96, medallas: true },
  { nombre: "390x844, un premio", sw: 390, sh: 844, R: 156, u: 0.9286, abajo: 118, techo: 758, placa: 295.5, z0: 1.16763, y0: -63.58, golpe: 0.55, zMax: 0.96, medallas: false },
];

/** La zona de la corona como la arma `wheel.ts` (`zonaCorona`). */
const zonaDe = (p: Pantalla): Zona => ({ x0: 8 * p.u, y0: p.placa + 12 * p.u, x1: p.sw - 8 * p.u, y1: Math.min(p.sh - p.abajo - 10 * p.u, p.techo - 4) });

/**
 * Los ritmos que puede tener la ruleta (`paceFactor`: los segundos del ritmo, menos el cartel y la tarjeta, sobre los
 * 17,6 de juego): rápido, normal y épico, con la tarjeta de cómo se juega y sin ella (la escena fija no la muestra).
 * Épico sin tarjeta topa en `MAX_STRETCH`.
 */
const RITMOS = [13.5 / 17.6, 17 / 17.6, 31.5 / 17.6, 35 / 17.6, 38.5 / 17.6, MAX_STRETCH];

/**
 * La corona cuadro a cuadro, de a 1/64 s real como los auditores, con las cuentas de `camera.ts`: el objetivo se alcanza
 * como `update` (un paso de `1 - e^(-ritmo·dt)`), el golpe sale de `zoomDeEmocion` y lo protegido se cuida como
 * `respetar` (con `dentro`). Arriba, el gajo de la flecha desde el golpe; desde `LLEGA_S`, la rueda entera. `antes`
 * corre la corona de antes: el golpe de 0,6 y 1,1 s de juego, a ritmo 6 de juego, sobre la rueda de siempre.
 */
function corona(p: Pantalla, f: number, antes = false): { t: number; s: number; x: number; y: number }[] {
  const zona = zonaDe(p);
  const dt = 1 / 64 / f;
  const vieja = antes ? wheelInBox({ ...p, cx: p.sw / 2 }, p.placa + 10 * p.u, p.sh - p.abajo - 10 * p.u, p.zMax, false) : null;
  const toma = vieja ?? tomaDeLaCorona({ ...p, cx: p.sw / 2 }, cajaDeLaRueda(p.R, p.u, true, p.medallas), zona, p.zMax);
  const gc = golpeDeLaCorona(f);
  const golpe: Golpe = antes ? { t0: 0, amt: p.golpe, hold: 0.6, vuelta: 1.1 } : { t0: 0, amt: p.golpe, hold: gc.sosten, vuelta: gc.vuelta };
  const cuña: Caja = { x: -0.2 * p.R, y: -1.02 * p.R, w: 0.4 * p.R, h: 0.62 * p.R };
  const zonaCuña = antes ? { ...zona, y1: p.sh - p.abajo - 10 * p.u } : zona;
  let x = 0, y = p.y0, zoom = p.z0, reloj = 0;
  const filas: { t: number; s: number; x: number; y: number }[] = [];
  for (let i = 0; i <= 3 * 64; i++) {
    const real = i / 64;
    const ritmo = antes ? 6 : ritmoDeLaCorona(real, f);
    const k = 1 - Math.exp(-ritmo * dt);
    x += (toma.x - x) * k;
    y += (toma.y - y) * k;
    zoom += (toma.z - zoom) * k;
    reloj += dt;
    let s = zoom * (1 + zoomDeEmocion(reloj, null, golpe));
    const guardia = !antes && real >= LLEGA_S ? { caja: cajaDeLaRueda(p.R, p.u, false, p.medallas), zona } : { caja: cuña, zona: zonaCuña };
    const v = dentro(guardia.caja, guardia.zona, { x, y, z: s }, p.sw, p.sh);
    if (v.z < s) {
      zoom *= v.z / s;
      s = v.z;
    }
    x = v.x;
    y = v.y;
    filas.push({ t: real, s, x, y });
  }
  return filas;
}

/** La rueda (el aro y las medallas, sin la sombra) en la pantalla, con la cámara de un cuadro. */
const ruedaEn = (p: Pantalla, c: { s: number; x: number; y: number }): Caja => enPantalla(cajaDeLaRueda(p.R, p.u, false, p.medallas), { x: c.x, y: c.y, z: c.s }, p.sw, p.sh);

/** Si la rueda entera queda encima del techo de la caja del relator, debajo del cartel y adentro de la pantalla. */
function entera(p: Pantalla, c: { s: number; x: number; y: number }): boolean {
  const b = ruedaEn(p, c);
  return b.y + b.h <= p.techo + 1e-6 && b.y >= zonaDe(p).y0 - 1e-6 && b.x >= -1e-6 && b.x + b.w <= p.sw + 1e-6;
}

/** El mayor cambio de escala entre dos cuadros seguidos, desde el cuadro `desde`. */
const mayorCambio = (filas: { s: number }[], desde = 1): number => {
  let peor = 0;
  for (let i = Math.max(1, desde); i < filas.length; i++) peor = Math.max(peor, Math.abs((filas[i] as { s: number }).s / (filas[i - 1] as { s: number }).s - 1));
  return peor;
};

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
      expect(ritmoDeLaCorona(LLEGA_S, f) / f).toBeGreaterThanOrEqual(7 - 1e-9);
    }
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
      const v = tomaDeLaCorona({ ...p, cx: p.sw / 2 }, caja, zona, p.zMax);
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
      expect(entera(p, filas[64] as { s: number; x: number; y: number })).toBe(false);
    });

    it(`${p.nombre}: el golpe se sigue sintiendo y ningún cuadro cambia más que en la corona de antes`, () => {
      for (const f of RITMOS) {
        const nueva = corona(p, f);
        const vieja = corona(p, f, true);
        // El cuadro del cartel es casi el mismo: el gajo de la flecha protegido desde el golpe, y el golpe que entra.
        expect(Math.abs((nueva[0] as { s: number }).s / (vieja[0] as { s: number }).s - 1)).toBeLessThan(0.002);
        // Con el cuadro de antes del cartel, el mayor cambio de escala entre dos cuadros no pasa del de la corona de antes.
        const conElDeAntes = (filas: { s: number }[]): number => Math.max(Math.abs((filas[0] as { s: number }).s / p.z0 - 1), mayorCambio(filas));
        expect(conElDeAntes(nueva), `ritmo ${f.toFixed(2)}`).toBeLessThanOrEqual(conElDeAntes(vieja) + 1e-9);
        // El golpe se ve: en el primer medio segundo de juego la rueda se acerca casi tanto como antes.
        const pico = (filas: { t: number; s: number }[]): number => Math.max(...filas.filter((x) => x.t <= 0.5 * f).map((x) => x.s));
        expect(pico(nueva), `ritmo ${f.toFixed(2)}`).toBeGreaterThanOrEqual(pico(vieja) * 0.97);
      }
    });
  }

  it("en el escritorio, con el ritmo normal o el épico, pasado el cuadro del cartel la rueda se aleja sin cambiar más de 3,5 % entre dos cuadros", () => {
    // Llega en un segundo y no en más de tres: se aleja más rápido que antes (que cambiaba de 2,3 a 2,8 % por cuadro), con
    // la cámara cada vez más seca y sin saltos. En el rápido la cámara ya llegaba así de seca y queda como estaba.
    for (const p of PANTALLAS.filter((x) => x.sw > x.sh)) for (const f of RITMOS.filter((x) => x > 1.5)) expect(mayorCambio(corona(p, f)), `${p.nombre}, ritmo ${f.toFixed(2)}`).toBeLessThan(0.035);
  });

  it("es determinista: la misma corona da los mismos cuadros", () => {
    for (const p of PANTALLAS) expect(corona(p, 35 / 17.6)).toEqual(corona(p, 35 / 17.6));
  });
});

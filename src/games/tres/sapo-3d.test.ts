import { readFileSync } from "node:fs";
import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { writeStory } from "../drama";
import { alturaDeCabeza, tamDeRanita } from "../pixi/sapo-coro";
import { planQualifier } from "../pixi/qualifier";
import { HAND, MOUTH, SAPO_MAX, caminoDeLaUltima, enElCamino, holeLayout, optsForArc, planThrows, type Point } from "../pixi/sapo-plan";
import { Q_FLY, Q_SHOW, Q_WAVE, WOBBLE, tiemposDeTiros } from "../pixi/sapo-tiempos";
import { assignSlots } from "../pixi/slots";
import { aplicarPose, crearMapa, poseCamara, type Pose3D } from "./camara";
import { compararPuestos, type Puesto2D } from "./prueba";
import {
  ACENTOS, CAJON_MESA, MADERA_RUSTICA, SEGUIR, SOBRE_TAPA, TAPA_Y, TORO_R, TORO_T, ZOOM_MAX, agarraDe, alturaRana, anchoCajon, aroDestacado, cajaDeAro,
  camaraDeLaUltima, camaraDelSapo, camaraDelTiro, cercaniaDelTiro, conCielo, colorTabla, deltaCamara, elevacionDe, encajarAntes, fondoCajon, franjaAguayo, lugarDelMundo,
  luzDelGolpe, mezclarPose, munecaDe, perfilDeLaUltima, perfilDelTiro, perfilSapo, pesoDeLaUltima, poseArgolla, poseCoronada, proyectorDe, teeterSapo,
  tomaDeArgolla, type AgujeroSapo, type ArgollaSapo, type AroDestacado, type EstadoArgolla, type PoseArgolla,
} from "./sapo-3d";

/**
 * El sapo en 3D no decide nada: dibuja lo que el plan 2D ya puso. Estas pruebas cuidan que las posiciones que dibuja son
 * las del plan (ida y vuelta por la cuenta de la casa, mismo orden), que quien gana en el 2D es el agujero más cercano a la
 * última argolla en el 3D, que ninguna argolla se mete por debajo de la tapa fuera de su agujero y que la cámara no
 * depende de quién gana.
 */

const aqui = new URL(".", import.meta.url);
const fuente = (f: string): string => readFileSync(new URL(f, aqui), "utf8");

function rngOf(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let q = Math.imul(s ^ (s >>> 15), 1 | s);
    q = (q + Math.imul(q ^ (q >>> 7), 61 | q)) ^ q;
    return ((q ^ (q >>> 14)) >>> 0) / 4294967296;
  };
}

/** Lo mismo que arma `sapoPixi` antes de dibujar, sin Pixi: la clasificatoria, los agujeros, los tiros y sus horas. */
function planSapo(all: number, ganadores: number[], semilla: number) {
  const rng = rngOf(semilla);
  const prizesAll = [...ganadores].reverse();
  const Q = planQualifier(all, prizesAll, SAPO_MAX, rng);
  const n = Q.finalists.length;
  const prizes = Q.finalWinners;
  const last = prizes.length - 1;
  const L = holeLayout(n);
  const story = writeStory(rng, Math.max(2, n), (prizes[last] as number) % Math.max(2, n));
  const plan = assignSlots(n, prizes, rng);
  const throws = planThrows(n, plan.winnerSlots, rng, optsForArc(story.arc), true);
  const tSeated = Q_SHOW + Q.waves.length * Q_WAVE + Q_FLY;
  const linea = tiemposDeTiros(throws, last, tSeated, all);
  const camino = prizes.length === 1 ? caminoDeLaUltima(n, plan.winnerSlots[0] as number, story.arc, rng) : null;
  return { L, plan, throws, linea, Q, last, camino };
}

/** La pantalla de ejemplo: centro, píxeles por unidad de la mesa y aplastamiento (ancho 1366 y celular 390). */
const PANTALLAS = [
  { nombre: "ancho", mesa: { cx: 683, cy: 330, sc: 250, tilt: 0.62 }, u: 1.067 },
  { nombre: "celular", mesa: { cx: 195, cy: 380, sc: 110, tilt: 0.95 }, u: 0.54 },
];
const P = (m: { cx: number; cy: number; sc: number; tilt: number }, p: Point): Point => ({ x: m.cx + p.x * m.sc, y: m.cy + p.y * m.sc * m.tilt });

const QS = [0.25, 0.5, 0.7, 0.88, 1];

describe("el 3D dibuja las posiciones del plan 2D del sapo", () => {
  for (const pant of PANTALLAS) {
    for (const personas of [5, 18, 30]) {
      for (const semilla of [1, 2, 3, 4]) {
        it(`${pant.nombre}, ${personas} personas, semilla ${semilla}: agujeros y argollas vuelven intactos y en el mismo orden`, () => {
          const ganadores = [semilla % personas];
          const { L, throws, linea } = planSapo(personas, ganadores, semilla);
          const perfil = perfilSapo(pant.mesa.tilt);
          for (const q of QS) {
            const t = linea.corona * q;
            const puestos: Puesto2D[] = L.holes.map((h, s) => {
              const p = P(pant.mesa, h);
              return { id: s, x: p.x, y: p.y, alto: 0 };
            });
            throws.forEach((th, i) => {
              if (t < (linea.tiros[i] as { land: number }).land) return;
              const p = P(pant.mesa, th.landing);
              puestos.push({ id: 100 + i, x: p.x, y: p.y, alto: i % 3 === 0 ? 14 : 0 });
            });
            expect(compararPuestos(puestos, perfil, pant.u)).toEqual([]);
          }
        });
      }
    }
  }

  it("el grupo de la mesa lleva cada punto al mismo lugar que la cuenta de la casa", () => {
    for (const pant of PANTALLAS) {
      const perfil = perfilSapo(pant.mesa.tilt);
      const mapa = crearMapa(perfil, pant.u);
      const { px, pz, K, Kz } = lugarDelMundo(mapa, pant.mesa);
      const L = holeLayout(12);
      for (const h of L.holes) {
        const dos = P(pant.mesa, h);
        const [x3, , z3] = mapa.a3D(dos.x, dos.y, 0);
        // El punto de la mesa, por el grupo (posición + escala) y por la cuenta directa, es el mismo.
        expect(px + K * h.x).toBeCloseTo(x3, 6);
        expect(pz + Kz * h.y).toBeCloseTo(z3, 6);
      }
      // La altura de la mesa (un punto levantado `a` unidades) es la altura del dibujo a la misma escala.
      const [, y3] = mapa.a3D(0, 0, 0.5 * pant.mesa.sc);
      expect(K * 0.5).toBeCloseTo(y3, 6);
    }
  });

  for (const personas of [5, 18, 30]) {
    for (const semilla of [1, 2, 3, 4, 5, 6]) {
      it(`${personas} personas, semilla ${semilla}: el agujero más cercano a la última argolla, en 3D, es el de quien gana en el 2D`, () => {
        const ganadores = [semilla % personas, (semilla + 1) % personas].slice(0, semilla % 2 ? 1 : 2);
        const { L, plan, throws, last } = planSapo(personas, ganadores, semilla);
        const pant = PANTALLAS[semilla % 2] as (typeof PANTALLAS)[number];
        const mapa = crearMapa(perfilSapo(pant.mesa.tilt), pant.u);
        const { px, pz, K, Kz } = lugarDelMundo(mapa, pant.mesa);
        const aqui3D = (p: Point): [number, number] => [px + K * p.x, pz + Kz * p.y];
        const fin = throws[throws.length - 1] as (typeof throws)[number];
        const [lx, lz] = aqui3D(fin.landing);
        let mejor = -1, d = Infinity;
        L.holes.forEach((h, s) => {
          const [hx, hz] = aqui3D(h);
          const dd = Math.hypot(hx - lx, hz - lz);
          if (dd < d) { d = dd; mejor = s; }
        });
        expect(mejor).toBe(plan.winnerSlots[last]);
        // Y la última argolla cae adentro del aro de su agujero, con la escala del 3D.
        expect(d).toBeLessThan(L.holeR * K);
      });
    }
  }
});

/** Una argolla de ejemplo en el estado dado. */
const arg = (estado: EstadoArgolla, resto: Partial<ArgollaSapo> = {}): ArgollaSapo => ({
  estado, suelo: { x: 0.3, y: 0.7 }, alto: 0, escala: 1, alfa: 1, u: 0, edad: 0, ultima: false, borde: null, ...resto,
});

const FR = 0.34, BR = 0.08;
const MANO = [HAND.x * 0.86, 0.13, HAND.y * 0.82] as const;
const BOCA = [0, 0.72 * FR, 0.5 * FR] as const;

describe("ninguna argolla se mete por debajo de la tapa fuera de un agujero", () => {
  it("en el baile del borde, el punto más bajo nunca baja de la tapa (con cualquier inclinación y rumbo)", () => {
    const L = holeLayout(12);
    for (let s = 0; s < L.holes.length; s++) {
      const h = L.holes[s] as Point;
      for (let a = 0; a < 12; a++) {
        const ang = (a / 12) * Math.PI * 2;
        const suelo = { x: h.x + Math.cos(ang) * L.holeR * 1.3, y: h.y + Math.sin(ang) * L.holeR * 1.3 };
        for (let i = 0; i <= 40; i++) {
          const u = i / 40;
          const hop = BR * 0.9 * (1 - u) * Math.abs(Math.sin(u * WOBBLE * 15));
          const p = poseArgolla(arg("baile", { suelo, borde: h, u, edad: u * WOBBLE, alto: hop }), BR, FR, MANO, BOCA);
          expect(p.bajo).toBeGreaterThanOrEqual(TAPA_Y - 1e-9);
          expect(p.visible).toBe(true);
        }
      }
    }
  });

  it("en el vuelo, al rodar y al salir de la boca nunca baja de la tapa", () => {
    for (const estado of ["vuelo", "rueda", "boca-sale"] as const) {
      for (let i = 0; i <= 50; i++) {
        const u = i / 50;
        const alto = 4 * 0.9 * u * (1 - u);
        for (const suelo of [{ x: 0.9, y: 0.4 }, { x: -1, y: -0.5 }, MOUTH, { x: 0.05, y: 0.05 }]) {
          const p = poseArgolla(arg(estado, { suelo, alto, u, edad: u * 0.8 }), BR, FR, MANO, BOCA);
          expect(p.bajo).toBeGreaterThanOrEqual(TAPA_Y - 1e-9);
        }
      }
    }
  });

  it("solo la argolla que cae en su agujero se hunde por debajo de la tapa", () => {
    const hunde = poseArgolla(arg("hunde", { u: 0.9 }), BR, FR, MANO, BOCA);
    expect(hunde.y).toBeLessThan(0);
    // Y al terminar de hundirse ya no se ve.
    expect(poseArgolla(arg("hunde", { u: 1 }), BR, FR, MANO, BOCA).visible).toBe(false);
    // Ningún otro estado baja de la tapa en su punto de reposo.
    for (const estado of ["mano", "vuelo", "rueda", "baile", "boca-sale"] as const) {
      expect(poseArgolla(arg(estado, { u: 0.3, edad: 0.2 }), BR, FR, MANO, BOCA).bajo).toBeGreaterThanOrEqual(TAPA_Y - 1e-9);
    }
  });

  it("la rana no se atraviesa: encima de su cuerpo la argolla queda por encima", () => {
    for (const x of [-0.2, 0, 0.2]) {
      for (const z of [-0.2, 0, 0.1]) {
        const cuerpo = alturaRana(x, z, FR);
        const p = poseArgolla(arg("vuelo", { suelo: { x, y: z }, u: 0.9, alto: 0 }), BR, FR, MANO, BOCA);
        expect(p.y).toBeGreaterThanOrEqual(cuerpo);
      }
    }
  });

  it("la argolla de un acierto no se hunde: queda puesta en la cabeza de su ranita, y lo dice el 2D recién cuando cayó", () => {
    const f = fuente("../pixi/sapo.ts");
    const idx = f.indexOf('st: "corona"');
    expect(idx).toBeGreaterThan(0);
    expect(f.slice(Math.max(0, idx - 400), idx)).toContain('o.th.kind === "hit"');
    expect(f).not.toContain('st: "hunde"');
    // Mientras vuela hay una argolla. Con la corona puesta, la dibuja su propia malla.
    expect(poseArgolla(arg("corona", { agujero: 2, edad: 0.4 }), BR, FR, MANO, BOCA).visible).toBe(false);
  });
});

describe("la cámara 3D sigue al director y no sabe quién gana", () => {
  it("entra 6 grados más alta, baja a su altura en 2,5 s, y con la tensión baja 4 grados más; en el golpe, 3", () => {
    expect(deltaCamara(0, 0, -1)).toBeCloseTo((6 * Math.PI) / 180, 2);
    expect(deltaCamara(2.5, 0, -1)).toBeCloseTo(0, 6);
    expect(deltaCamara(10, 1, -1)).toBeCloseTo((-4 * Math.PI) / 180, 2);
    expect(deltaCamara(20, 1, 19.9)).toBeLessThan(deltaCamara(20, 1, -1) + 1e-9);
    // Nunca mareante: ni 12 grados de diferencia en todo el show.
    for (let t = 0; t < 30; t += 0.1) expect(Math.abs(deltaCamara(t, Math.min(1, t / 20), t > 25 ? 25 : -1))).toBeLessThan((12 * Math.PI) / 180);
  });

  it("la cámara depende del reloj, de la tensión y del golpe, y de nada más (no recibe quién gana)", () => {
    const src = fuente("sapo-3d.ts");
    const firma = src.slice(src.indexOf("export function deltaCamara"), src.indexOf("export function luzDelGolpe"));
    expect(firma).toContain("(t: number, tension: number, golpe: number)");
    expect(firma).not.toMatch(/ganador|winner|slot/i);
  });

  it("la elevación sale del aplastamiento del 2D: 38 grados de frente a la pantalla ancha, 63 en el celular", () => {
    expect((elevacionDe(0.62) * 180) / Math.PI).toBeCloseTo(38.3, 0);
    expect((elevacionDe(0.95) * 180) / Math.PI).toBeCloseTo(63, 0);
  });

  it("el acercamiento del director se recorta en 3D para que la mesa entera siga en cuadro, sin saltos y sin saber quién gana", () => {
    const w = 1366, h = 768;
    const base = { x: w / 2, y: h / 2, zoom: 1, rot: 0, sacudonX: 0, sacudonY: 0 };
    // Hasta el tope, la cámara es la del director, tal cual.
    for (const z of [0.7, 1, ZOOM_MAX]) expect(camaraDelSapo({ ...base, zoom: z, x: 900, y: 200 }, w, h)).toEqual({ ...base, zoom: z, x: 900, y: 200 });
    // Más allá, el zoom queda en el tope y el centro vuelve hacia el de la pantalla.
    const c = camaraDelSapo({ ...base, zoom: 1.5, x: 900, y: 200 }, w, h);
    expect(c.zoom).toBe(ZOOM_MAX);
    expect(Math.abs(c.x - w / 2)).toBeLessThan(Math.abs(900 - w / 2));
    expect(Math.abs(c.y - h / 2)).toBeLessThan(Math.abs(200 - h / 2));
    // Continua: pasar el tope por un pelo no mueve la cámara.
    const a = camaraDelSapo({ ...base, zoom: ZOOM_MAX, x: 900, y: 200 }, w, h);
    const b = camaraDelSapo({ ...base, zoom: ZOOM_MAX + 0.001, x: 900, y: 200 }, w, h);
    expect(Math.abs(a.x - b.x)).toBeLessThan(3);
    expect(Math.abs(a.y - b.y)).toBeLessThan(3);
    const src = fuente("sapo-3d.ts");
    const firma = src.slice(src.indexOf("export function camaraDelSapo"), src.indexOf("export function deltaCamara"));
    expect(firma).not.toMatch(/ganador|winner|slot/i);
  });

  it("la luz nunca baja: con la lluvia los focos suben un cuarto y se quedan así", () => {
    expect(luzDelGolpe(5, -1)).toBe(1);
    expect(luzDelGolpe(5, 6)).toBe(1);
    let antes = 1;
    for (let t = 6; t < 12; t += 0.02) {
      const l = luzDelGolpe(t, 6);
      expect(l).toBeGreaterThanOrEqual(antes - 1e-9);
      expect(l - antes).toBeLessThan(0.03);
      antes = l;
    }
    expect(antes).toBeCloseTo(1.25, 6);
  });
});

describe("las argollas siguen amarillas, sin los colores de la bandera", () => {
  const codigo = fuente("sapo-3d.ts");
  it("la argolla lleva el material amarillo de siempre, sin cara ni franjas pintadas", () => {
    expect(codigo).toContain("const matArgolla = mat.plano(AMARILLO);");
    expect(codigo).not.toContain("pintarArgolla");
    expect(codigo).not.toContain("texturaBandera");
    expect(codigo).not.toContain("franjaBandera");
  });

  it("la mesa tampoco los lleva: ni banderines, ni guarda, ni aguayo con la bandera", () => {
    expect(codigo).not.toMatch(/BANDERA|0xd52b1e|0xf9e300|0x007934|[Ww]iphala/);
  });
});

describe("los adornos de la mesa van con los cinco acentos de la casa", () => {
  it("los acentos son los de la paleta, en los dos temas", () => {
    expect(ACENTOS.claro).toEqual([0xe93d9c, 0xff7a1a, 0x00a896, 0xffc629, 0x6c4ce0]);
    expect(ACENTOS.oscuro).toEqual([0xff5cb3, 0xff8b3d, 0x17c3b2, 0xffd24d, 0x9b7bff]);
  });

  it("el aguayo cicla por los cinco acentos del tema, sin azar", () => {
    for (const tema of ["claro", "oscuro"] as const) {
      for (let i = -5; i < 15; i++) expect(franjaAguayo(tema, i)).toBe(ACENTOS[tema][((i % 5) + 5) % 5]);
    }
  });

  it("los banderines, la guarda de la tapa y la tela del aguayo salen de los acentos del tema", () => {
    const codigo = fuente("sapo-3d.ts");
    expect(codigo).toContain("ACENTOS[tema][i % 5]");
    expect(codigo).toContain("hex(franjaAguayo(tema, k))");
    expect(codigo).toContain("texturaAguayo(tema");
  });
});

describe("la mesa rústica más grande, de madera", () => {
  it("es más grande: tapa más ancha que antes, tablón más grueso, patas más altas y marco rústico", () => {
    // Antes: tapa tableR*2.1 / tableR*2.05, losa 0,14, cuerpo 0,55.
    expect(anchoCajon(1.55)).toBeGreaterThan(1.55 * 2.1);
    expect(fondoCajon(1.55)).toBeGreaterThan(1.55 * 2.05);
    expect(CAJON_MESA.losa).toBeGreaterThan(0.14);
    expect(CAJON_MESA.cuerpoAlto).toBeGreaterThan(0.55);
    expect(CAJON_MESA.pataGrosor).toBeGreaterThan(0.1);
    expect(CAJON_MESA.bordeGrosor).toBeGreaterThan(0.09);
  });

  it("el sobresalir de la tapa deja los agujeros donde estaban, lejos del borde", () => {
    const L = holeLayout(SAPO_MAX);
    const fuera = Math.max(...L.holes.map((h) => Math.hypot(h.x, h.y))) + L.holeR;
    expect(fuera).toBeLessThanOrEqual(1.55); // los agujeros caben en la mesa del 2D
    for (const s of [SOBRE_TAPA.x, SOBRE_TAPA.z]) {
      expect(s).toBeGreaterThan(0.1);
      expect(s).toBeLessThan(0.3);
    }
    // El marco rústico nunca llega a los agujeros.
    expect(fondoCajon(1.55) / 2 - CAJON_MESA.bordeGrosor).toBeGreaterThan(fuera);
    expect(anchoCajon(1.55) / 2 - CAJON_MESA.bordeGrosor).toBeGreaterThan(fuera);
  });

  it("la madera: varios tonos de marrón ricos, distintos entre sí, con variación de tabla a tabla y sin azar", () => {
    const marron = (c: number): boolean => {
      const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
      return r > g && g > b && r > 60 && b < 140;
    };
    for (const tema of ["claro", "oscuro"] as const) {
      const tonos = MADERA_RUSTICA[tema];
      expect(tonos.length).toBeGreaterThanOrEqual(3);
      expect(new Set(tonos).size).toBe(tonos.length);
      for (const c of tonos) expect(marron(c), `0x${c.toString(16)} en ${tema}`).toBe(true);
    }
    // El tono de cada tabla es siempre el mismo (función del índice, no del azar) y cicla.
    for (const tema of ["claro", "oscuro"] as const) {
      const n = MADERA_RUSTICA[tema].length;
      for (let i = 0; i < n * 2; i++) expect(colorTabla(tema, i)).toBe(MADERA_RUSTICA[tema][i % n]);
      for (let i = 0; i < n - 1; i++) expect(colorTabla(tema, i)).not.toBe(colorTabla(tema, i + 1));
    }
    expect(fuente("sapo-3d.ts")).not.toMatch(/Math\.random/);
  });

  it("los adornos están en el cajón: banderines, faja de aguayo y marco de tablas", () => {
    const tres = fuente("sapo-3d.ts");
    expect(tres).toContain("banderines.poner(");
    expect(tres).toContain("texturaAguayo(");
    expect(tres).toContain("CAJON_MESA.losa");
    expect(tres).toContain("CAJON_MESA.cuerpoAlto");
  });
});

describe("el sapo en 3D usa la casa y no cambia lo que pasa", () => {
  it("coloca con el mapa de la casa, sin azar y sin importar el motor desde el 2D", () => {
    const tres = fuente("sapo-3d.ts");
    expect(tres).toContain("mapa.a3D(");
    expect(tres).not.toContain("Math.random");
    const dos = fuente("../pixi/sapo.ts");
    const importes = dos.split("\n").filter((l) => /^\s*import\s/.test(l) && l.includes("/tres/"));
    for (const l of importes) expect(l, l).toMatch(/import type\b|\/tres\/enchufe"/);
    expect(dos).not.toMatch(/from "three"/);
  });

  it("el 2D no le pasa al 3D nada del ganador antes de que su argolla caiga", () => {
    const dos = fuente("../pixi/sapo.ts");
    // lit (el aro amarillo) sale de los tiros que ya aterrizaron.
    expect(dos).toContain('for (const o of tosses) if (o.th.kind === "hit" && tAll >= o.land) lit.set(');
    // La mirada de la rana al agujero ganador es solo después de la corona.
    expect(dos).toContain("mira: crowned ?");
  });
});

describe("el primer plano del final en 3D: lo que se ve de cerca y despejado", () => {
  const w = 844, h = 390;
  const base = { x: w / 2, y: h / 2, zoom: 1, rot: 0, sacudonX: 0, sacudonY: 0 };

  it("sin primer plano, el tope de siempre; con el primer plano entero, la cámara del director tal cual, y sin saltos entre medio", () => {
    const dir = { ...base, zoom: 3.2, x: 520, y: 150 };
    expect(camaraDelSapo(dir, w, h, ZOOM_MAX, 0)).toEqual(camaraDelSapo(dir, w, h));
    expect(camaraDelSapo(dir, w, h, ZOOM_MAX, 1)).toEqual(dir);
    let antes = camaraDelSapo(dir, w, h, ZOOM_MAX, 0);
    for (let i = 1; i <= 100; i++) {
      const c = camaraDelSapo(dir, w, h, ZOOM_MAX, i / 100);
      // Cada centésimo de avance mueve poco y siempre hacia la del director.
      expect(c.zoom).toBeGreaterThanOrEqual(antes.zoom);
      expect(Math.abs(c.zoom - antes.zoom)).toBeLessThan(0.05);
      expect(Math.abs(c.x - antes.x)).toBeLessThan(3);
      expect(Math.abs(c.y - antes.y)).toBeLessThan(3);
      antes = c;
    }
    // Por debajo del tope no cambia nada.
    expect(camaraDelSapo({ ...base, zoom: 1.05 }, w, h, ZOOM_MAX, 0.5)).toEqual({ ...base, zoom: 1.05 });
  });

  const trazo = { holes: [{ x: -0.6, y: 0.2 }, { x: 0.5, y: -0.3 }, { x: 0.1, y: 0.6 }], holeR: 0.145, frogR: 0.34, tableR: 1.55 };
  const ag = (lits: number[]): AgujeroSapo[] => lits.map((lit) => ({ nace: 1, aro: 0xff0000, lit }));

  it("el aro destacado es el del agujero encendido del todo, con lo que dibuja: el aro y, desde el golpe, el anillo que crece", () => {
    expect(aroDestacado({ trazo, agujeros: ag([0, 0.6, 0]), t: 9, golpe: -1, adentro: -1 })).toBeNull();
    const antes = aroDestacado({ trazo, agujeros: ag([0.6, 1, 0]), t: 9, golpe: -1, adentro: 5 });
    expect(antes).not.toBeNull();
    const a = antes as AroDestacado;
    expect(a.x).toBe(0.5);
    expect(a.z).toBe(-0.3);
    // El aro: radio 1,08 del agujero y su tubo de 0,13.
    expect(a.radio).toBeCloseTo(0.145 * 1.08 * 1.13, 9);
    expect(a.alto).toBeGreaterThan(a.bajo);
    const golpe = aroDestacado({ trazo, agujeros: ag([0.6, 1, 0]), t: 10.5, golpe: 10, adentro: 5 }) as AroDestacado;
    // El anillo amarillo: 1,1 del agujero, crecido 15 % a los 0,3 s, con su tubo de 0,2.
    expect(golpe.radio).toBeCloseTo(0.145 * 1.1 * 1.15 * 1.2, 9);
    // Con el salto de la tapa al caer la última argolla, el aro sube.
    const salta = aroDestacado({ trazo, agujeros: ag([0, 1, 0]), t: 5.125, golpe: -1, adentro: 5 }) as AroDestacado;
    expect(salta.bajo).toBeGreaterThan(a.bajo);
  });

  it("la caja del aro en la pantalla es la de su contorno proyectado, con la escala de la mesa", () => {
    const aro: AroDestacado = { x: 0.5, z: -0.3, radio: 0.2, bajo: 0, alto: 0.05 };
    const lugar = { px: 10, pz: 20, K: 2, Kz: 3 };
    // Una proyección lineal: x a la derecha, z hacia abajo, la altura hacia arriba.
    const caja = cajaDeAro(aro, lugar, (x, y, z) => ({ x: 100 + 10 * x, y: 50 + 10 * z - 10 * y })) as { x: number; y: number; w: number; h: number };
    expect(caja.x).toBeCloseTo(100 + 10 * (10 + 2 * (0.5 - 0.2)), 6);
    expect(caja.w).toBeCloseTo(10 * 2 * 2 * 0.2, 6);
    expect(caja.y).toBeCloseTo(50 + 10 * (20 + 3 * (-0.3 - 0.2)) - 10 * 2 * 0.05, 6);
    expect(caja.h).toBeCloseTo(10 * 3 * 2 * 0.2 + 10 * 2 * 0.05, 6);
    expect(cajaDeAro(aro, lugar, () => null)).toBeNull();
  });

  it("la proyección antes de dibujar es la de la cámara 3D: el punto mirado cae en el centro y el acercamiento agranda la caja", () => {
    const perfil = perfilSapo(0.62);
    const u = 0.54;
    const mapa = crearMapa(perfil, u);
    const mesa = { cx: 422, cy: 200, sc: 120, tilt: 0.62 };
    const lugar = lugarDelMundo(mapa, mesa);
    const cam = { ...base, x: 430, y: 190, zoom: 1.6 };
    const pose = poseCamara(cam, h, u, perfil);
    const c = proyectorDe(cam, w, h, u, perfil)(...pose.mira) as { x: number; y: number };
    expect(c.x).toBeCloseTo(w / 2, 6);
    expect(c.y).toBeCloseTo(h / 2, 6);
    const aro: AroDestacado = { x: 0.06, z: -0.08, radio: 0.19, bajo: 0, alto: 0.03 };
    const b1 = cajaDeAro(aro, lugar, proyectorDe(cam, w, h, u, perfil)) as { w: number; h: number };
    const b2 = cajaDeAro(aro, lugar, proyectorDe({ ...cam, zoom: 3.2 }, w, h, u, perfil)) as { w: number; h: number };
    expect(b2.w / b1.w).toBeGreaterThan(1.8);
    expect(b2.w / b1.w).toBeLessThan(2.2);
  });

  it("el despeje va antes de dibujar: mide con la cámara de ahora, despeja esa caja, vuelve a medir con la corregida y para cuando ya cabe", () => {
    const pasos: string[] = [];
    const cam0 = { ...base, zoom: 2 };
    // Una caja que baja 40 px por cada píxel que la cámara mira más arriba; el despeje la quiere con su borde de arriba en 100.
    const medir = (c: typeof cam0) => {
      pasos.push(`medir ${c.y.toFixed(1)}`);
      return { x: 300, y: 60 + (h / 2 - c.y) * 0.9, w: 80, h: 50 };
    };
    const encajar = (caja: { y: number }) => {
      pasos.push(`encajar ${caja.y.toFixed(1)}`);
      if (caja.y >= 100 - 1e-6) return null;
      return { ...cam0, y: h / 2 - (100 - 60) / 0.8 };
    };
    const fin = encajarAntes(cam0, medir, encajar, (c) => c);
    expect(pasos[0]).toBe(`medir ${(h / 2).toFixed(1)}`);
    expect(pasos[1]).toBe("encajar 60.0");
    expect(pasos[2]).toBe(`medir ${(h / 2 - 50).toFixed(1)}`);
    expect(fin.y).toBeCloseTo(h / 2 - 50, 9);
    // Nunca más de tres vueltas, aunque el despeje no termine de cerrar.
    let n = 0;
    encajarAntes(cam0, () => ({ x: 0, y: 0, w: 1, h: 1 }), () => (n++, { ...cam0 }), (c) => c);
    expect(n).toBe(3);
    // Sin despeje pedido, la cámara queda como estaba y no se mide nada.
    const solo: string[] = [];
    expect(encajarAntes(cam0, () => (solo.push("x"), null), undefined, (c) => c)).toBe(cam0);
  });

  it("el cuadro 3D despeja antes de dibujar y dibuja con la cámara despejada, sin nombrar a quien gana", () => {
    const src = fuente("sapo-3d.ts");
    const cuadro = src.slice(src.indexOf("    frame(e) {"), src.indexOf("    pantallaDe(id) {"));
    expect(cuadro.indexOf("encajarAntes(")).toBeGreaterThan(0);
    expect(cuadro.indexOf("encajarAntes(")).toBeLessThan(cuadro.indexOf("motor.cuadro("));
    expect(cuadro).toMatch(/motor\.cuadro\(\{ \.\.\.e, cam \}/);
    expect(cuadro).toContain("e.puente.destacada =");
    for (const [desde, hasta] of [["export function aroDestacado", "export function cajaDeAro"], ["export function cajaDeAro", "export function proyectorDe"],
      ["export function proyectorDe", "export function encajarAntes"], ["export function encajarAntes", "/* ====="]] as const) {
      const i = src.indexOf(desde);
      expect(i, desde).toBeGreaterThan(0);
      expect(src.slice(i, src.indexOf(hasta, i + 1))).not.toMatch(/ganador|winner|slot/i);
    }
  });
});
/* ===================================================================== la cámara de los tiros y la de la moneda */

/** Las pantallas de ejemplo con su tamaño, para proyectar con una cámara de three.js de verdad. */
const PANTALLAS_WH = [
  { ...(PANTALLAS[0] as (typeof PANTALLAS)[number]), w: 1366, h: 768, mano: { x: HAND.x * 0.86, y: HAND.y * 0.82 } },
  { ...(PANTALLAS[1] as (typeof PANTALLAS)[number]), w: 390, h: 844, mano: { x: 0.9, y: 1.55 + 0.5 } },
];
const DEG = Math.PI / 180;
type Punto = { x: number; y: number; z: number };

/** Proyecta puntos del mundo 3D con la pose dada, en píxeles de la pantalla (z mayor que 1: detrás de la cámara). */
function proyectar(pose: Pose3D, w: number, h: number, pts: readonly (readonly [number, number, number])[]): { x: number; y: number; z: number }[] {
  const c = new PerspectiveCamera(36, w / h, 0.5, 4000);
  aplicarPose(c, pose, w / h);
  const v = new Vector3();
  return pts.map((p) => {
    v.set(p[0], p[1], p[2]).project(c);
    return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h, z: v.z };
  });
}
const adentro = (q: { x: number; y: number; z: number }, w: number, h: number, margen = 0): boolean =>
  q.z < 1 && q.x >= margen && q.x <= w - margen && q.y >= margen && q.y <= h - margen;

describe("la cámara de cada tiro: baja, gira hacia la mano y sigue a la argolla, y vuelve al golpe", () => {
  const golpe = (t: number, punto: Point = { x: 0.5, y: 0.5 }) => ({ t, punto, fuerza: 0.85 });

  it("quieta sin tiro en el aire; sube con el vuelo y baja en menos de 0,8 s después del golpe, sin saltos", () => {
    expect(cercaniaDelTiro([], [], 3).cerca).toBe(0);
    expect(cercaniaDelTiro([arg("mano")], [], 3).cerca).toBe(0);
    // En el vuelo sube desde 0 y nunca baja hasta caer.
    let antes = -1;
    for (let i = 0; i <= 40; i++) {
      const c = cercaniaDelTiro([arg("vuelo", { u: i / 40, suelo: { x: 1 - i / 40, y: 1 - i / 40 } })], [], 5).cerca;
      expect(c).toBeGreaterThanOrEqual(antes);
      expect(c).toBeLessThanOrEqual(1);
      antes = c;
    }
    expect(cercaniaDelTiro([arg("vuelo", { u: 0 })], [], 5).cerca).toBe(0);
    expect(antes).toBe(1);
    // Al golpe sigue igual (sin salto) y se aleja: a los 0,8 s ya está quieta, cuando el 2D suelta el golpe.
    const t0 = 5;
    expect(cercaniaDelTiro([arg("rueda", { edad: 0 })], [golpe(t0)], t0).cerca).toBeCloseTo(1, 6);
    let previo = 1;
    for (let k = 1; k <= 16; k++) {
      const t = t0 + k * 0.05;
      const c = cercaniaDelTiro([arg("rueda", { edad: t - t0 })], [golpe(t0)], t).cerca;
      expect(c).toBeLessThanOrEqual(previo + 1e-9);
      expect(previo - c).toBeLessThan(0.2);
      previo = c;
    }
    expect(previo).toBeCloseTo(0, 6);
    // El foco es la argolla en el aire, y al caer el lugar del golpe.
    expect(cercaniaDelTiro([arg("vuelo", { u: 0.5, suelo: { x: 0.4, y: -0.3 } })], [], 5).foco).toEqual({ x: 0.4, y: -0.3 });
    expect(cercaniaDelTiro([arg("rueda")], [golpe(5, { x: -0.7, y: 0.2 })], 5.1).foco).toEqual({ x: -0.7, y: 0.2 });
  });

  it("la boca de la rana: al tragar se aleja de a poco y la argolla escupida no la vuelve a acercar", () => {
    let previo = 1;
    for (const [estado, edad] of [["boca-entra", 0], ["boca-entra", 0.2], ["oculta", 0.35], ["boca-sale", 0.5], ["boca-sale", 0.9]] as const) {
      const c = cercaniaDelTiro([arg(estado, { edad, suelo: MOUTH })], [], 9).cerca;
      expect(c).toBeLessThanOrEqual(previo + 1e-9);
      previo = c;
    }
    expect(previo).toBeCloseTo(0, 6);
    // Sin golpe (la boca no deja astillas), la argolla que rueda después ya no mueve la cámara.
    expect(cercaniaDelTiro([arg("rueda", { edad: 0, suelo: { x: 0.6, y: 0.1 } })], [], 9.5).cerca).toBe(0);
  });

  it("la última argolla no usa esta cámara: tiene la suya", () => {
    expect(cercaniaDelTiro([arg("vuelo", { u: 0.5, ultima: true })], [], 5).cerca).toBe(0);
    expect(cercaniaDelTiro([arg("corona", { edad: 0.1, ultima: true })], [golpe(5)], 5.1).cerca).toBe(0);
  });

  it("el ángulo del tiro: más baja y del lado de la mano, sin marear y sin pasar el tope de acercamiento", () => {
    for (const pant of PANTALLAS_WH) {
      const base = perfilSapo(pant.mesa.tilt);
      const p0 = perfilDelTiro(base, 0, pant.mesa.tilt);
      expect(p0).toEqual(base);
      const p1 = perfilDelTiro(base, 1, pant.mesa.tilt);
      // Baja y gira hacia la mano (a la derecha de la pantalla): se ve el tiro desde quien tira.
      expect(p1.elevacion).toBeLessThan(base.elevacion - 6 * DEG);
      expect(p1.azimut).toBeGreaterThan(base.azimut + 4 * DEG);
      expect(Math.abs(p1.elevacion - base.elevacion)).toBeLessThan(14 * DEG);
      expect(Math.abs(p1.azimut - base.azimut)).toBeLessThan(15 * DEG);
      // La cuenta de la casa no cambia: los agujeros caen en el mismo lugar del 3D.
      expect(p1.zc).toBe(base.zc);
      expect(p1.acerca).toBe(base.acerca);
      const cam = { x: pant.w / 2, y: pant.h / 2, zoom: ZOOM_MAX, rot: 0, sacudonX: 0, sacudonY: 0 };
      const c1 = camaraDelTiro(cam, 1, { x: 0.8, y: -0.6 }, pant.mesa);
      const tira = pant.mesa.tilt > 0.8 ? SEGUIR.celular : SEGUIR.ancho;
      expect(c1.zoom).toBeCloseTo(ZOOM_MAX * (1 + tira.acerca), 9);
      expect(c1.zoom).toBeLessThan(1.25);
      // Va hacia la argolla, sin llegar: la mesa sigue siendo lo que se ve.
      const fx = pant.mesa.cx + 0.8 * pant.mesa.sc, fy = pant.mesa.cy - 0.6 * pant.mesa.sc * pant.mesa.tilt;
      expect(Math.abs(c1.x - fx)).toBeLessThan(Math.abs(cam.x - fx));
      expect(Math.abs(c1.y - fy)).toBeLessThan(Math.abs(cam.y - fy));
      expect(camaraDelTiro(cam, 0, { x: 0.8, y: -0.6 }, pant.mesa)).toEqual(cam);
      expect(camaraDelTiro(cam, 1, null, pant.mesa).x).toBe(cam.x);
    }
  });

  it("con la cámara del tiro todos los agujeros siguen en cuadro, en la pantalla ancha y en el celular", () => {
    const L = holeLayout(SAPO_MAX);
    for (const pant of PANTALLAS_WH) {
      const focos: Point[] = [pant.mano, MOUTH, ...L.holes];
      for (const cerca of [0, 0.5, 1]) {
        for (const foco of focos) {
          const perfil = perfilDelTiro(perfilSapo(pant.mesa.tilt, deltaCamara(10, 0, -1)), cerca, pant.mesa.tilt);
          const cam = camaraDelTiro(camaraDelSapo({ x: pant.w / 2, y: pant.h / 2, zoom: 1, rot: 0, sacudonX: 0, sacudonY: 0 }, pant.w, pant.h), cerca, foco, pant.mesa);
          const mapa = crearMapa(perfil, pant.u);
          const { px, pz, K, Kz } = lugarDelMundo(mapa, pant.mesa);
          const pose = poseCamara(cam, pant.h, pant.u, perfil);
          const pts = L.holes.flatMap((h) => [-1, 1].flatMap((sx) => [[px + K * (h.x + sx * L.holeR), 0, pz + Kz * h.y], [px + K * h.x, 0, pz + Kz * (h.y + sx * L.holeR)]] as const));
          for (const q of proyectar(pose, pant.w, pant.h, pts)) expect(adentro(q, pant.w, pant.h), `${pant.nombre} cerca ${cerca} foco ${foco.x},${foco.y}: ${q.x},${q.y}`).toBe(true);
        }
      }
    }
  });

  it("depende solo de las argollas, los golpes y el reloj: no recibe quién gana", () => {
    const src = fuente("sapo-3d.ts");
    for (const [desde, hasta] of [["export function cercaniaDelTiro", "export function camaraDelTiro"], ["export function camaraDelTiro", "export function perfilDelTiro"]] as const) {
      const firma = src.slice(src.indexOf(desde), src.indexOf(hasta));
      expect(firma.length).toBeGreaterThan(40);
      expect(firma).not.toMatch(/ganador|winner|slot/i);
    }
  });
});

describe("la última argolla: la cámara mira al sapo del medio y va de frente a la coronada recién cuando cayó", () => {
  it("la toma de cada argolla es la del plan: la del último tiro (el acierto del último ganador) es la suya", () => {
    for (const personas of [5, 18, 30]) {
      for (const semilla of [1, 2, 3, 4, 5, 6]) {
        const ganadores = [semilla % personas, (semilla + 2) % personas].slice(0, semilla % 2 ? 1 : 2);
        const { throws, linea, plan, last } = planSapo(personas, ganadores, semilla);
        // El 2D le pasa `ultima: o.final` (sapo.ts, argollas3): el 3D elige la toma con eso.
        throws.forEach((_, i) => {
          const final = (linea.tiros[i] as { final: boolean }).final;
          expect(tomaDeArgolla(arg("vuelo", { ultima: final }))).toBe(i === throws.length - 1 ? "ultima" : "seguir");
        });
        expect(throws[throws.length - 1]?.kind).toBe("hit");
        expect(throws[throws.length - 1]?.targetSlot).toBe(plan.winnerSlots[last]);
      }
    }
    // La mano todavía no es la toma: el 2D la manda sin `ultima`.
    expect(tomaDeArgolla(arg("mano"))).toBe("seguir");
  });

  it("se arrima con la suelta, sin saltos, y no va de frente a nadie hasta que la argolla cayó", () => {
    expect(pesoDeLaUltima([])).toEqual({ cerca: 0, frente: 0, agujero: -1 });
    expect(pesoDeLaUltima([arg("vuelo", { u: 0.5 })])).toEqual({ cerca: 0, frente: 0, agujero: -1 });
    let antes = 0;
    for (let i = 0; i <= 100; i++) {
      const m = pesoDeLaUltima([arg("vuelo", { u: i / 100, ultima: true })]);
      expect(m.frente).toBe(0);
      expect(m.agujero).toBe(-1);
      expect(m.cerca).toBeGreaterThanOrEqual(antes - 1e-9);
      expect(m.cerca - antes).toBeLessThan(0.12);
      antes = m.cerca;
    }
    // También callada en la boca del sapo.
    expect(pesoDeLaUltima([arg("oculta", { u: 0.5, ultima: true })]).frente).toBe(0);
    let frente = 0;
    for (let edad = 0; edad <= 1; edad += 0.02) {
      const m = pesoDeLaUltima([arg("corona", { edad, ultima: true, agujero: 4 })]);
      expect(m.cerca).toBe(1);
      expect(m.frente).toBeGreaterThanOrEqual(frente - 1e-9);
      expect(m.frente - frente).toBeLessThan(0.09);
      frente = m.frente;
      expect(m.agujero).toBe(4);
    }
    expect(frente).toBe(1);
  });

  it("mientras la argolla anda por el aire la cámara es la misma vaya a quien vaya: no recibe dónde está", () => {
    const con = (suelo: Point) => pesoDeLaUltima([arg("vuelo", { u: 0.7, ultima: true, suelo })]);
    const L = holeLayout(SAPO_MAX);
    for (const h of L.holes) expect(con(h)).toEqual(con(MOUTH));
    const cam = { x: 683, y: 384, zoom: 1.05, rot: 0, sacudonX: 0, sacudonY: 0 };
    expect(camaraDeLaUltima(cam, 0)).toEqual(cam);
    expect(camaraDeLaUltima(cam, 1)).toEqual({ ...cam, zoom: 1.05 * 1.12 });
    const src = fuente("sapo-3d.ts");
    const firma = src.slice(src.indexOf("export function pesoDeLaUltima"), src.indexOf("export function poseCoronada"));
    expect(firma).not.toMatch(/ganador|winner|slot|suelo/i);
    // Y el director del 2D tampoco la sigue.
    const dos = fuente("../pixi/sapo.ts"), rama = dos.slice(dos.indexOf("} else if (cur.final) {"), dos.indexOf("// El agujero de cerca"));
    expect(rama).not.toMatch(/tok\./);
  });

  it("con esa cámara se ven las doce, enteras y en puntas de pie, y la argolla en todo su camino", () => {
    const L = holeLayout(SAPO_MAX);
    for (const pant of PANTALLAS_WH) {
      const parado = pant.h > pant.w, tam = tamDeRanita(parado), alto = alturaDeCabeza(L.holeR, parado);
      const perfil = conCielo(perfilDeLaUltima(perfilSapo(pant.mesa.tilt, deltaCamara(20, 0.5, -1)), 1), pant.mesa.tilt, 1);
      const cam = camaraDeLaUltima({ x: pant.w / 2, y: pant.h / 2, zoom: 1, rot: 0, sacudonX: 0, sacudonY: 0 }, 1);
      const { px, pz, K, Kz } = lugarDelMundo(crearMapa(perfil, pant.u), pant.mesa), pose = poseCamara(cam, pant.h, pant.u, perfil);
      const pts = L.holes.flatMap((h) => ([[-1, 0], [1, 0], [0, alto]] as const).map(([dx, y]) => [px + K * (h.x + dx * L.holeR * tam), K * y, pz + Kz * h.y] as const));
      for (const q of proyectar(pose, pant.w, pant.h, pts)) expect(adentro(q, pant.w, pant.h), `${pant.nombre}: ${q.x},${q.y}`).toBe(true);
      for (let semilla = 1; semilla <= 24; semilla++) {
        const { camino } = planSapo(12, [semilla % 12], semilla);
        for (let i = 12; i <= 100; i++) {
          const p = enElCamino(camino ?? [], pant.mano, L, alto, i / 100);
          // La tapada la tira al cielo: sale del cuadro por arriba, y vuelve.
          if (p.alto > 1.2) continue;
          const [q] = proyectar(pose, pant.w, pant.h, [[px + K * p.x, K * p.alto, pz + Kz * p.y]]);
          expect(adentro(q as { x: number; y: number; z: number }, pant.w, pant.h), `${pant.nombre} semilla ${semilla} u ${i / 100}: ${q?.x},${q?.y}`).toBe(true);
        }
      }
    }
  });

  it("de frente a la coronada: se la ve entera en la mitad de abajo, grande, y el sapo del medio nunca queda adelante", () => {
    for (const n of [2, 5, 12]) {
      const L = holeLayout(n);
      for (const pant of PANTALLAS_WH) {
        const parado = pant.h > pant.w, tam = tamDeRanita(parado), lugar = lugarDelMundo(crearMapa(perfilSapo(pant.mesa.tilt), pant.u), pant.mesa), hondo = lugar.Kz / lugar.K;
        for (const h of L.holes) for (const golpe of [-1, 0, 0.5]) {
          const pose = poseCoronada(h, L.holeR, tam, lugar, pant.w / pant.h, golpe), R = L.holeR * tam;
          const en = (y: number, dx = 0) => [lugar.px + lugar.K * (h.x + dx), lugar.K * y, lugar.pz + lugar.Kz * h.y] as const;
          const [pie, corona, izq, der] = proyectar(pose, pant.w, pant.h, [en(0), en(2.6 * R), en(R, -1.1 * R), en(R, 1.1 * R)]) as [Punto, Punto, Punto, Punto];
          for (const q of [pie, corona, izq, der]) expect(adentro(q, pant.w, pant.h, 8), `${pant.nombre} n${n} ${h.x},${h.y}: ${q.x},${q.y}`).toBe(true);
          expect(corona.y).toBeGreaterThan(pant.h * 0.36);
          expect(Math.abs(der.x - izq.x)).toBeGreaterThan(Math.min(pant.w, pant.h) * 0.085);
          // De la cámara a su cara, la línea pasa por arriba o por el costado del sapo.
          const [cx, cy, cz] = [(pose.pos[0] - lugar.px) / lugar.K, pose.pos[1] / lugar.K, (pose.pos[2] - lugar.pz) / lugar.K], hz = h.y * hondo, cara = 0.8 * R;
          for (let f = 0; f <= 1; f += 0.01) {
            const x = h.x + (cx - h.x) * f, y = cara + (cy - cara) * f, z = hz + (cz - hz) * f;
            expect(y > 1.42 * FR || Math.hypot(x / 0.4, z / 0.32) > 1, `${pant.nombre} n${n} ${h.x},${h.y} a ${f}`).toBe(true);
          }
        }
      }
    }
  });

  it("mezclar es continuo: con peso 0 es la del director, con 1 la de la coronada", () => {
    const a: Pose3D = { pos: [0, 10, 20], mira: [0, 0, 0], fov: 0.5, giro: 0.1 };
    const b: Pose3D = { pos: [4, 2, 6], mira: [2, 0, -3], fov: 0.7, giro: 0 };
    expect(mezclarPose(a, b, 0)).toEqual(a);
    expect(mezclarPose(a, b, 1)).toEqual(b);
    const m = mezclarPose(a, b, 0.5);
    expect(m.pos).toEqual([2, 6, 13]);
    expect(m.fov).toBeCloseTo(0.6, 9);
  });
});

/* ===================================================================== la mano articulada y el suspenso del borde */

describe("la mano articulada: los dedos y la muñeca siguen la señal del 2D", () => {
  it("sin señal, el agarre se reconstruye del impulso: recogiendo cierra, en el látigo abre, y descansa a medio encoger (0,4)", () => {
    expect(agarraDe(undefined, undefined, 0)).toBeCloseTo(0.6, 9); // reposo: la flexión 0,4 del puente
    expect(agarraDe(undefined, undefined, 1)).toBeCloseTo(1, 9); // al final del impulso agarra la moneda
    expect(agarraDe(undefined, undefined, -0.8)).toBeCloseTo(0, 6); // en el látigo abre de golpe
    let antes = 0.6;
    for (let i = 0; i <= 20; i++) {
      const s = agarraDe(undefined, undefined, i / 20);
      expect(s).toBeGreaterThanOrEqual(antes - 1e-9);
      expect(s).toBeLessThanOrEqual(1);
      antes = s;
    }
  });

  it("con `flex`, el 2D manda: 0 agarra la moneda, 1 abre de golpe, 0,4 es el reposo, y fuera de rango se amarra", () => {
    for (const [fase, swing] of [[undefined, 0], [1, 0], [-1, 0], [-0.5, 0.4]] as const) {
      expect(agarraDe(1, fase, swing)).toBe(0);
      expect(agarraDe(0, fase, swing)).toBe(1);
      expect(agarraDe(0.4, fase, swing)).toBeCloseTo(0.6, 9);
      expect(agarraDe(0.5, fase, swing)).toBeCloseTo(0.5, 9);
      expect(agarraDe(2, fase, swing)).toBe(0);
      expect(agarraDe(-1, fase, swing)).toBe(1);
    }
    // Una flexión rota se cae a la fase: con ella se reconstruye la misma curva del 2D.
    expect(agarraDe(Number.NaN, 1, 0)).toBe(1);
    expect(agarraDe(Number.NaN, 0.5, 0)).toBeCloseTo(0.8, 9);
    expect(agarraDe(Number.NaN, -0.1, 0)).toBeCloseTo(1 - 0.1 / 0.35, 9);
    expect(agarraDe(Number.NaN, -0.5, 0)).toBeCloseTo(0.6 * (0.15 / 0.65), 9);
    expect(agarraDe(Number.NaN, -1, 0)).toBeCloseTo(0.6, 9);
    expect(agarraDe(Number.NaN, 0, 0)).toBeCloseTo(0.6, 9);
  });

  it("la muñeca sigue la fase: recogiendo se echa atrás y látiga adelante, y vuelve quieta al acabar el latigazo", () => {
    expect(munecaDe(0, 0)).toBe(0);
    expect(munecaDe(1, 0)).toBeCloseTo(0.38, 9);
    expect(munecaDe(0.5, 0)).toBeCloseTo(0.19, 9);
    // El látigo: pega hacia adelante a mitad del latigazo y vuelve a 0 al terminar, sin quedar torcida.
    const latigos: number[] = [];
    for (let w = 0; w <= 1.0001; w += 0.05) latigos.push(munecaDe(-w, 1));
    expect(latigos[0]).toBe(0);
    expect(Math.min(...latigos)).toBeLessThan(-0.6);
    expect(latigos[latigos.length - 1]).toBeCloseTo(0, 9);
    // Sin saltos cuando la señal avanza a paso de cuadro.
    let mayor = 0;
    for (let i = 1; i < latigos.length; i++) mayor = Math.max(mayor, Math.abs((latigos[i] as number) - (latigos[i - 1] as number)));
    expect(mayor).toBeLessThan(0.12);
    // La fase se amarra, y una fase rota se cae al impulso.
    expect(munecaDe(2, 0)).toBe(munecaDe(1, 0));
    expect(munecaDe(-2, 0)).toBe(munecaDe(-1, 0));
    expect(munecaDe(Number.NaN, 1)).toBe(munecaDe(undefined, 1));
    expect(munecaDe(Number.POSITIVE_INFINITY, -0.5)).toBe(munecaDe(undefined, -0.5));
  });

  it("sin señal de fase, el impulso basta: recogiendo atrás, látigo adelante, y nunca más de 60 grados", () => {
    expect(munecaDe(undefined, 0)).toBe(0);
    expect(munecaDe(undefined, 1)).toBeGreaterThan(0.2);
    let minimo = 0;
    for (let w = 0; w <= 1.0001; w += 0.05) minimo = Math.min(minimo, munecaDe(undefined, -0.8 * w));
    expect(minimo).toBeLessThan(-0.3);
    // Nunca mareante: menos de 60 grados, para cualquier señal.
    for (const f of [undefined, 0, 0.5, 1, -0.5, -1] as const) for (const s of [-5, -1, -0.8, 0, 0.5, 1, 9]) expect(Math.abs(munecaDe(f, s)), `fase ${f} swing ${s}`).toBeLessThan(Math.PI / 3);
  });

  it("el cuadro consume la señal y la poses no cambian: los dedos giran desde grupos en el nudillo y la muñeca lleva al antebrazo", () => {
    const src = fuente("sapo-3d.ts");
    // La señal vive en el puente compartido (`SenalMano`, tipos.ts) y el 3D se la apuesta a su mano.
    expect(fuente("tipos.ts")).toMatch(/flex\?: number/);
    expect(fuente("tipos.ts")).toMatch(/fase\?: number/);
    expect(src).toContain("& SenalMano");
    expect(src).toContain("mn.flex");
    expect(src).toContain("mn.fase");
    expect(src).toContain("const dedoG = new Group()");
    expect(src).toContain("const pulgarG = new Group()");
    const iMuneca = src.indexOf("const munecaG = new Group()");
    expect(iMuneca).toBeGreaterThan(src.indexOf("const pulgarG = new Group()"));
    expect(iMuneca).toBeLessThan(src.indexOf("const antebrazo = new Group()"));
  });
});

describe("el suspenso del borde: teeter en el aro y caer donde el plan puso", () => {
  const borde = { x: 0.5, y: -0.2 };
  const enBaile = (resto: Partial<ArgollaSapo> = {}): ArgollaSapo => arg("baile", { borde, ...resto });
  const enVueloDelBaile = { suelo: { x: 0.62, y: -0.2 }, edad: 0.4, u: 0.5 };

  it("sin la marca de la 2D el 3D no inventa nada: la pose es la del plan tal cual", () => {
    const p = poseArgolla(enBaile(enVueloDelBaile), BR, FR, MANO, BOCA);
    expect(teeterSapo(p, enBaile(enVueloDelBaile), BR)).toEqual(p); // sin la marca
    expect(teeterSapo(p, enBaile({ ...enVueloDelBaile, suspenso: false }), BR)).toEqual(p);
    expect(teeterSapo(p, enBaile({ ...enVueloDelBaile, suspenso: true, borde: null }), BR)).toEqual(p);
    // La ganadora jamás la lleva, aunque alguien la marcara por error; y fuera del baile tampoco.
    expect(teeterSapo(p, enBaile({ ...enVueloDelBaile, suspenso: true, ultima: true }), BR)).toEqual(p);
    expect(teeterSapo(p, arg("rueda", { suspenso: true }), BR)).toEqual(p);
  });

  it("con la marca: da vueltas alrededor del borde, se ladea más y no se mete en la tapa", () => {
    const a = enBaile({ ...enVueloDelBaile, suspenso: true });
    const p = poseArgolla(a, BR, FR, MANO, BOCA);
    const t = teeterSapo(p, a, BR);
    // Gira alrededor del borde: no se corre de su radio ni del plan.
    expect(Math.hypot(t.x - borde.x, t.z - borde.y)).toBeCloseTo(Math.hypot(p.x - borde.x, p.z - borde.y), 6);
    expect(t.x === p.x && t.z === p.z).toBe(false);
    expect(t.inclina).toBeGreaterThan(p.inclina);
    expect(t.bajo).toBeGreaterThanOrEqual(TAPA_Y - 1e-9);
    expect(t.visible).toBe(true);
    expect(t.esc).toBe(p.esc);
  });

  it("al llegar (u 0) y al terminar (u 1) queda exactamente donde el plan la puso", () => {
    for (const u of [0, 1]) {
      const a = enBaile({ suspenso: true, suelo: { x: 0.62, y: -0.2 }, edad: u * WOBBLE, u });
      const p = poseArgolla(a, BR, FR, MANO, BOCA);
      expect(teeterSapo(p, a, BR)).toEqual(p);
    }
  });

  it("el suspenso es continuo cuadro a cuadro (sin saltos) y se apaga solo al final", () => {
    let previa = poseArgolla(enBaile({ suspenso: true, suelo: { x: 0.62, y: -0.2 } }), BR, FR, MANO, BOCA);
    for (let i = 1; i <= 24; i++) {
      const u = i / 24, edad = u * WOBBLE;
      const a = enBaile({ suspenso: true, suelo: { x: 0.62, y: -0.2 }, edad, u });
      const t = teeterSapo(poseArgolla(a, BR, FR, MANO, BOCA), a, BR);
      expect(Math.hypot(t.x - previa.x, t.z - previa.z)).toBeLessThan(0.02);
      expect(Math.abs(t.inclina - previa.inclina)).toBeLessThan(0.09);
      previa = t;
    }
  });

  it("el 3D no duplica la elección del suspenso que ya hace el recorrido 2D", () => {
    const src = fuente("sapo-3d.ts");
    expect(src).not.toMatch(/\b(?:suspensoDe|SAL_SUSPENSO)\b/);
    expect(src).not.toMatch(/Math\.random/);
  });

  it("el cuadro viste la marca: envuelve la pose del plan con `teeterSapo`, y la ganadora queda protegida en la función", () => {
    const src = fuente("sapo-3d.ts");
    const cuadro = src.slice(src.indexOf("ellas.forEach"), src.indexOf("// Las astillas"));
    expect(cuadro).toMatch(/teeterSapo\(poseArgolla\(/);
    // La guarda de la ganadora (y de la marca) vive dentro de `teeterSapo`, probada arriba.
    expect(src).toContain('a.ultima || a.estado !== "baile"');
  });
});

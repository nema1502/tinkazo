import { readFileSync } from "node:fs";
import { Group, PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { aplicarPose } from "./camara";
import { COMPLETO, TIEMPOS_LUGAR, T_BRAKE, T_CREEP, T_CROWN, T_HOLD, T_LOCK, T_SETTLE, T_SPIN, T_WIND } from "../pixi/wheel-beats";
import { planWheelMotion } from "../pixi/wheel-motion";
import { letraMinima } from "../pixi/letra";
import type { EntradaBase } from "./tipos";
import { escala3D } from "./camara";
import {
  AUMENTO_LETRA, Z_MEDALLA, Z_MEDALLA_ENCIMA, anguloCamara, aMundoRueda, brilloDeGajo, corona, dibujoDeMarcas, gajoBajoLaFlecha3D, luzDelMundo,
  medirNombres, poseRueda, rotacionDisco, type NombreParaMedir,
} from "./wheel-3d";

/**
 * La ruleta en 3D no decide nada: dibuja lo que `pixi/wheel.ts` ya decidió. Estas pruebas cuidan que la cuenta que lleva
 * la rueda del 2D al 3D conserve donde está cada cosa, que el gajo bajo la flecha sea el mismo, que la cámara no sepa
 * quién gana, y que el archivo del juego en 2D no traiga three.js.
 */

const dosD = readFileSync(new URL("../pixi/wheel.ts", import.meta.url), "utf8");
const tresD = readFileSync(new URL("./wheel-3d.ts", import.meta.url), "utf8");

/** Un rng sembrado y simple (mulberry32), como el de wheel-motion.test.ts. */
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

/** El gajo bajo la flecha como lo cuenta `segUnder` de pixi/wheel.ts. */
const segUnder2D = (rot: number, segs: number): number => {
  const A = (Math.PI * 2) / segs;
  return Math.floor((((-rot / A) % segs) + segs) % segs) % segs;
};

const entrada = (w: number, h: number, cam: Partial<EntradaBase["cam"]> = {}): EntradaBase => ({
  t: 8, w, h, u: h / 720, cam: { x: 0, y: 0, zoom: 1, rot: 0, sacudonX: 0, sacudonY: 0, ...cam },
});

describe("la ruleta en 3D usa las cuentas del 2D", () => {
  it("el 2D gira la rueda con `wheel.rotation = rot` y el 3D la gira al revés (la pantalla baja, el 3D sube)", () => {
    expect(dosD).toContain("wheel.rotation = rot;");
    expect(rotacionDisco(0.7)).toBeCloseTo(-0.7, 12);
    expect(tresD).toContain("rueda.rotation.z = rotacionDisco(e.angulo);");
  });

  it("el archivo del juego en 2D solo importa tipos del 3D (no trae three.js ni el motor)", () => {
    const lineas = dosD.split(/\r?\n/).filter((l) => /^\s*import\s/.test(l) && /tres\//.test(l));
    expect(lineas.length).toBeGreaterThan(0);
    for (const l of lineas) {
      if (/tres\/(wheel-3d|tipos)/.test(l)) expect(l).toMatch(/^\s*import\s+type\b/);
      else expect(l).toContain("tres/enchufe");
    }
  });

  it("la vista 3D no usa Math.random ni recibe a quien gana antes del golpe", () => {
    const sinComentarios = tresD.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    expect(sinComentarios).not.toContain("Math.random");
    // El 2D solo pasa los gajos que ganan desde la coronación.
    expect(dosD).toContain("ganan: tAll >= T_CROWN ? gananJ : null");
  });
});

describe("el gajo bajo la flecha es el mismo en el 2D y en el 3D", () => {
  // Las cuatro horas que importan, en 16 semillas y con distinta cantidad de personas (y de gajos).
  const horas = [T_CREEP, T_HOLD, T_LOCK, T_CROWN];
  for (const n of [2, 5, 18, 40]) {
    it(`con ${n} personas, en T_CREEP, T_HOLD, T_LOCK y T_CROWN, 16 semillas`, () => {
      const rep = n <= 12 ? Math.max(1, Math.round(24 / n)) : 1;
      const segs = n > 24 ? 24 : n * rep;
      const ciclo = n > 24 ? 24 : n;
      const A = (Math.PI * 2) / segs;
      for (let seed = 1; seed <= 16; seed++) {
        const rng = rngOf(seed * 977);
        const startSeg = rng() * segs;
        const landing = (seed % ciclo) + ciclo * Math.floor(rng() * (segs / ciclo)) + 0.5;
        const falsa = seed % 3 === 0;
        const m = planWheelMotion({ segs, ciclo, startSeg, landing, falsa, rng });
        for (const t of horas) {
          const rot = -(startSeg + m.pos(t)) * A;
          expect(gajoBajoLaFlecha3D(rotacionDisco(rot), segs), `n=${n} semilla=${seed} t=${t}`).toBe(segUnder2D(rot, segs));
        }
      }
    });
  }

  it("el gajo ganador queda bajo la flecha también en el 3D al final", () => {
    for (const n of [2, 7, 18, 24]) {
      const rep = n <= 12 ? Math.max(1, Math.round(24 / n)) : 1;
      const segs = n * rep;
      const A = (Math.PI * 2) / segs;
      for (let seed = 1; seed <= 16; seed++) {
        const rng = rngOf(seed * 31 + n);
        const startSeg = rng() * segs;
        const ganador = seed % n;
        const winSeg = ganador + n * Math.floor(rng() * rep);
        const landing = winSeg + 0.5 + (rng() - 0.5) * 0.6;
        const m = planWheelMotion({ segs, ciclo: n, startSeg, landing, falsa: false, rng });
        const rot = -(startSeg + m.total) * A;
        const j = gajoBajoLaFlecha3D(rotacionDisco(rot), segs);
        expect(j % n).toBe(ganador);
      }
    }
  });
});

describe("la cámara 3D", () => {
  const proyectar = (e: EntradaBase, az: number, el: number, x: number, y: number): { x: number; y: number } => {
    const s = escala3D(e.u);
    const cam = new PerspectiveCamera();
    aplicarPose(cam, poseRueda(e, s, az, el), e.w / e.h);
    const [px, py, pz] = aMundoRueda(x, y, s);
    const v = new Vector3(px, py, pz).project(cam);
    return { x: ((v.x + 1) / 2) * e.w, y: ((1 - v.y) / 2) * e.h };
  };

  for (const [w, h] of [[1366, 768], [390, 844], [1920, 1080]] as const) {
    it(`a ${w} por ${h}, mirando de frente, un punto de la rueda cae en el píxel donde lo pone el 2D`, () => {
      for (const cam of [{ x: 0, y: 0, zoom: 1 }, { x: 120, y: -90, zoom: 2.3 }, { x: -200, y: 40, zoom: 0.84 }, { x: 30, y: -250, zoom: 1.9, sacudonX: 6, sacudonY: -4 }]) {
        const e = entrada(w, h, cam);
        for (const [x, y] of [[0, 0], [100, -150], [-80, 60], [0, -250]] as const) {
          const p = proyectar(e, 0, 0, x, y);
          // Cómo lo pone el 2D: el centro de la pantalla es (cam.x, cam.y) corrido el sacudón, y todo se agranda `zoom` veces.
          const z = cam.zoom, sx = (cam as { sacudonX?: number }).sacudonX ?? 0, sy = (cam as { sacudonY?: number }).sacudonY ?? 0;
          expect(p.x).toBeCloseTo(w / 2 + (x - (cam.x - sx / z)) * z, 5);
          expect(p.y).toBeCloseTo(h / 2 + (y - (cam.y - sy / z)) * z, 5);
        }
      }
    });
  }

  it("con la cámara alzada y girada el centro de la pantalla sigue siendo el punto que mira el director", () => {
    const e = entrada(1366, 768, { x: 50, y: -100, zoom: 1.6 });
    for (const t of [0, 0.6, T_WIND, 6, T_BRAKE, T_HOLD, T_CROWN, T_CROWN + 1]) {
      const { az, el } = anguloCamara(t);
      const p = proyectar(e, az, el, 50, -100);
      expect(p.x).toBeCloseTo(683, 4);
      expect(p.y).toBeCloseTo(384, 4);
    }
  });

  it("el giro y la altura son solo de la hora, con topes: 10 grados de giro, 12 de altura y menos de 20 grados por segundo", () => {
    let maxAz = 0, maxEl = 0, maxVel = 0, prev = anguloCamara(0);
    for (let t = 0.01; t <= T_CROWN + 4; t += 0.01) {
      const a = anguloCamara(t);
      maxAz = Math.max(maxAz, Math.abs(a.az));
      maxEl = Math.max(maxEl, a.el);
      maxVel = Math.max(maxVel, Math.abs(a.az - prev.az) / 0.01, Math.abs(a.el - prev.el) / 0.01);
      prev = a;
    }
    expect(maxAz).toBeLessThanOrEqual((10 * Math.PI) / 180 + 1e-9);
    expect(maxEl).toBeLessThanOrEqual((12 * Math.PI) / 180 + 1e-9);
    expect(maxVel).toBeLessThan((20 * Math.PI) / 180);
    // Y el arranque de la rueda llega de frente: pasado T_WIND ya no hay giro.
    expect(anguloCamara(T_WIND).az).toBeCloseTo(0, 12);
    expect(anguloCamara(T_SPIN).az).toBeCloseTo(0, 12);
  });

  it("la cámara no sabe quién gana: la pose sale solo de la hora y de la cámara del director", () => {
    expect(poseRueda.length).toBe(4);
    expect(anguloCamara.length).toBe(1);
    const base = entrada(1366, 768, { x: 10, y: -60, zoom: 2 });
    const a = poseRueda({ ...base, t: T_CROWN - 0.01 }, 0.1, ...Object.values(anguloCamara(T_CROWN - 0.01)) as [number, number]);
    const b = poseRueda({ ...(base as EntradaBase & { ganan: number[] | null }), t: T_CROWN - 0.01, ganan: [3] } as EntradaBase, 0.1, ...Object.values(anguloCamara(T_CROWN - 0.01)) as [number, number]);
    expect(b).toEqual(a);
  });
});

describe("la luz y la corona", () => {
  it("la luz baja al 35 % en 0,25 s del golpe y vuelve al 60 %; antes del golpe no se mueve", () => {
    expect(luzDelMundo(0)).toBe(1);
    expect(luzDelMundo(T_CROWN - 0.001)).toBe(1);
    expect(luzDelMundo(T_CROWN + 0.25)).toBeCloseTo(0.35, 12);
    expect(luzDelMundo(T_CROWN + 3)).toBeCloseTo(0.6, 12);
    expect(corona(T_SETTLE)).toBe(0);
    expect(corona(T_CROWN + 0.5)).toBe(1);
  });

  it("con la cadena, la luz baja recién con el cartel de todos, no en la marca del primer premio", () => {
    const tc = 40;
    expect(luzDelMundo(T_CROWN + 1, tc)).toBe(1);
    expect(corona(T_CROWN + 1, tc)).toBe(0);
    expect(luzDelMundo(tc + 0.25, tc)).toBeCloseTo(0.35, 12);
    expect(corona(tc + 0.5, tc)).toBe(1);
    // Antes de saber cuándo sale el cartel (el primer cuadro de la cadena), nada se apaga.
    expect(luzDelMundo(T_CROWN + 1, Infinity)).toBe(1);
    expect(corona(T_CROWN + 1, Infinity)).toBe(0);
  });
});

describe("con la cadena, la cámara sigue el reloj de cada giro", () => {
  const GRADO = Math.PI / 180;
  it("el giro que sigue arranca de frente, como quedó el anterior en su marca, y sube mientras carga", () => {
    const finDelPrimero = anguloCamara(30, { hora: T_CROWN + 3, tramos: COMPLETO, sigue: false }).el;
    const arranque = anguloCamara(30, { hora: 0, tramos: TIEMPOS_LUGAR, sigue: true }).el;
    expect(finDelPrimero).toBeCloseTo(4 * GRADO, 9);
    expect(arranque).toBeCloseTo(finDelPrimero, 9);
    expect(anguloCamara(30, { hora: TIEMPOS_LUGAR.wind, tramos: TIEMPOS_LUGAR, sigue: true }).el).toBeCloseTo(6 * GRADO, 9);
    expect(anguloCamara(30, { hora: TIEMPOS_LUGAR.hold, tramos: TIEMPOS_LUGAR, sigue: true }).el).toBeCloseTo(12 * GRADO, 9);
    expect(anguloCamara(30, { hora: TIEMPOS_LUGAR.marca + 1, tramos: TIEMPOS_LUGAR, sigue: true }).el).toBeCloseTo(4 * GRADO, 9);
  });

  it("sin giro es el primero en la hora del show, como siempre", () => {
    for (const t of [0, 0.6, T_WIND, 6, T_BRAKE, T_HOLD, T_CROWN, T_CROWN + 1]) {
      expect(anguloCamara(t)).toEqual(anguloCamara(t, { hora: t, tramos: COMPLETO, sigue: false }));
    }
  });
});

/**
 * Un proyector como el de la vista: el mundo agrandado a la escala de la pantalla, la rueda inclinada la mitad de lo que
 * sube la cámara y girada, y la cámara de `poseRueda`. Lleva un punto del disco (radios, sin girar) a la pantalla.
 */
function proyector(e: EntradaBase, R: number, az: number, el: number, rotZ = 0, deEspaldas = false): (x: number, y: number, z: number) => { x: number; y: number } | null {
  const s = escala3D(e.u);
  const cam = new PerspectiveCamera();
  aplicarPose(cam, poseRueda(e, s, az, el), e.w / e.h);
  cam.updateMatrixWorld();
  const mundo = new Group(), inclina = new Group(), rueda = new Group();
  mundo.add(inclina);
  inclina.add(rueda);
  mundo.scale.setScalar(s * R);
  inclina.rotation.x = -0.5 * el;
  rueda.rotation.z = rotZ;
  if (deEspaldas) rueda.rotation.y = Math.PI;
  mundo.updateMatrixWorld(true);
  const v = new Vector3();
  return (x, y, z) => {
    v.set(x, y, z).applyMatrix4(rueda.matrixWorld).project(cam);
    if (!(v.z >= -1 && v.z <= 1)) return null;
    return { x: ((v.x + 1) / 2) * e.w, y: ((1 - v.y) / 2) * e.h };
  };
}

describe("los nombres del disco que se leen salen de la proyección de cada gajo", () => {
  const w = 1280, h = 720, u = 1, R = 260;
  const letra = letraMinima(u) * AUMENTO_LETRA;
  const nombres = (n: number, extra: (j: number) => Partial<NombreParaMedir> = () => ({})): NombreParaMedir[] =>
    Array.from({ length: n }, (_, j) => ({ texto: `Persona ${j}`, ancho: 90, alfa: 1, dx: 0, dy: 0, dz: 0, ...extra(j) }));
  const medir = (cam: Partial<EntradaBase["cam"]>, az: number, el: number, lista: NombreParaMedir[], extra: { rotZ?: number; deEspaldas?: boolean; tapas?: { x: number; y: number; w: number; h: number }[] } = {}) =>
    medirNombres({ nombres: lista, R, letra, aPantalla: proyector(entrada(w, h, cam), R, az, el, extra.rotZ ?? 0, extra.deEspaldas ?? false), w, h, ...(extra.tapas ? { tapas: extra.tapas } : {}) });

  it("de frente y con la cámara de reposo, los dieciocho se leen, enteros y con la letra que se pintó", () => {
    const leidos = medir({ x: 0, y: 0, zoom: 1 }, 0, 0, nombres(18));
    expect(leidos.map((d) => d.texto)).toEqual(nombres(18).map((n) => n.texto));
    for (const d of leidos) {
      expect(d.letraPx).toBeGreaterThan(letra * 0.99);
      expect(d.letraPx).toBeLessThan(letra * 1.01);
      expect(d.x).toBeGreaterThanOrEqual(0);
      expect(d.x + d.w).toBeLessThanOrEqual(w);
    }
  });

  it("con la rueda alzada mientras frena y girando, los dieciocho siguen llegando a la regla de la letra", () => {
    for (const t of [6, T_BRAKE + 2, T_HOLD, T_LOCK]) {
      const { az, el } = anguloCamara(t);
      for (const rotZ of [0, 0.4, 2.1]) {
        const leidos = medir({ x: 0, y: 0, zoom: 1 }, az, el, nombres(18), { rotZ });
        expect(leidos.length, `t=${t} giro=${rotZ}`).toBe(18);
        for (const d of leidos) expect(d.letraPx).toBeGreaterThanOrEqual(letraMinima(u) - 0.5);
      }
    }
  });

  it("un gajo chico no cuenta: con la cámara lejos la letra no llega a la regla", () => {
    expect(medir({ x: 0, y: 0, zoom: 0.5 }, 0, 0, nombres(18))).toEqual([]);
  });

  it("un gajo tapado no cuenta: lo que tapa la placa de arriba queda afuera, lo de abajo cuenta", () => {
    const tapa = { x: 0, y: 0, w, h: h / 2 };
    const leidos = medir({ x: 0, y: 0, zoom: 1 }, 0, 0, nombres(18), { tapas: [tapa] });
    expect(leidos.length).toBeGreaterThan(0);
    expect(leidos.length).toBeLessThan(18);
    for (const d of leidos) expect(d.y).toBeGreaterThanOrEqual(h / 2);
  });

  it("visto de atrás no cuenta ninguno, aunque la letra sea grande", () => {
    expect(medir({ x: 0, y: 0, zoom: 1.5 }, 0, 0, nombres(18), { deEspaldas: true })).toEqual([]);
  });

  it("un gajo apagado (quien ya ganó, opacidad 0,45) no cuenta y los demás sí", () => {
    const leidos = medir({ x: 0, y: 0, zoom: 1 }, 0, 0, nombres(18, (j) => (j === 4 ? { alfa: 0.45 } : {})));
    expect(leidos.map((d) => d.texto)).not.toContain("Persona 4");
    expect(leidos.length).toBe(17);
  });

  it("con la cámara encima de un costado, cuentan solo los que quedan enteros en la pantalla", () => {
    const leidos = medir({ x: 180, y: -120, zoom: 2.2 }, 0, 0, nombres(18));
    expect(leidos.length).toBeGreaterThan(0);
    expect(leidos.length).toBeLessThan(18);
    for (const d of leidos) {
      expect(d.x).toBeGreaterThanOrEqual(0);
      expect(d.y).toBeGreaterThanOrEqual(0);
      expect(d.x + d.w).toBeLessThanOrEqual(w);
      expect(d.y + d.h).toBeLessThanOrEqual(h);
    }
  });

  it("un gajo sin nombre (con más de veinticuatro) no da nada", () => {
    expect(medir({ x: 0, y: 0, zoom: 1 }, 0, 0, nombres(24, () => ({ texto: "" })))).toEqual([]);
  });
});

describe("con marcas, el 3D dibuja lo que dejó el 2D", () => {
  const R = 260, u = 1.2;
  const marcas = {
    gajos: Array.from({ length: 18 }, (_, j) => ({ afuera: j === 5 ? 1 : 0, alfa: j === 3 ? 0.45 : 1 })),
    medallas: [
      { x: 100, y: -200, rot: 0.3, r: 18, numero: 2, escala: 1, encima: false },
      { x: -50, y: 240, rot: -1.2, r: 18, numero: 1, escala: 0.5, encima: true },
    ],
  };

  it("sin marcas no dibuja nada aparte: el disco va entero", () => {
    expect(dibujoDeMarcas({ R, u, angulo: 0.7 })).toBeNull();
    expect(dibujoDeMarcas({ R, u, angulo: 0.7, marcas: null })).toBeNull();
  });

  it("el gajo de quien ya ganó queda apagado y los demás con su color", () => {
    const d = dibujoDeMarcas({ R, u, angulo: 0.7, marcas });
    expect(d).not.toBeNull();
    expect(d!.gajos[3]!.brillo).toBeCloseTo(0.4, 9);
    expect(d!.gajos[0]!.brillo).toBe(1);
    expect(brilloDeGajo(1 - 0.55)).toBeCloseTo(0.4, 9);
    expect(brilloDeGajo(1)).toBe(1);
  });

  it("el gajo de la marca sale hacia afuera lo mismo que en el 2D (16 px) y un poco hacia la cámara", () => {
    const d = dibujoDeMarcas({ R, u, angulo: 0.7, marcas })!;
    const A = (Math.PI * 2) / 18;
    const mid = 5 * A - Math.PI / 2 + A / 2;
    const g = d.gajos[5]!;
    expect(Math.hypot(g.dx, g.dy) * R).toBeCloseTo(16 * u, 9);
    // En la dirección del medio del gajo, con la y hacia arriba.
    expect(g.dx).toBeCloseTo((Math.cos(mid) * 16 * u) / R, 9);
    expect(g.dy).toBeCloseTo((-Math.sin(mid) * 16 * u) / R, 9);
    expect(g.dz).toBeGreaterThan(0);
    const quieto = d.gajos[0]!;
    expect(quieto.brillo).toBe(1);
    expect(Math.hypot(quieto.dx, quieto.dy, quieto.dz)).toBeCloseTo(0, 12);
  });

  it("cada medalla va donde la puso el 2D, de su tamaño, con el número derecho en la pantalla", () => {
    const angulo = 0.7;
    const d = dibujoDeMarcas({ R, u, angulo, marcas })!;
    expect(d.medallas).toHaveLength(2);
    const [a, b] = d.medallas as [(typeof d.medallas)[number], (typeof d.medallas)[number]];
    expect(a.x).toBeCloseTo(100 / R, 12);
    expect(a.y).toBeCloseTo(200 / R, 12);
    expect(a.z).toBe(Z_MEDALLA);
    expect(a.escala).toBeCloseTo(18 / R, 12);
    expect(a.numero).toBe(2);
    // El giro de la rueda, el de la medalla y el del número suman cero: el número se lee derecho.
    expect(rotacionDisco(angulo) + a.giro + a.giroNumero).toBeCloseTo(0, 12);
    expect(rotacionDisco(angulo) + b.giro + b.giroNumero).toBeCloseTo(0, 12);
    // La del premio que acaba de salir, encima de la flecha (la flecha llega hasta 0,18 sobre el disco), con su rebote.
    expect(b.z).toBe(Z_MEDALLA_ENCIMA);
    expect(b.z).toBeGreaterThan(0.18);
    expect(b.escala).toBeCloseTo((18 / R) * 0.5, 12);
  });

  it("una medalla en el gajo `j` del 2D cae en el mismo gajo del disco del 3D", () => {
    const A = (Math.PI * 2) / 18;
    for (const j of [0, 4, 11, 17]) {
      const mid = j * A - Math.PI / 2 + A / 2;
      const md = { x: Math.cos(mid) * R * 0.94, y: Math.sin(mid) * R * 0.94, rot: mid + Math.PI / 2, r: 18, numero: 1, escala: 1, encima: false };
      const m = dibujoDeMarcas({ R, u, angulo: 0, marcas: { gajos: marcas.gajos, medallas: [md] } })!.medallas[0]!;
      // El gajo del 3D que tiene ese punto, sin girar la rueda: el mismo `j`.
      const a2D = Math.atan2(-m.y, m.x);
      const k = Math.floor((((a2D + Math.PI / 2) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) / A);
      expect(k).toBe(j);
    }
  });
});

describe("el 2D y el 3D con marcas", () => {
  it("el 2D queda transparente también con marcas, pero solo si hay 3D; si el 3D no arranca, vuelve a ser opaco", () => {
    expect(dosD).toContain("{ transparente: !!tres }");
    expect(dosD).not.toMatch(/transparente:[^\n]*conMarcas/);
    // El 3D se enchufa también con marcas, y si no arranca el lienzo vuelve a ser opaco (`enchufar3D`).
    expect(dosD).toContain("enchufar3D(S, tres, volverA2D)");
    const enchufe = readFileSync(new URL("./enchufe.ts", import.meta.url), "utf8");
    expect(enchufe).toContain("S.app.renderer.background.alpha = 1");
  });

  it("el 2D le pasa al 3D los gajos y las medallas como los dejó, y la vista le da al estadio los nombres que mide", () => {
    expect(dosD).toContain("marcas: conMarcas ? { gajos: gajosMarcados, medallas: medallasVisibles() } : null");
    expect(dosD).toContain("S.nombresDibujados(() => v3?.nombresLegibles() ?? [])");
    // Y las caras: la de la persona, sola en su gajo o al lado del nombre, igual que en el 2D.
    expect(dosD).toContain("...(segCara[j] ? { cara: segCara[j] } : {})");
  });
});

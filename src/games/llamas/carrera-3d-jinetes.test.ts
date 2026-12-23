import { Matrix4, PerspectiveCamera, Scene, Vector3, type Mesh } from "three";
import { describe, expect, it } from "vitest";
import { ALTO, ASIENTO } from "../tres/gente/gente";
import { FILA } from "../tres/gente/vinilo";
import { GRADAS_JUSTAS, TALLA, crearJinetes } from "./carrera-3d-jinetes";
import { crearTropilla, type RigLlama } from "./carrera-3d-llama";
import type { Corredora3D, Quienes3D } from "./carrera-3d-mapa";
import { QUIETA } from "./llama-marcha";

/** Cada quien monta su llama, los que ya quedaron afuera alientan desde las gradas y nada señala a quien va a ganar antes del golpe. */

const guarda = { add: <T>(x: T): T => x };
const QUIENES: Quienes3D = { nombres: ["Ana", "Beto", "Nora", "Tito", "Rosa", "Hugo"], grupos: [[0, 1, 2, 3], [4, 5]], afuera: [{ persona: 4, desde: 5 }, { persona: 5, desde: 6 }, { persona: 3, desde: 20 }] };
const LUGARES = [0, 1, 2].map((i) => ({ x: 100 + i * 2, y: 1, z: -14 }));

function sala(q: Quienes3D = QUIENES, lugares = LUGARES) {
  const escena = new Scene(), t = crearTropilla(guarda, { dx: 1, dz: 0, largo: 1, fuerza: 0.3 }, null), rigs = new Map<number, RigLlama>(), camara = new PerspectiveCamera();
  const j = crearJinetes(escena, q, false);
  j.sentar(lugares);
  const cuadro = (hora: number, corren: number[], o: { golpe?: boolean; campeona?: number; momento?: Corredora3D["momento"]; cabecea?: number; quieto?: boolean } = {}): void => {
    const gente = corren.map((persona): Corredora3D => {
      const r = rigs.get(persona) ?? t.crear({ pelaje: 0xffffff, manta: 0xff0000 });
      rigs.set(persona, r);
      r.raiz.position.set(persona * 10, 0, 3);
      r.raiz.scale.setScalar(0.04);
      r.cuerpo.rotation.z = o.cabecea ?? 0;
      r.raiz.updateMatrixWorld(true);
      return { persona, x: 0, y: 0, salto: 0, esc: 1, velocidad: 1, momento: o.momento ?? null, andar: QUIETA, semilla: 0.5 };
    });
    j.cuadro({ t: o.quieto ? 0 : hora, hora, corren: gente, rig: (p) => rigs.get(p), veLasGradas: true, campeona: o.campeona ?? 1, golpe: o.golpe ?? false, deFrente: false, camara, alto: 800 });
  };
  const datos = (k: number): Float32Array => ((escena.children[k] as Mesh).material as unknown as { userData: { datos: Float32Array } }).userData.datos;
  /** Dónde quedó el centro del cuerpo de la persona `i` de la malla `k`, y si se ve. */
  const donde = (k: number, i: number): Vector3 | null => {
    const d = datos(k), o = i * FILA * 4, m = new Matrix4().set(d[o]!, d[o + 1]!, d[o + 2]!, d[o + 3]!, d[o + 4]!, d[o + 5]!, d[o + 6]!, d[o + 7]!, d[o + 8]!, d[o + 9]!, d[o + 10]!, d[o + 11]!, 0, 0, 0, 1);
    return Math.abs(m.determinant()) < 1e-12 ? null : new Vector3(0, ASIENTO, 0).applyMatrix4(m);
  };
  return { escena, j, cuadro, donde, datos, rig: (p: number) => rigs.get(p) };
}

describe("cada quien monta su llama", () => {
  it("va sentado en el lomo de la suya, y sigue ahí cuando la llama cabecea", () => {
    const s = sala();
    for (const cabecea of [0, 0.2, -0.2]) {
      s.cuadro(3, [0, 1, 2, 3], { cabecea });
      for (let i = 0; i < 4; i++) {
        const p = s.donde(0, i) as Vector3;
        expect(Math.abs(p.x - i * 10), `${i}`).toBeLessThan(0.7);
        expect(p.y).toBeGreaterThan(1.8);
        expect(p.y).toBeLessThan(2.4);
      }
    }
    // Mide menos que la llama: su coronilla no pasa de las orejas.
    expect(51.5 + (ALTO - ASIENTO) * TALLA).toBeLessThan(92);
  });

  it("quien no corre en este cuadro no se dibuja, y la tanda que no está, tampoco", () => {
    const s = sala();
    s.cuadro(3, [0, 2]);
    expect([0, 1, 2, 3].map((i) => s.donde(0, i) !== null)).toEqual([true, false, true, false]);
    expect(s.escena.children[1]?.visible).toBe(false);
    s.cuadro(4, [4, 5]);
    expect(s.escena.children.slice(0, 2).map((m) => m.visible)).toEqual([false, true]);
  });
});

describe("las gradas", () => {
  it("se llenan con los que ya quedaron afuera, y no antes", () => {
    const s = sala(), hay = (t: number): boolean[] => {
      s.cuadro(t, [0, 1]);
      return [0, 1, 2].map((i) => (s.escena.children[2]?.visible ?? false) && s.donde(2, i) !== null);
    };
    expect(hay(4)).toEqual([false, false, false]);
    expect(hay(11.5)).toEqual([true, false, false]);
    expect(hay(15)).toEqual([true, true, false]);
    expect(hay(30)).toEqual([true, true, true]);
  });

  it("quien pidió menos movimiento también las ve llenarse, con todos quietos", () => {
    const s = sala(), hay = (t: number): boolean[] => {
      s.cuadro(t, [0, 1], { quieto: true });
      return [0, 1, 2].map((i) => (s.escena.children[2]?.visible ?? false) && s.donde(2, i) !== null);
    };
    expect(hay(4)).toEqual([false, false, false]);
    expect(hay(15)).toEqual([true, true, false]);
    expect(hay(30)).toEqual([true, true, true]);
    const antes = [...s.datos(2)];
    s.cuadro(34.3, [0, 1], { quieto: true });
    expect([...s.datos(2)]).toEqual(antes);
  });

  it("si el equipo empieza a andar justo en el medio, se dibujan menos, enteros", () => {
    const n = GRADAS_JUSTAS + 12, nombres = Array.from({ length: n + 2 }, (_, i) => `Persona ${i}`);
    const s = sala({ nombres, grupos: [[0, 1]], afuera: Array.from({ length: n }, (_, i) => ({ persona: i + 2, desde: 0 })) }, Array.from({ length: n }, (_, i) => ({ x: 100 + i, y: 1, z: -14 })));
    const g = (s.escena.children[1] as Mesh).geometry, quien = g.getAttribute("quien"), idx = g.getIndex()!;
    const dibuja = (): number => new Set(Array.from({ length: Math.min(idx.count, g.drawRange.count) }, (_, i) => quien.getX(idx.getX(i)))).size;
    s.cuadro(30, [0, 1]);
    expect(dibuja()).toBe(n);
    s.j.liviana(true);
    s.cuadro(31, [0, 1]);
    expect(dibuja()).toBe(GRADAS_JUSTAS);
    expect(g.drawRange.count % 3).toBe(0);
  });
});

describe("nada señala a quien va a ganar", () => {
  it("con otra ganadora los muñecos son los mismos número por número hasta el golpe, y el dorado llega con él", () => {
    const a = sala(), b = sala();
    for (const t of [1, 8, 21, 25]) {
      a.cuadro(t, [0, 1, 2, 3], { campeona: 1 });
      b.cuadro(t, [0, 1, 2, 3], { campeona: 2 });
      for (const k of [0, 2]) expect([...a.datos(k)]).toEqual([...b.datos(k)]);
    }
    a.cuadro(26, [0, 1, 2, 3], { campeona: 1, golpe: true });
    b.cuadro(26, [0, 1, 2, 3], { campeona: 2, golpe: true });
    expect([...a.datos(0)]).not.toEqual([...b.datos(0)]);
  });

  it("para la foto se la ve sola, y después vuelven todos", () => {
    const s = sala();
    s.cuadro(25, [0, 1, 2, 3], { golpe: true });
    const antes = [...s.datos(0)];
    s.j.sola(1, () => expect([0, 1, 2, 3].map((i) => s.donde(0, i) !== null)).toEqual([false, true, false, false]));
    expect([...s.datos(0)]).toEqual(antes);
  });
});

describe("lo que hace con los brazos", () => {
  it("cambia de gesto en el acto, aunque caiga en el mismo instante de la postura", () => {
    // Echada se lamenta y, con el golpe, aplaude: con la misma hora de la postura, los brazos ya son otros.
    const s = sala(), echada = { kind: "echada", p: 3 } as const;
    s.cuadro(25, [0, 1, 2, 3], { momento: echada });
    const antes = [...s.datos(0)];
    s.cuadro(25, [0, 1, 2, 3], { momento: echada, golpe: true, campeona: 9 });
    expect([...s.datos(0)]).not.toEqual(antes);
  });
});

describe("la fiesta de quien ganó", () => {
  it("sabe dónde estaba quien ganó, y cuando se lo llevan deja de dibujarlo", () => {
    const s = sala();
    s.cuadro(25, [0, 1, 2, 3], { golpe: true });
    const donde = s.donde(0, 1) as Vector3, l = s.j.donde(1, s.rig(1));
    expect(l?.x).toBeCloseTo(donde.x, 1);
    expect(l?.z).toBeCloseTo(donde.z, 1);
    expect(l?.alto).toBeCloseTo(ALTO * TALLA * 0.04, 6);
    s.j.sacar(1);
    s.cuadro(25.1, [0, 1, 2, 3], { golpe: true });
    expect([0, 1, 2, 3].map((i) => s.donde(0, i) !== null)).toEqual([true, false, true, true]);
    expect(s.j.donde(5, undefined)).toBeNull();
  });
});

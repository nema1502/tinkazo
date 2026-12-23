import { readFileSync } from "node:fs";
import { InstancedMesh, Matrix4, Mesh, PerspectiveCamera, Vector3, type BufferGeometry, type Object3D } from "three";
import { describe, expect, it } from "vitest";
import { Cajas, FONDO_DEL_CAMPO, armarCampo, geoPaja, geoRoca } from "./carrera-3d-altiplano";
import { crearTropilla, type RigLlama } from "./carrera-3d-llama";
import { camara3D, escala3D, ZC, type Geometria3D } from "./carrera-3d-mapa";
import { crearPolvo } from "./carrera-3d-polvo";
import { CUMBRES, altoDelIllimani, crearTelon3D } from "./carrera-3d-telon";
import { proyectar } from "./carrera-camara";
import { Group } from "three";

/**
 * La carrera en el altiplano: el campo, la montaña y las llamas del 3D, sin placa de video. Cómo se ve lo miran las fotos. Acá se cuida lo
 * que no puede fallar: lo sólido mide lo que dice la lista, todo sale de la hora, la pista no se ve torcida y sesenta llamas cuestan lo
 * mismo que una.
 */

const guarda = { add: <T>(x: T): T => x };
const puntos = (g: BufferGeometry): Vector3[] => {
  const p = g.getAttribute("position");
  return Array.from({ length: p.count }, (_, i) => new Vector3().fromBufferAttribute(p, i));
};
const mallas = (o: Object3D): Mesh[] => {
  const r: Mesh[] = [];
  o.traverse((x) => void ((x as Mesh).isMesh && r.push(x as Mesh)));
  return r;
};

const PISTA: Geometria3D = {
  w: 1366, h: 768, u: 1.07, F0: -70, Xs: 3000, metaX: 6000, gateX: -900, y0: 220, y1: 640, carY0: 220, carY1: 640, carN: 8,
  zonas: [
    { desde: -1e9, hasta: 0, tipo: "corral", color: 0, acento: 0 }, { desde: 0, hasta: 1500, tipo: "cuesta", color: 0, acento: 0 },
    { desde: 1500, hasta: 3000, tipo: "piedras", color: 0, acento: 0 }, { desde: 3000, hasta: 1e9, tipo: "recta", color: 0, acento: 0 },
  ],
  pasoPostes: 270, conPorton: false, conPortonesRecta: true, tAbre: 20, corral: 620, rotuloMeta: "META", rotuloSalida: "SALIDA", vallas: [],
  bordeCorral: { arriba: 200, abajo: 660 }, bordeMeta: { arriba: 200, abajo: 660 }, bordePista: { arriba: 200, abajo: 660 }, altoLlama: 120,
  rocas: [{ tipo: "roca", x: 1800, y: 300, a: 40, b: 20, giro: 0.3, alto: 30 }, { tipo: "mata", x: 400, y: 350, a: 12, b: 12, giro: 0, alto: 40 }, { tipo: "piedrita", x: 2000, y: 420, a: 9, b: 7, giro: 1, alto: 8 }],
};

describe("lo sólido del campo mide lo que dice la lista", () => {
  it("una roca llega justo a su huella y a su alto, y nunca se pasa", () => {
    const p = puntos(geoRoca());
    for (const eje of ["x", "y", "z"] as const) expect(Math.max(...p.map((v) => v[eje])), eje).toBeCloseTo(1, 1);
    for (const v of p) expect(Math.hypot(v.x, v.z)).toBeLessThanOrEqual(1.0001);
  });

  it("la mata de la pista va de su pie a su alto y no sale de su huella", () => {
    const p = puntos(geoPaja(17, 0.95, -0.5, 0.17));
    expect(Math.min(...p.map((v) => v.y))).toBeCloseTo(-0.5, 9);
    expect(Math.max(...p.map((v) => v.y))).toBeCloseTo(0.5, 9);
    for (const v of p) expect(Math.hypot(v.x, v.z)).toBeLessThanOrEqual(1);
  });

  it("hay una copia por cada una de la lista, en su lugar y de su tamaño", () => {
    const fijo = new Group(), s = escala3D(PISTA.u);
    armarCampo(fijo, guarda, PISTA, { tema: "oscuro", zTop: -10, zBot: 40, andenes: [{ x0: 100, x1: 200, fondo: 12 }], reloj: { value: 0 } });
    for (const r of PISTA.rocas) {
      const im = mallas(fijo).find((m) => m.userData.tipo === r.tipo) as InstancedMesh, m = new Matrix4(), lugar = new Vector3(), talla = new Vector3();
      expect(im.count).toBe(1);
      im.getMatrixAt(0, m);
      lugar.setFromMatrixPosition(m);
      talla.setFromMatrixScale(m);
      expect(lugar.x).toBeCloseTo(r.x * s, 4);
      expect(lugar.z).toBeCloseTo(r.y * s * ZC, 4);
      expect(talla.x).toBeCloseTo(r.a * s, 4);
      expect(talla.y).toBeCloseTo(r.alto * s, 4);
      expect(talla.z).toBeCloseTo(r.b * s * ZC, 4);
    }
  });

  it("donde se corre el piso es liso, y las lomas empiezan detrás de la pista", () => {
    const fijo = new Group(), campo = armarCampo(fijo, guarda, PISTA, { tema: "claro", zTop: -10, zBot: 40, andenes: [{ x0: 100, x1: 200, fondo: 12 }], reloj: { value: 0 } });
    for (let x = 0; x < 200; x += 7) {
      for (const z of [-10, -5, 0, 10]) expect(campo.altura(x, z)).toBe(0);
      expect(campo.borde(x)).toBeLessThan(-10 - FONDO_DEL_CAMPO * 0.8);
      expect(campo.altura(x, campo.borde(x))).toBeLessThanOrEqual(0.55);
    }
  });
});

describe("el Illimani, como se lo ve desde El Alto", () => {
  it("tiene tres cumbres que mandan: la del norte a la izquierda, la central más baja y la del sur, a la derecha, la más alta", () => {
    const tres = [...CUMBRES].sort((a, b) => b[1] - a[1]).slice(0, 3);
    expect(tres[0]?.[0]).toBeGreaterThan(0);
    const [norte, central, sur] = [...tres].sort((a, b) => a[0] - b[0]);
    expect(central?.[1]).toBeLessThan(norte?.[1] ?? 0);
    expect(norte?.[1]).toBeLessThan(sur?.[1] ?? 0);
    // Y en la forma, no solo en la lista: lo más alto queda en la del sur, y entre una y otra hay una quebrada.
    const perfil = Array.from({ length: 241 }, (_, i) => ({ x: -1.2 + i * 0.01, y: Math.max(...[-0.1, 0, 0.1, 0.2].map((z) => altoDelIllimani(-1.2 + i * 0.01, z))) }));
    const cima = perfil.reduce((a, b) => (b.y > a.y ? b : a));
    expect(Math.abs(cima.x - (sur?.[0] ?? 9))).toBeLessThan(0.12);
  });

  it("siempre sale igual", () => {
    for (const x of [-1, -0.3, 0.2, 0.9]) expect(altoDelIllimani(x, 0.3)).toBe(altoDelIllimani(x, 0.3));
  });
});

describe("el telón cuelga de la cámara", () => {
  it("queda derecho, se apoya donde le dicen y la montaña entra bajo el borde de arriba", () => {
    for (const tema of ["claro", "oscuro"] as const) {
      const telon = crearTelon3D(guarda, tema);
      for (const [w, h] of [[1366, 768], [390, 844], [844, 390], [1920, 1080]] as const) for (const base of [0.2, 0.45, 0.6]) {
        const camara = new PerspectiveCamera(28, w / h, 0.5, 4000);
        camara.position.set(30, 14, 40);
        camara.lookAt(28, 1, 0);
        camara.add(telon.grupo);
        telon.cuadro(12, camara, base, 0.15, 0.4);
        camara.updateMatrixWorld(true);
        const pie = new Vector3(0, 0, 0).applyMatrix4(telon.grupo.matrixWorld).project(camara);
        expect(pie.y).toBeCloseTo(base, 3);
        // Un horizonte derecho: dos puntos a la misma altura del telón caen a la misma altura de la pantalla.
        const a = new Vector3(-1, 0.1, 0).applyMatrix4(telon.grupo.matrixWorld).project(camara), b = new Vector3(1, 0.1, 0).applyMatrix4(telon.grupo.matrixWorld).project(camara);
        expect(a.y).toBeCloseTo(b.y, 6);
        expect(a.z).toBeLessThan(1);
      }
    }
  });
});

describe("la pista no se ve torcida", () => {
  it("el borde de atrás se inclina menos de siete grados en la cámara del grupo", () => {
    for (const [w, h, u] of [[1366, 768, 1.07], [1920, 1080, 1.5], [844, 390, 0.54]] as const) {
      const pose = camara3D({ x: 2400, y: h / 2, zoom: 1, rot: 0 }, w, h, u, 0.6), s = escala3D(u), z = 0.3 * h * s * ZC;
      const a = proyectar(pose, w, h, [(2400 - 0.3 * w) * s, 0, z]), b = proyectar(pose, w, h, [(2400 + 0.3 * w) * s, 0, z]);
      expect(Math.abs(Math.atan2(b.y - a.y, b.x - a.x)) * (180 / Math.PI)).toBeLessThan(7);
    }
  });

  it("la vista no usa la inclinación del director del 2D", () => {
    expect(readFileSync(new URL("./carrera-3d.ts", import.meta.url), "utf8")).toContain("camara.up.set(0, 1, 0);");
  });
});

describe("las llamas se dibujan todas juntas", () => {
  const sol = { dx: 0.8, dz: -0.6, largo: 1.2, fuerza: 0.3 };
  const tropa = (n: number) => {
    const t = crearTropilla(guarda, sol, null), rigs: RigLlama[] = Array.from({ length: n }, (_, i) => t.crear({ pelaje: 0xa0683a, manta: 0xe93d9c + i }));
    rigs.forEach((r, i) => {
      r.raiz.position.set(i * 10, 0, 0);
      r.raiz.updateMatrixWorld(true);
    });
    t.volcar(rigs);
    return { t, rigs };
  };

  it("sesenta cuestan los mismos dibujos que una", () => {
    const una = mallas(tropa(1).t.grupo), sesenta = mallas(tropa(60).t.grupo);
    expect(sesenta.length).toBe(una.length);
    expect(sesenta.length).toBeLessThanOrEqual(12);
    for (const m of sesenta) expect((m as InstancedMesh).count % 60).toBe(0);
  });

  it("cada parte dice de qué llama es, y la sombra no es un cuerpo", () => {
    for (const m of mallas(tropa(3).t.grupo) as InstancedMesh[]) {
      if (!m.userData.figura) continue;
      const de = m.userData.de as (i: number) => number, x = new Matrix4();
      for (let i = 0; i < m.count; i++) {
        m.getMatrixAt(i, x);
        expect(Math.round(x.elements[12]! / 10 - 0.0), `copia ${i}`).toBeGreaterThanOrEqual(de(i) - 3);
        expect(Math.abs(x.elements[12]! - de(i) * 10)).toBeLessThan(40);
      }
    }
    expect(mallas(tropa(3).t.grupo).filter((m) => !m.userData.figura)).toHaveLength(1);
  });

  it("parada, la suela queda a 32,2 de la cadera, que está a 30: la medida con que se apoya en el piso", () => {
    const { t } = tropa(1), m = new Matrix4(), v = new Vector3();
    let abajo = Infinity;
    for (const malla of mallas(t.grupo) as InstancedMesh[]) if (malla.userData.figura) for (let i = 0; i < malla.count; i++) {
      malla.getMatrixAt(i, m);
      for (const p of puntos(malla.geometry)) abajo = Math.min(abajo, v.copy(p).applyMatrix4(m).y);
    }
    expect(abajo).toBeCloseTo(-2.2, 1);
  });
});

describe("el polvo y la soga", () => {
  it("solo levanta polvo la que corre, y es función de la hora", () => {
    const p = crearPolvo(guarda, "oscuro"), corre = { persona: 1, x: 5, y: 0, z: 2, escala: 0.03, velocidad: 1 };
    const cuantos = (): number => p.puntos[0]!.geometry.drawRange.count, foto = (): number[] => [...(p.puntos[0]!.geometry.getAttribute("position").array as Float32Array)].slice(0, 15);
    p.cuadro(3.2, 900, [5, 1, 0], [corre], 1);
    expect(cuantos()).toBe(5);
    const antes = foto();
    p.cuadro(8, 900, [5, 1, 0], [corre], 1);
    p.cuadro(3.2, 900, [5, 1, 0], [corre], 1);
    expect(foto()).toEqual(antes);
    p.cuadro(3.2, 900, [5, 1, 0], [{ ...corre, velocidad: 0 }, { ...corre, y: 1 }], 1);
    expect(cuantos()).toBe(0);
  });

  it("las cajas de la escena van en un solo dibujo", () => {
    const fijo = new Group(), c = new Cajas();
    for (let i = 0; i < 40; i++) c.caja(0x8a6238, i, i + 0.5, 0, 1, 0, 1);
    c.armar(fijo, guarda);
    expect(mallas(fijo)).toHaveLength(1);
  });
});

describe("nada de la escena usa azar ni reloj propio", () => {
  for (const f of ["carrera-3d-altiplano.ts", "carrera-3d-telon.ts", "carrera-3d-llama.ts", "carrera-3d-jinetes.ts", "carrera-3d-polvo.ts"]) {
    it(f, () => expect(readFileSync(new URL(`./${f}`, import.meta.url), "utf8")).not.toMatch(/Math\.random|Date\.now|new Date\(|performance\.now|requestAnimationFrame|setInterval|setTimeout/));
  }
});

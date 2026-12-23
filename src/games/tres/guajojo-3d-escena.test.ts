import { Group, InstancedMesh, Matrix4, Mesh, Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clavesDeLista } from "../../personajes/lista";
import { geoFlor, geoVictoria } from "./guajojo-3d-agua";
import { OJO, armarAve, geoPluma } from "./guajojo-3d-ave";
import { clavesDeLaGente, gestoDeSueno } from "./guajojo-3d-gente";
import { crearLuces, texturaDeRuido } from "./guajojo-3d-luz";
import { ALTO_AVE, HUNDIDO, orillaDe, plazaDe, vueloDe } from "./guajojo-3d-mapa";
import { armarMonte } from "./guajojo-3d-monte";
import type { Basura } from "./motor";

/**
 * El curichi y el ave del Guajojó se arman sin pantalla: acá se cuida que nada se le ponga adelante a la cara del ave, que nadie
 * quede adentro de un tronco, que la misma ronda dé el mismo monte y que no crezca sin que se note.
 */
const PANTALLAS: readonly (readonly [string, number])[] = [["compu", 1366 / 768], ["celular acostado", 844 / 390], ["celular", 390 / 844]];

let random: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  random = vi.spyOn(Math, "random");
});
afterEach(() => random.mockRestore());

const basura = (): Basura => ({ add: <T>(x: T): T => x, vaciar: () => undefined }) as unknown as Basura;
/** El monte, con un metro de una unidad: así todo se lee en metros. */
function monte(aspecto: number, tema: "claro" | "oscuro" = "oscuro") {
  const grupo = new Group();
  return { grupo, m: armarMonte(grupo, aspecto, 1, tema, crearLuces(1), basura()) };
}
/** Todos los puntos de lo que tenga ese nombre, en el mundo. */
function puntos(grupo: Group, nombre: string, hace: (p: Vector3) => void): number {
  const p = new Vector3(), mm = new Matrix4();
  let n = 0;
  grupo.traverse((o) => {
    if (!(o instanceof Mesh) || o.name !== nombre) return;
    const pos = o.geometry.getAttribute("position");
    for (let k = 0; k < (o instanceof InstancedMesh ? o.count : 1); k++) {
      if (o instanceof InstancedMesh) o.getMatrixAt(k, mm);
      else mm.identity();
      for (let i = 0; i < pos.count; i++, n++) hace(p.fromBufferAttribute(pos, i).applyMatrix4(mm));
    }
  });
  return n;
}

describe("el monte y la orilla", () => {
  for (const [cual, aspecto] of PANTALLAS) {
    it(`${cual}: ninguna rama, bejuco ni hoja le pasa por delante a la cara del ave, y donde está la gente no crece nada`, () => {
      const { grupo } = monte(aspecto), ojos = 0.79 * ALTO_AVE - HUNDIDO, plaza = plazaDe(Array.from({ length: 12 }, (_, i) => i), aspecto, 4);
      const ancho = Math.max(...plaza.hojas.map((h) => Math.abs(h.x))) + plaza.hoja, cerca = Math.max(...plaza.hojas.map((h) => h.z)), lejos = Math.min(...plaza.hojas.map((h) => h.z));
      for (const nombre of ["madera", "ramitos", "motacú", "patujú", "patujú en flor", "helechos", "pasto"]) {
        let tapan = 0, estorban = 0;
        expect(puntos(grupo, nombre, (p) => {
          // Desde la cámara de siempre, la cara mide 1,8 para cada lado y 1 para arriba y para abajo.
          const f = 19 / (19 - p.z);
          if (p.z > 0 && p.z < 18 && Math.abs(p.x) * f < 1.8 && Math.abs(5 + (p.y - 5) * f - ojos) < 1) tapan++;
          if (p.z > lejos && p.z < cerca && Math.abs(p.x) < ancho && p.y < 1.6) estorban++;
        }), nombre).toBeGreaterThan(0);
        expect([tapan, estorban], nombre).toEqual([0, 0]);
      }
    });
  }

  it("la orilla rodea el agua: en cada lugar donde flota una hoja hay agua, y atrás se cierra", () => {
    for (const [, aspecto] of PANTALLAS) {
      for (const h of plazaDe(Array.from({ length: 60 }, (_, i) => i), aspecto, 6).hojas) expect(Math.abs(h.x)).toBeLessThan(orillaDe(aspecto, h.z));
      expect(orillaDe(aspecto, -8.6)).toBeCloseTo(0, 6);
      expect(orillaDe(aspecto, -4)).toBeGreaterThan(3);
    }
  });

  it("es el mismo cada vez, sin tocar el azar, y con menos calidad se ralea sin desarmarse", () => {
    const a = monte(1.78), b = monte(1.78);
    const huella = (x: Group): number => {
      let s = 0;
      for (const n of ["madera", "ramitos", "motacú", "pasto", "orilla"]) puntos(x, n, (p) => { s = (s * 31 + p.x + 2 * p.y + 3 * p.z) % 1e6; });
      return s;
    };
    expect(huella(a.grupo)).toBe(huella(b.grupo));
    const hojas = (): number => (a.grupo.getObjectByName("ramitos") as InstancedMesh).count;
    a.m.calidad("alta");
    const todas = hojas();
    a.m.calidad("baja");
    expect(hojas() / todas).toBeCloseTo(0.36, 1);
    a.m.calidad("minima");
    expect(hojas()).toBeGreaterThan(todas * 0.2);
    expect(a.grupo.getObjectByName("rayos")?.visible).toBe(false);
  });

  it("no pesa más de lo que un celular dibuja: caras en la calidad alta y en la mínima", () => {
    const caras = (x: Group): number => {
      let n = 0;
      x.traverse((o) => { if (o instanceof Mesh) n += ((o.geometry.index?.count ?? o.geometry.getAttribute("position").count) / 3) * (o instanceof InstancedMesh ? o.count : 1); });
      return n;
    };
    for (const [cual, aspecto] of PANTALLAS) {
      const { grupo, m } = monte(aspecto);
      m.calidad("alta");
      expect(caras(grupo), cual).toBeLessThan(118_000);
      m.calidad("minima");
      expect(caras(grupo), cual).toBeLessThan(26_000);
    }
    for (const [g, tope] of [[geoVictoria(), 1000], [geoFlor(), 900], [geoPluma(), 400], [geoVictoria(true), 170], [geoFlor(true), 380]] as const) expect((g.index?.count ?? 0) / 3).toBeLessThan(tope);
  });

  it("de noche hay estrellas y luna, al amanecer no, y en el silencio se apaga la luz del monte", () => {
    const luces = crearLuces(1), m = armarMonte(new Group(), 1.78, 1, "oscuro", luces, basura());
    m.hora(0, 0, 1);
    const plena = luces.uLuna.value.clone(), bruma = luces.uBruma.value.clone();
    expect(m.delCielo.uLunaVa!.value).toBeGreaterThan(0.9);
    m.hora(0, 0, 0.6);
    expect(luces.uLuna.value.r).toBeCloseTo(plena.r * 0.6, 6);
    m.hora(1, 1, 1);
    expect(luces.uBruma.value.r).toBeGreaterThan(bruma.r * 3);
    expect(m.delCielo.uLunaVa!.value).toBe(0);
  });
});

describe("el ave", () => {
  const caja = (ave: ReturnType<typeof armarAve>): { x: number; y: number } => {
    const v = new Vector3();
    let x = 0, y = 0;
    ave.grupo.updateMatrixWorld(true);
    ave.grupo.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      for (let p: Mesh["parent"] = o; p; p = p.parent) if (!p.visible) return;
      const pos = o.geometry.getAttribute("position");
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        x = Math.max(x, Math.abs(v.x));
        y = Math.max(y, v.y);
      }
    });
    return { x, y };
  };

  it("abre los ojos, mira y canta, y su coronilla es lo que se reserva para que ningún nombre la tape", () => {
    const ave = armarAve(crearLuces(1), basura()), v = new Vector3(), quieto = new Vector3();
    ave.poner(1, 1, 0, 0);
    ave.ojo(1, quieto);
    expect(quieto.x).toBeCloseTo(OJO.x * 1.03, 1);
    expect(quieto.y).toBeGreaterThan(0.75);
    expect(quieto.y).toBeLessThan(0.85);
    // Mira hacia un lado: los dos ojos giran con la cabeza.
    ave.poner(1, 1, 1, 0);
    ave.ojo(1, v);
    expect(Math.abs(v.x - quieto.x)).toBeGreaterThan(0.005);
    ave.poner(1, 0, 0, 1);
    expect(caja(ave).y).toBeLessThan(ave.corona(v).y + 0.03);
  });

  it("toda la noche es una rama: las alas aparecen recién cuando amanece, y abiertas miden más del doble que ella", () => {
    const ave = armarAve(crearLuces(1), basura());
    ave.poner(3, 0, 0, 0);
    const cerrada = caja(ave).x;
    ave.poner(3, 1, 0, 0, vueloDe(0.65));
    expect(caja(ave).x).toBeGreaterThan(0.5);
    expect(caja(ave).x).toBeGreaterThan(1.4 * cerrada);
  });

  it("la textura de ruido es siempre la misma", () => {
    expect(texturaDeRuido(32).image.data).toEqual(texturaDeRuido(32).image.data);
  });
});

describe("la gente", () => {
  it("cada persona es la misma que en la lista, y quien no está en ella no inventa a nadie", () => {
    const nombres = ["Ana", "Beto", "Nora"];
    expect(clavesDeLaGente(nombres, 3)).toEqual(clavesDeLista(nombres));
    expect(clavesDeLaGente(nombres, 5).slice(3)).toEqual([null, null]);
  });

  it("todos bostezan parecido: a cada quien le toca un rato, y nadie pasa la noche bostezando", () => {
    const cuanto = Array.from({ length: 40 }, (_, i) => {
      let s = 0;
      for (let t = 0; t < 60; t += 0.1) s += gestoDeSueno(i, t).bosteza + gestoDeSueno(i, t).frota;
      return s / 600;
    });
    expect(Math.min(...cuanto)).toBeGreaterThan(0.1);
    expect(Math.max(...cuanto)).toBeLessThan(0.3);
    expect(random).not.toHaveBeenCalled();
  });
});

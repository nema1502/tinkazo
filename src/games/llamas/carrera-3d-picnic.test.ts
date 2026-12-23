import { Color, InstancedMesh, Matrix4, Scene, Vector3 } from "three";
import { afterEach, describe, expect, it } from "vitest";
import { crearTendal, type Tendal3D } from "./carrera-3d-picnic";
import { crearTropilla } from "./carrera-3d-llama";

/** Los aguayos tendidos y su comida: a la placa va lo que está tendido y nada más, con su color y en su lugar. */

const vivos: Tendal3D[] = [];
afterEach(() => vivos.splice(0).forEach((t) => t.destruir()));
const COLOR = (p: number): number => 0x101010 * (p + 1);
function armar(cuantos = 4, liviano = false) {
  const escena = new Scene(), t = crearTendal(escena, null, cuantos, COLOR, liviano), [telas, comida] = escena.children as [InstancedMesh, InstancedMesh];
  vivos.push(t);
  const m = new Matrix4(), c = new Color();
  /** Lo que se dibuja: el lugar, el color y cuánto está abierto cada uno. */
  const hay = () => Array.from({ length: telas.count }, (_, k) => {
    telas.getMatrixAt(k, m);
    telas.getColorAt(k, c);
    return { x: new Vector3().setFromMatrixPosition(m).x, color: c.getHex(), abre: telas.geometry.getAttribute("abre").getX(k) };
  }).sort((a, b) => a.x - b.x);
  const poner = (p: number, abre = 1): void => t.poner(p, { x: p * 10, y: 0, z: 0, ancho: 2, hondo: 1, abre, comida: 1, tamano: 0.1, corre: 0, adelante: 0.5 });
  return { t, telas, comida, hay, poner };
}

describe("los aguayos tendidos", () => {
  it("se dibujan solo los que están, cada uno con lo suyo, aunque se vayan en cualquier orden", () => {
    const { t, telas, comida, hay, poner } = armar();
    t.fin();
    expect([telas.count, comida.count]).toEqual([0, 0]);
    // De una lista de miles, los números de las personas no importan: entran las que tienden.
    for (const p of [7, 900, 41]) poner(p);
    poner(3, 0.5);
    t.fin();
    const suyo = (p: number, abre = 1) => ({ x: p * 10, color: COLOR(p) & 0xffffff, abre });
    expect(hay()).toEqual([suyo(3, 0.5), suyo(7), suyo(41), suyo(900)]);
    t.sacar(7);
    t.sacar(7);
    t.sacar(3);
    t.fin();
    expect(hay()).toEqual([suyo(41), suyo(900)]);
    expect(comida.count).toBe(2);
    poner(7);
    poner(41, 0.25);
    t.fin();
    expect(hay()).toEqual([suyo(7), suyo(41, 0.25), suyo(900)]);
    for (const p of [900, 7, 41]) t.sacar(p);
    t.fin();
    expect(telas.count).toBe(0);
  });

  it("en un equipo justo la comida sigue estando, con menos de un tercio de los triángulos", () => {
    const { t, comida, poner } = armar(), caras = (): number => (comida.geometry.index?.count ?? comida.geometry.getAttribute("position").count) / 3, antes = caras();
    poner(1);
    t.liviana(true);
    t.fin();
    expect(comida.visible && comida.count).toBe(1);
    expect(caras()).toBeLessThan(antes / 3);
    expect(armar(1, true).comida.geometry.index?.count ?? 0).toBe(comida.geometry.index?.count ?? 0);
  });

  it("el tendido tiene su propio programa: con el del lomo no se desenrollaba", () => {
    const { telas } = armar(), escena = new Scene(), tropilla = crearTropilla({ add: (x) => x }, { dx: 1, dz: 0, largo: 1, fuerza: 0.3 }, null);
    escena.add(tropilla.grupo);
    const claves: string[] = [];
    escena.traverse((o) => {
      const mat = (o as InstancedMesh).material;
      if (mat) for (const x of [mat].flat()) claves.push(x.customProgramCacheKey());
    });
    const suya = [telas.material].flat()[0]!.customProgramCacheKey();
    expect(claves.length).toBeGreaterThan(3);
    expect(suya).toContain("abre");
    expect(claves).not.toContain(suya);
  });
});

import { BoxGeometry, Group, InstancedMesh, MeshLambertMaterial } from "three";
import { describe, expect, it } from "vitest";
import { crearTropilla, type RigLlama, type Tropilla } from "./games/llamas/carrera-3d-llama";
import { piezasDe } from "./muestra-llama-piezas";

/** Las imágenes de la llama que acompaña les ponen rulos a algunas piezas de la de la carrera: cada una se encuentra por lo que es. */
function unaLlama(): [Tropilla, RigLlama] {
  const t = crearTropilla({ add: (x) => x }, { dx: 0, dz: 0, largo: 0, fuerza: 0 }, null), rig = t.crear({ pelaje: 0xffffff, manta: 0xff0000 });
  rig.raiz.updateMatrixWorld(true);
  t.volcar([rig]);
  return [t, rig];
}
const PIEZAS = ["cuerpo", "cabeza", "cuello", "muslo", "cana", "cola", "collar", "oreja", "pompon"] as const;

describe("las piezas de la llama de la carrera", () => {
  it("son nueve distintas, en el orden en que las cuelga la carrera, y ninguna es el aguayo", () => {
    const [t, rig] = unaLlama(), piezas = piezasDe(t, rig), lugares = PIEZAS.map((p) => t.grupo.children.indexOf(piezas[p]));
    expect(lugares).toEqual([...new Set(lugares)].sort((a, b) => a - b));
    for (const p of PIEZAS) expect(piezas[p].geometry.getAttribute("color"), p).toBeDefined();
    expect([piezas.muslo.count, piezas.cana.count, piezas.oreja.count, piezas.pompon.count]).toEqual([4, 4, 2, 2]);
  });

  it("si la carrera suma una pieza en el medio, siguen siendo las mismas", () => {
    const [t, rig] = unaLlama(), antes = piezasDe(t, rig), nueva = new InstancedMesh(new BoxGeometry(), new MeshLambertMaterial(), 1), cuelga = new Group();
    cuelga.position.set(1.4, 13.5, 0);
    rig.cuello.add(cuelga);
    cuelga.updateWorldMatrix(true, false);
    nueva.setMatrixAt(0, cuelga.matrixWorld);
    t.grupo.add(nueva);
    t.grupo.children.splice(t.grupo.children.indexOf(antes.oreja), 0, ...t.grupo.children.splice(-1));
    expect(t.grupo.children.indexOf(nueva)).toBeLessThan(t.grupo.children.indexOf(antes.oreja));
    const ahora = piezasDe(t, rig);
    for (const p of PIEZAS) expect(ahora[p] === antes[p], p).toBe(true);
  });

  it("si falta una o hay dos que podrían ser, se frena y dice cuál", () => {
    const [t, rig] = unaLlama(), { collar, cola } = piezasDe(t, rig);
    t.grupo.remove(collar);
    expect(() => piezasDe(t, rig)).toThrow(/hay 0 piezas que pueden ser el collar/);
    t.grupo.add(collar, cola.clone());
    expect(() => piezasDe(t, rig)).toThrow(/hay 2 piezas que pueden ser la cola/);
  });
});

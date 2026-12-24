import { DoubleSide, type InstancedMesh, type Material, Matrix4, type Object3D } from "three";
import type { RigLlama, Tropilla } from "./games/llamas/carrera-3d-llama";

/**
 * Cada pieza de la llama de la carrera, por la articulación de la que cuelga y por si lleva el color de su lana. La tela, que se ve de los dos
 * lados, no cuenta. No va por su lugar en la lista: la carrera suma piezas (un gorro, un collar de fiesta), y con el lugar corrido los rulos
 * caían en otra. La tropilla ya tiene que estar volcada con esa sola llama. Si una falta, o hay dos que podrían ser, se frena y dice cuál.
 */
export function piezasDe(tropilla: Tropilla, rig: RigLlama) {
  rig.raiz.updateMatrixWorld(true);
  const k = new Matrix4(), mallas = tropilla.grupo.children.filter((m): m is InstancedMesh => (m as InstancedMesh).isInstancedMesh && (m as InstancedMesh).count > 0);
  const cerca = (a: Matrix4, b: Matrix4): boolean => a.elements.every((v, i) => Math.abs(v - (b.elements[i] ?? NaN)) < 1e-3);
  const una = (que: string, de: Object3D | undefined, deLana: boolean): InstancedMesh => {
    const son = mallas.filter((m) => {
      m.getMatrixAt(0, k);
      return de && cerca(k, de.matrixWorld) && (m.material as Material).side !== DoubleSide && (m.instanceColor !== null) === deLana;
    });
    if (son.length !== 1 || !son[0]) throw new Error(`en la llama de la carrera hay ${son.length} piezas que pueden ser ${que}`);
    return son[0];
  };
  return {
    cuerpo: una("el cuerpo", rig.cuerpo, true),
    cabeza: una("la cabeza", rig.cabeza, true),
    cuello: una("el cuello", rig.cuello, true),
    muslo: una("los muslos", rig.patas[0]?.cadera, true),
    cana: una("las cañas", rig.patas[0]?.rodilla, true),
    cola: una("la cola", rig.cola, true),
    collar: una("el collar", rig.cuello, false),
    oreja: una("las orejas", rig.orejas[0], true),
    pompon: una("los pompones", rig.orejas[0], false),
  };
}

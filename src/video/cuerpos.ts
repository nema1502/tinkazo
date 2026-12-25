/**
 * Los cuerpos del plató: los mismos muñecos y los mismos premios de vinilo que se ven en los juegos (`src/games/tres/gente/` y
 * `src/games/tres/premios/`), ya puestos en un grupo para moverlos enteros.
 */

import { Group, Plane, Vector3, type Material } from "three";
import { elegirMuneco, traerLasDe } from "../games/tres/gente/a-medida";
import { crearGente, type Gente } from "../games/tres/gente/gente";
import { crearPremio, LADO_DEL_PREMIO } from "../games/tres/premios/premios";
import type { Clave } from "../personajes/clave";
import type { Dibujo } from "../premios-vivos/dibujos";
import type { Plato } from "./plato";

/** Un premio apoyado en el piso, centrado, con el lado más largo de `lado`. */
export function armarPremio(p: Plato, cual: Dibujo, lado: number): Group {
  const grupo = new Group(), { malla } = p.guardar(crearPremio(cual, 1.15));
  malla.scale.setScalar(lado / LADO_DEL_PREMIO);
  grupo.add(malla);
  return grupo;
}

export interface Cuerpo {
  readonly grupo: Group;
  /** Quien va adentro, o nada si su nombre no se puede leer: a quien no tiene nombre no se le inventa un muñeco. */
  readonly sala: Gente | null;
}

/** Una persona sola, parada en el cero de su grupo. */
export function armarPersona(p: Plato, clave: Clave | null): Cuerpo {
  const grupo = new Group(), sala = clave && p.guardar(crearGente([clave], { distancia: "cerca", vestuario: p.vestuario }));
  if (sala) {
    sala.poner(0, 0, 0, 0);
    grupo.add(sala.malla);
  }
  return { grupo, sala };
}

const corte = new Vector3();
/** Corta a una persona a la altura `y` de su grupo: de ahí para abajo no se la ve. Se llama en cada cuadro, con el grupo ya en su lugar. */
export function cortar({ grupo, sala }: Cuerpo, y: number, plano: Plane): void {
  if (!sala) return;
  grupo.updateWorldMatrix(true, false);
  plano.setFromNormalAndCoplanarPoint(new Vector3(0, 1, 0).transformDirection(grupo.matrixWorld), corte.set(0, y, 0).applyMatrix4(grupo.matrixWorld));
  // Si la placa no pudo con el vinilo, el material es otro desde el segundo cuadro.
  for (const m of [sala.malla, ...sala.malla.children]) if (m === sala.malla || m.userData.logo) ((m as typeof sala.malla).material as Material).clippingPlanes = [plano];
}

/** Trae las piezas que bajan aparte, si alguien las lleva, antes de armar a nadie. Sin red, cada uno sale con las de la lista. */
export async function traerLasPiezas(caras: readonly (Clave | null)[]): Promise<void> {
  await traerLasDe(caras.filter((k) => k !== null).map((k) => elegirMuneco(k)));
}

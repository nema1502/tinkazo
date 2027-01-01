import type { InstancedMesh, Object3D } from "three";
import type { PiezaSuya } from "./camara-3d";

/**
 * El muñeco de alguien para verlo de cerca, con los logos cosidos en su ropa: van en una malla aparte, colgada de la de todos, y cada una dice de quién es
 * cada logo (`gente/ropero-logos.ts`). Los de una persona van seguidos.
 */
export function conSuRopa(gente: { readonly malla: Object3D; recortar(i: number): () => void }, i: number): PiezaSuya[] {
  const logos = gente.malla.children.flatMap((m): PiezaSuya[] => {
    const deQuien = m.userData.logo as readonly number[] | undefined, desde = deQuien?.indexOf(i) ?? -1;
    return desde < 0 ? [] : [{ de: m as InstancedMesh, desde, cuantas: deQuien!.lastIndexOf(i) - desde + 1 }];
  });
  return [{ malla: gente.malla, recortar: () => gente.recortar(i) }, ...logos];
}

import type { BufferGeometry, InstancedMesh, Mesh } from "three";
import type { PiezaSuya } from "./camara-3d";

/**
 * El muñeco de alguien para verlo de cerca, con los logos cosidos en su ropa: van en una malla aparte, colgada de la de todos, y cada una dice de quién es
 * cada logo (`gente/ropero-logos.ts`). Los de una persona van seguidos.
 */
export function conSuRopa({ malla, tramos }: { readonly malla: Mesh<BufferGeometry>; readonly tramos: readonly number[] }, i: number): PiezaSuya[] {
  const logos = malla.children.flatMap((m): PiezaSuya[] => {
    const deQuien = m.userData.logo as readonly number[] | undefined, desde = deQuien?.indexOf(i) ?? -1;
    return desde < 0 ? [] : [{ de: m as InstancedMesh, desde, cuantas: deQuien!.lastIndexOf(i) - desde + 1 }];
  });
  // Solo sus triángulos, sin volver a subir nada a la placa: se puede hacer en cada cuadro.
  const recortar = (): (() => void) => {
    const desde = tramos[i] ?? 0;
    malla.geometry.setDrawRange(desde, (tramos[i + 1] ?? desde) - desde);
    return () => malla.geometry.setDrawRange(0, tramos[tramos.length - 1] ?? 0);
  };
  return [{ malla, recortar }, ...logos];
}

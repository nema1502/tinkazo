/**
 * Lo que el registro de equipos y su pantalla del stand le dejan hacer a su cara nueva (`src/ui/equipos-vestida.ts`), sin conocerla: sin la
 * bandera del mundo nadie pone nada y los dos salen tal como los dibujan `src/ui/equipos-sala.ts` y `src/ui/pantalla-stand.ts`. La cara
 * agrega dibujos, siempre escondidos para el lector de pantalla, y marca cuál de los botones va en color: qué dicen, cuáles hay y qué hace
 * cada uno lo sigue decidiendo el registro.
 */
import type { Equipo } from "./modelo";

export interface CaraDelRegistro {
  /** El registro recién pintado, con todos los equipos en orden. Pasa con cada cambio. `enMarcha`: el botón que todavía está haciendo lo suyo. */
  panel(raiz: HTMLElement, equipos: readonly Equipo[], enMarcha?: "eq-dar" | "eq-lista" | "eq-revisar" | null): void;
  /** La tarjeta de un equipo en la pantalla del stand: solo guarda el lugar de su gente, porque con ella se mide cuántas entran. */
  tarjeta(li: HTMLElement, equipo: Equipo | undefined): void;
  /** La página que quedó a la vista, ya medida: cada lugar guardado se llena con los suyos. */
  pagina(capa: HTMLElement, equipos: readonly Equipo[]): void;
}

let cara: CaraDelRegistro | null = null;
let alLlegar: (() => void) | null = null;

export const caraDelRegistro = (): CaraDelRegistro | null => cara;

/** El registro no espera a su cara para funcionar: si llega después, se pinta de nuevo con ella. */
export function alLlegarLaCara(f: () => void): void {
  alLlegar = f;
}

export function ponerCaraDelRegistro(nueva: CaraDelRegistro | null): void {
  cara = nueva;
  if (nueva) alLlegar?.();
}

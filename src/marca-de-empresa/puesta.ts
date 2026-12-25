import type { Logo } from "../logo";

/**
 * Lo que las pantallas del sorteo le preguntan a Tu marca, sin traerla: si hay una puesta y qué logo va sobre lo oscuro. `marca.ts` contesta
 * cuando ya bajó (`traer.ts`), y mientras tanto es un sorteo común. No importa nada: lo que se sume acá baja con la herramienta.
 */
export const CLAVE_DE_LA_MARCA = "tinkazo.marca.v1";
/** El aviso de la página cuando se abre la ventana Detalles del mundo (`ui/mundo/mundo.ts`). */
export const SE_ABRIO_DETALLES = "tinkazo:detalles";

interface LaMarca {
  /** Si se está sorteando con una marca. */
  puesta(): boolean;
  sobreLoOscuro(huella: string | undefined, deSiempre: Logo | null): Logo | null;
}
let marca: LaMarca | null = null;
const oyentes = new Set<() => void>();
/** La pone `marca.ts` apenas baja. */
export function conectarLaMarca(m: LaMarca): void {
  marca = m;
}
/** Avisa cada vez que cambia la marca, o si se sortea con ella. Devuelve con qué dejar de oír. */
export function alCambiarLaMarca(fn: () => void): () => void {
  oyentes.add(fn);
  return () => void oyentes.delete(fn);
}
export function avisarDeLaMarca(): void {
  for (const fn of [...oyentes]) fn();
}

let tambien = (): boolean => false;
/** Cuándo se ofrece el logo sin una marca puesta: lo dice `traer.ts`. */
export const ofrecerTambien = (si: () => boolean): void => void (tambien = si);
/** Si la herramienta puede ofrecer el logo: con una marca puesta, o con el logo de prueba de los auditores (`?logo=prueba`). */
export const conLogoALaMano = (): boolean => (typeof location !== "undefined" && new URLSearchParams(location.search).get("logo") === "prueba") || marca?.puesta() === true || tambien();
/** El logo que va sobre lo oscuro, si la marca tiene uno para eso. */
export const logoSobreLoOscuro = (huella: string | undefined, deSiempre: Logo | null): Logo | null => (marca ? marca.sobreLoOscuro(huella, deSiempre) : deSiempre);

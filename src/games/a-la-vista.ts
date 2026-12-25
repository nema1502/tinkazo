import { auditaCon } from "../state";

/**
 * Lo que un juego en 3D acaba de dibujar, para el auditor que mide si se ve quién va adelante
 * (`scripts/audit-comprension.mjs`): la vista, que dice dónde cayó cada persona en la pantalla, y lo último que recibió
 * para dibujar. No es el plan: es lo que hay a la vista. Solo con `?auditar=comprension`. Sin eso no deja nada.
 */
export function dejarALaVista(loQueSeVe: () => { vista: unknown; entrada: unknown }): void {
  if (auditaCon("comprension")) (window as unknown as { __aLaVista: typeof loQueSeVe }).__aLaVista = loQueSeVe;
}

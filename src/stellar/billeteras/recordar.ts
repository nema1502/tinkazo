import { billeteraFor } from "../session-store";

/**
 * Con qué billetera propia se entró, y su dirección pública, para volver sola al recargar. Lo lee `session-store.ts`, que viaja con todas las
 * páginas. Escribirlo es solo de la herramienta, y por eso vive aparte.
 */
export function saveBilletera(nombre: string, cuenta: string, red: string): void {
  try {
    localStorage.setItem(billeteraFor(red), `${nombre} ${cuenta}`);
  } catch {
    /* sin almacenamiento, al recargar se entra de nuevo */
  }
}

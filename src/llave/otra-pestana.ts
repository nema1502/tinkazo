/**
 * Esperar a que otra pestaña termine de sellar con una cuenta de este aparato, para olvidarla recién ahí si el servicio la dio por
 * perdida (#663). Mira lo que esa pestaña deja en el almacén (`otraPestanaSellaHasta`): vuelve a mirar apenas cambia y, si la otra se
 * cerró o se durmió, cuando eso vence. Al terminar suelta todo lo que escuchaba y avisa una sola vez.
 */
import { claveDeLaMarca, claveDelPendiente, otraPestanaSellaHasta } from "./sin-resolver";

export interface EsperaALaOtraPestana {
  red: string;
  cuentas: readonly string[];
  almacen: () => { getItem(clave: string): string | null } | null;
  miPestana: string | null;
  ahora?: () => number;
}

/** Un margen después de que vence lo de la otra pestaña, para no volver a mirar justo antes. */
const MARGEN_MS = 50;

export function cuandoTermineLaOtraPestana(e: EsperaALaOtraPestana, hacer: () => void): void {
  const ahora = e.ahora ?? Date.now;
  const conVentana = typeof window !== "undefined" && typeof window.addEventListener === "function";
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const mirar = (): void => {
    clearTimeout(reloj);
    const hasta = otraPestanaSellaHasta(e.red, e.cuentas, ahora(), e.almacen(), e.miPestana);
    if (hasta !== null) {
      reloj = setTimeout(mirar, Math.max(0, hasta - ahora()) + MARGEN_MS);
      return;
    }
    if (conVentana) window.removeEventListener("storage", alCambiar);
    hacer();
  };
  /** El aviso del navegador llega solo por lo que escriben las otras pestañas. Sin clave, se borró todo. */
  function alCambiar(ev: StorageEvent): void {
    if (ev.key === null || ev.key === claveDeLaMarca(e.red) || ev.key === claveDelPendiente(e.red)) mirar();
  }
  if (conVentana) window.addEventListener("storage", alCambiar);
  mirar();
}

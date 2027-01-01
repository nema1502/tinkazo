/**
 * Lo que se abrió con la huella en una página de lectura, para la herramienta que se abre enseguida (#557). Queda en la pestaña, vale un
 * minuto y se borra al leerlo.
 */
import { leerEntradaConHuella } from "./contrato";
import type { EntroConHuella } from "./pedir";

const CLAVE = "tinkazo.ingreso.huella-paso";
const VIVE_MS = 60_000;

export function dejarElPaso(e: EntroConHuella): boolean {
  try {
    sessionStorage.setItem(CLAVE, JSON.stringify({ cuando: Date.now(), e }));
    return true;
  } catch {
    return false;
  }
}

export function tomarElPaso(): EntroConHuella | null {
  try {
    const x = JSON.parse(sessionStorage.getItem(CLAVE) ?? "null") as { cuando: number; e: EntroConHuella } | null;
    sessionStorage.removeItem(CLAVE);
    const entrada = leerEntradaConHuella(x?.e);
    const hace = Date.now() - Number(x?.cuando);
    return x && entrada && hace >= 0 && hace < VIVE_MS ? { ...entrada, tipo: "entro", respuesta: x.e.respuesta } : null;
  } catch {
    return null;
  }
}

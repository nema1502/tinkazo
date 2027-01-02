/**
 * Lo que se abrió con la huella en una página de lectura, para la herramienta que se abre enseguida (#557). Queda en la pestaña, vale un
 * minuto y se borra al leerlo. Si no abrió, lo mismo con lo que hay que decir en la ventana de entrar.
 */
import { leerEntradaConHuella } from "./contrato";
import type { CartelDeLaHuella, EntroConHuella } from "./pedir";

const CLAVE = "tinkazo.ingreso.huella-paso";
const CLAVE_DEL_CARTEL = "tinkazo.ingreso.huella-cartel";
const CARTELES: Readonly<Record<CartelDeLaHuella, true>> = { huellaNoSalio: true, huellaNoSalioOtra: true, huellaSacada: true, huellaFaltaGoogle: true };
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

export function dejarElCartel(cartel: CartelDeLaHuella): void {
  try {
    sessionStorage.setItem(CLAVE_DEL_CARTEL, `${cartel} ${Date.now()}`);
  } catch {
    /* sin almacén, la ventana se abre sin decirlo */
  }
}

export function tomarElCartel(): CartelDeLaHuella | null {
  try {
    const [cartel = "", cuando = ""] = (sessionStorage.getItem(CLAVE_DEL_CARTEL) ?? "").split(" ");
    sessionStorage.removeItem(CLAVE_DEL_CARTEL);
    const hace = Date.now() - Number(cuando);
    return Object.keys(CARTELES).includes(cartel) && hace >= 0 && hace < VIVE_MS ? (cartel as CartelDeLaHuella) : null;
  } catch {
    return null;
  }
}

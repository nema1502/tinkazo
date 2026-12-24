import { huellaLogo } from "../../logo";
import type { LogoDelFormulario, TipoDeLogo } from "./estado";

/**
 * El logo de verdad detrás del que lleva la campaña. Uno claro viaja sobre su placa de noche, y uno pesado, achicado: el editor y Tu marca
 * siguen con el que se puso. Queda al lado del formulario, atado al logo que se ve: con otro puesto, lo guardado no dice nada.
 */
export const CLAVE_DEL_SUELTO = "tinkazo.crear-campana.logo";
/** Los de la herramienta de antes pesaban un poco más que los de una campaña. */
const MAXIMO = 200_000;
const TIPOS: readonly TipoDeLogo[] = ["image/webp", "image/png", "image/jpeg"];

/** Un logo guardado en este navegador, o null si no lo es. */
export function comoLogo(x: unknown): LogoDelFormulario | null {
  if (typeof x !== "object" || x === null) return null;
  const { tipo, datos } = x as Record<string, unknown>, suyo = TIPOS.find((t) => t === tipo);
  return suyo && typeof datos === "string" && datos.length <= MAXIMO && /^[A-Za-z0-9+/]+={0,2}$/u.test(datos) ? { tipo: suyo, datos } : null;
}
const huella = (l: LogoDelFormulario): string => huellaLogo({ t: "image/png", b: l.datos });

export function guardarElSuelto(almacen: Storage | null, puesto: LogoDelFormulario | null, suelto: LogoDelFormulario | null): void {
  try {
    if (puesto && suelto && puesto.datos !== suelto.datos) almacen?.setItem(CLAVE_DEL_SUELTO, JSON.stringify({ de: huella(puesto), logo: suelto }));
    else almacen?.removeItem(CLAVE_DEL_SUELTO);
  } catch {
    /* sin lugar, el editor abre el que se ve */
  }
}
export function leerElSuelto(almacen: Storage | null, puesto: LogoDelFormulario): LogoDelFormulario | null {
  try {
    const x = JSON.parse(almacen?.getItem(CLAVE_DEL_SUELTO) ?? "null") as { de?: unknown; logo?: unknown } | null;
    return x?.de === huella(puesto) ? comoLogo(x.logo) : null;
  } catch {
    return null;
  }
}

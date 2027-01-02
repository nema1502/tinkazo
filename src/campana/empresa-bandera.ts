/**
 * La bandera de la empresa que organiza con su cuenta de Tinkazo (#557). Aparte y sin traer nada, así también la pregunta el armador, que no
 * lleva el ingreso propio.
 *
 * `VITE_EMPRESA_PROPIA` tiene tres valores: sin definir (apagada, y todo queda igual), `piloto` (solo el navegador que abrió el sitio con
 * `?piloto=empresa`, hasta que lo abra con `?piloto=no`) y `1` (todos). Quien la pregunta lo hace también detrás de la
 * variable escrita entera en su propio archivo: es lo que deja al armado borrar todo con la bandera apagada.
 */
export const CLAVE_DEL_PILOTO_DE_EMPRESA = "tinkazo.empresa.piloto";

interface Pestana {
  busqueda: string;
  almacen: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null;
}

function estaPestana(): Pestana {
  let almacen: Pestana["almacen"] = null;
  try {
    almacen = localStorage;
  } catch {
    /* sin almacén vale solo la dirección */
  }
  return { busqueda: typeof location === "undefined" ? "" : location.search, almacen };
}

/** Si vale en esta pestaña. Nunca lanza. */
export function empresaPropiaActiva(valor: unknown = import.meta.env.VITE_EMPRESA_PROPIA, p: Pestana = estaPestana()): boolean {
  if (valor === "1") return true;
  if (valor !== "piloto") return false;
  const pide = new URLSearchParams(p.busqueda).get("piloto");
  try {
    if (pide === "empresa") p.almacen?.setItem(CLAVE_DEL_PILOTO_DE_EMPRESA, "1");
    if (pide === "no") p.almacen?.removeItem(CLAVE_DEL_PILOTO_DE_EMPRESA);
    return pide === "empresa" || p.almacen?.getItem(CLAVE_DEL_PILOTO_DE_EMPRESA) === "1";
  } catch {
    return pide === "empresa";
  }
}

/** Este navegador entra al piloto: trajo el código de quien ya está. */
export function marcarElPiloto(): void {
  try {
    localStorage.setItem(CLAVE_DEL_PILOTO_DE_EMPRESA, "1");
  } catch {
    /* sin almacén: vale hasta recargar */
  }
}

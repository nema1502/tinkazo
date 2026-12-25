import { laCuentaDelProveedor } from "../ingreso/por-el-proveedor";
import { clavePersona, sesionPropia } from "../ingreso/sesion-propia";
import { network } from "../stellar/config";
import { personaQuePagaCon } from "./cuenta-que-paga";

/**
 * Las dos direcciones de una misma persona con el ingreso propio (#557): la de su sesión de Tinkazo (`tk:`) y la de la cuenta del
 * proveedor a la que siguió desde ella. Lo usan Mis sorteos, el sorteo que espera al volver y el evento de ahora (#854).
 *
 * Todo va adentro del literal de la bandera: afuera, el ingreso propio viajaría en un armado sin ella.
 */

/**
 * La clave de la sesión propia de la persona, si `cuenta` es la del proveedor a la que siguió desde ella (`por-el-proveedor.ts`), o null.
 * Lo mismo con la cuenta que se retomó para pagar un premio (`cuenta-que-paga.ts`, issue #663), que no deja esa marca, mientras la
 * sesión guardada siga siendo la de quien paga.
 */
export function laPropiaDe(cuenta: string): string | null {
  if (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") {
    if (cuenta.startsWith("tk:")) return null;
    const red = network.name === "mainnet" ? "mainnet" : "testnet";
    const paga = personaQuePagaCon(cuenta);
    const propia = paga !== null || laCuentaDelProveedor(red) === cuenta ? sesionPropia(red, Date.now(), undefined, false) : null;
    const persona = propia ? clavePersona(propia) : null;
    return paga === null || paga === persona ? persona : null;
  }
  return null;
}

/** La otra dirección de la misma persona, desde cualquiera de las dos, o null. */
export function laOtraDe(cuenta: string): string | null {
  if (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") {
    if (!cuenta.startsWith("tk:")) return laPropiaDe(cuenta);
    const delProveedor = laCuentaDelProveedor(network.name === "mainnet" ? "mainnet" : "testnet");
    return delProveedor !== null && laPropiaDe(delProveedor) === cuenta ? delProveedor : null;
  }
  return null;
}

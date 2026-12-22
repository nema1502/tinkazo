import { MAX_DEVICES } from "../../protocol/v3/constantes";
import { decodeAddress } from "../../protocol/v3/direccion";
import { network, type NetworkName } from "../config";

/**
 * Las otras cuentas que se anotan al abrir un evento v3 con `?aparatos=G...,G...`: las de los aparatos que también van a
 * poder sellar. Es para los ensayos, **solo en la red de prueba**: en la principal la lista está siempre vacía. No se
 * recuerda en la pestaña: vale mientras la dirección la trae.
 *
 * Lo que no es una dirección, lo repetido y la propia organizadora se dejan afuera, porque con cualquiera de esas el contrato
 * rechaza la apertura entera. Quedan a lo sumo las que admite el protocolo, las primeras.
 */
export function aparatosPedidos(
  organizadora: string | null,
  red: NetworkName = network.name,
  search: string = typeof location === "undefined" ? "" : location.search,
): string[] {
  if (red !== "testnet") return [];
  const cuentas = new Set<string>();
  for (const parte of (new URLSearchParams(search).get("aparatos") ?? "").split(",")) {
    const cuenta = parte.trim();
    if (cuenta !== organizadora && esDireccion(cuenta)) cuentas.add(cuenta);
  }
  return [...cuentas].slice(0, MAX_DEVICES);
}

function esDireccion(texto: string): boolean {
  try {
    decodeAddress(texto);
    return true;
  } catch {
    return false;
  }
}

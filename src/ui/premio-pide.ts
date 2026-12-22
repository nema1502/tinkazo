import { campanasActivo } from "../campana/bandera";
import { sinGrabar } from "../ensayo-modo";
import { type NetworkName, network } from "../stellar/config";
import { modoDeRampa } from "../stellar/cuenta-config";

/**
 * Si la entrada de quien ganó (`?premio=1`) abre su ventana en este sitio para un premio de esa red: con las campañas en el
 * build, en la red principal, fuera de la demo, del ensayo y del stand, y con la ventana del saldo prendida (`VITE_RAMPA`).
 * También la mira el mensaje de Avisarle (`pagar-premio.ts`), para no mandar a quien ganó a una ventana que no se abre.
 */
export function pideLaVentanaDelPremio(red: NetworkName = network.name): boolean {
  return campanasActivo() && red === "mainnet" && !sinGrabar() && modoDeRampa() !== "apagada";
}

/**
 * Esta página recibió la entrada de quien ganó (`?premio=1`) y puede atenderla (`pideLaVentanaDelPremio`). Es la única
 * condición: la usan quien arranca la entrada y el flujo de la cuenta (que no abre su paso solo mientras la dirección la
 * pide), así no quedan dos lecturas distintas de lo mismo. Sin DOM más que la dirección, y sin red.
 */
export function pideElPremioAqui(): boolean {
  if (!pideLaVentanaDelPremio()) return false;
  try {
    return new URLSearchParams(location.search).get("premio") === "1";
  } catch {
    return false;
  }
}

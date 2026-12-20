import type { TipoDeEvento } from "../../workers/cuenta/src/reglas";
import { pedirEvento } from "./cuenta-api";
import { urlDeCuenta } from "./cuenta-config";
import { loDeAntes } from "../ingreso/las-de-antes";

/**
 * Cuenta un hecho para las monedas (`primer_sorteo`, `comprobar`) sin frenar nada: si las monedas están apagadas o el
 * Worker no contesta, no pasa nada. El Worker decide si suma (una vez por cuenta, o hasta su tope): acá solo se avisa.
 */
export function acreditarEnSegundoPlano(cuenta: string, tipo: TipoDeEvento, ref?: string): void {
  // Con el ingreso propio (#557), quien entró con el Google de Tinkazo se nombra con su clave (`tk:`), que no es una cuenta: el servicio
  // de las monedas la rechazaría. Se acredita a su primera cuenta de antes, si la tiene (una sola: el servicio suma una vez por cuenta).
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && cuenta.startsWith("tk:")) {
    const deAntes = loDeAntes(cuenta).cuentas[0];
    if (!deAntes) return;
    cuenta = deAntes;
  }
  const base = urlDeCuenta();
  if (!base) return;
  void pedirEvento(base, cuenta, tipo, ref);
}

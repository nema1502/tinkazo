import { porElProveedor } from "./ingreso/por-el-proveedor";
import { sesionPropia } from "./ingreso/sesion-propia";
import { ingresoPropioEn } from "./ingreso/tecla";
import type { NetworkName } from "./stellar/config";
import { hayCuentaGuardada } from "./stellar/cuenta-guardada";
import { leerMarcaPollar } from "./stellar/pollar-config";
import { loadSessionKind } from "./stellar/session-store";

function marcaDelProveedor(red: NetworkName): string | null {
  try {
    return leerMarcaPollar(localStorage, red);
  } catch {
    return null;
  }
}

/**
 * Si al llegar la herramienta va a retomar sola la cuenta guardada en este navegador: la portada dice "Retomando tu cuenta" solo ahí. Es
 * la regla de `initWalletUI` (`ui/wallet-ui.ts`), sin bajar nada. Con el ingreso propio, el Google del proveedor que quedó de antes no se
 * retoma: a esa persona le toca Entrar.
 */
export function vuelveSola(red: NetworkName): boolean {
  const guardada = hayCuentaGuardada(red);
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && ingresoPropioEn(red)) {
    if (sesionPropia(red, Date.now(), undefined, false) || (guardada && porElProveedor(red))) return true;
    const marca = marcaDelProveedor(red);
    if (marca !== null && marca !== "email") return ["guest", "freighter", "billetera"].includes(loadSessionKind(red) ?? "");
  }
  return guardada;
}

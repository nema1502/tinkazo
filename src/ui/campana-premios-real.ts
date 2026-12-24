/** Lo de verdad de los premios en la sala (`campana-premios.ts`): el servicio de la sala, la red y el correo de ayuda. */
import { cuentaDelPremioActiva } from "../campana/cuenta-del-premio";
import { abrirConCodigo, anotarPremio, apartarPremio, comprobarPremio, descartarCuenta, leerPremios, premioMandado, premioQueFallo, soltarPremio } from "../sala/campana-premios";
import { network } from "../stellar/config";
import type { PremiosEnSala } from "./campana-premios";
import { CORREO_DE_AYUDA } from "./campana-tus-real";

export function premiosEnSalaReal(): PremiosEnSala {
  return {
    soloDecide: !cuentaDelPremioActiva(),
    leer: (s, alSaber) => leerPremios(s, {}, alSaber),
    apartar: (s, puesto, p) => apartarPremio(s, puesto, p),
    anotar: (s, puesto, pago) => anotarPremio(s, puesto, pago),
    descartar: (s, puesto, cuenta) => descartarCuenta(s, puesto, cuenta),
    codigo: (s, codigo) => abrirConCodigo(s, codigo),
    mandado: (s, puesto, tx) => premioMandado(s, puesto, tx),
    soltar: (s, puesto, p) => soltarPremio(s, puesto, p),
    fallo: (s, puesto, tx) => premioQueFallo(s, puesto, tx),
    comprobar: (s, puesto, tx, confirma) => comprobarPremio(s, puesto, tx, {}, confirma),
    enLaRed: async (tx) => {
      const { estadoEnLaRed } = await import("../stellar/pago-portero");
      const e = await estadoEnLaRed(network.name, tx);
      return e === "entro" || e === "fallo" ? e : "duda";
    },
    ayuda: (asunto) => `mailto:${CORREO_DE_AYUDA}?subject=${encodeURIComponent(asunto)}`,
  };
}

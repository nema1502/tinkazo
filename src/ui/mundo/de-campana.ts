import { campanasActivo } from "../../campana/bandera";
import { hayCampanaActiva } from "../../campana/en-curso";
import { network } from "../../stellar/config";
import { hayBorrador } from "../campana-borrador-aqui";

/**
 * ¿Esta página es la de la campaña de una empresa? El panel baja aparte y llega después que la pantalla: hasta que está, lo dice la marca
 * que deja el arranque y, antes que ella, lo mismo que mira el arranque para montarlo (`campana-arranque.ts`). Ahí no vuelve solo el
 * sorteo que la pestaña tenía de antes: quedaría debajo del panel, con sus nombres, y la lista de la campaña no podría entrar.
 */
export function esDeUnaCampana(): boolean {
  if (document.documentElement.dataset.campana !== undefined || document.getElementById("cpo-panel")) return true;
  if (!campanasActivo()) return false;
  return new URLSearchParams(location.search).has("campana") || hayCampanaActiva() || (network.name === "mainnet" && hayBorrador());
}

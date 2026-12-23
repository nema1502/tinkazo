import { hablarDeEventos } from "../evento-textos";
import { comoCuentaElServicio } from "../stellar/alta-oferta";
import { network } from "../stellar/config";

/**
 * Las palabras (sorteos o eventos) de una cuenta que todavía no tiene ninguno: su cupo no dice cómo cuenta el servicio, así que sale de
 * los mismos precios que lee la página de Precios. Sin respuesta no cambia nada. `sigue` se mira al llegar la respuesta: si mientras
 * tanto se supo por la cuenta, manda la cuenta. Devuelve si cambió alguna palabra. Nunca lanza.
 */
export async function contarSegunPrecios(sigue: () => boolean = () => true): Promise<boolean> {
  if (network.name !== "mainnet") return false;
  try {
    const porEvento = await comoCuentaElServicio();
    return porEvento !== null && sigue() && hablarDeEventos(porEvento);
  } catch {
    return false;
  }
}

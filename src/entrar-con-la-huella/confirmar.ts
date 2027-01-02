/**
 * Lo que sigue a un Google que pidió la huella (#557). Después de cerrar todas las sesiones, cada llave pide Google una vez en su aparato, y el
 * servicio no sabe desde cuál se entró. Por eso la página le manda otra vez lo que esa llave acaba de firmar, junto con la sesión nueva: con las
 * dos, desde la próxima vez abre sola. No le pide nada a la persona.
 *
 * Lo firmado vale 5 minutos, y diez más solo para esto (`GRACIA_PARA_CONFIRMAR_MS` del servicio): elegir la cuenta de Google puede llevar un
 * rato. Se manda una sola vez. Nunca lanza: si no sale, la huella vuelve a pedir Google la próxima vez, y por eso el cartel no promete nada.
 */
import { configDelPortero } from "../stellar/patrocinio-config";
import { CAMINO_DE_LA_HUELLA, leerPedidoDeHuella } from "./contrato";

const TOPE_MS = 8_000;

export async function confirmarConLaSesion(firmado: string, sesion: string): Promise<void> {
  const corte = new AbortController();
  const reloj = setTimeout(() => corte.abort(), TOPE_MS);
  try {
    const pedido = leerPedidoDeHuella(JSON.parse(firmado));
    const { url } = configDelPortero();
    if (pedido && url !== null) await fetch(url + CAMINO_DE_LA_HUELLA, { method: "POST", body: JSON.stringify({ ...pedido, sesion }), credentials: "omit", cache: "no-store", signal: corte.signal });
  } catch {
    /* la próxima vez pide Google */
  } finally {
    clearTimeout(reloj);
  }
}

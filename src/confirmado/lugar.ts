/**
 * El lugar de verificar la cuenta en Tu cuenta (#849). Archivo chico: lo demás baja aparte. A quien el servicio no puede
 * reconocer (una billetera sola) no se le guarda ningún lugar.
 *
 * **La llave.** `VITE_IDENTIDAD`, y la prende solo el `1` exacto. Cada lugar que usa esta carpeta compara el literal
 * `import.meta.env.VITE_IDENTIDAD === "1"` escrito entero, que es lo que deja al armado borrar el resto: con cualquier otro valor nadie
 * dibuja nada, nadie pregunta nada y de acá no baja ni un byte (`peso.test.ts`). El servicio tiene la suya aparte. Si contesta como una
 * ruta que no existe, la pantalla se comporta como apagada.
 */
import { enPlenoMomento } from "../ingreso/resultado-cerrado";
import { marcasDe } from "./marcas";
import { quienEs, type Sesion } from "./pagina";
import { loUltimo, estaApagado } from "./seguir";

/** Lo que mide la tarjeta de quien todavía no lo hizo, o el botón de quien dijo Ahora no: su lugar queda guardado mientras se pregunta. */
const ALTO = 218, ALTO_CHICO = 56;

export function lugarDeConfirmado(sesion: Sesion, red: string | null): HTMLElement | null {
  const q = quienEs(sesion, red === "mainnet" ? "mainnet" : "testnet");
  // En pleno sorteo no se ofrece, y tampoco se guarda un hueco que después se cierra solo.
  if (!q || estaApagado(q.persona) || enPlenoMomento()) return null;
  const caja = document.createElement("div");
  caja.className = "cf-caja";
  if (!loUltimo(q.persona)) caja.style.minHeight = `${marcasDe(q.persona).ahoraNo ? ALTO_CHICO : ALTO}px`;
  // El literal va también acá: sin él, el armado apagado no la baja pero igual publica sus imágenes (`armado.test.ts`).
  if (import.meta.env.VITE_IDENTIDAD === "1") void import("./tarjeta").then((m) => m.montar(caja, q)).catch(() => caja.remove());
  return caja;
}

import type { Revision } from "./protocol/verificacion";
import { type ContratoOficial, contratosOficiales } from "./stellar/oficiales";

/**
 * La revisión de un sorteo guardado en Oficial que cuadra, para las pruebas que miran cómo se cuenta el resultado. De uno que no quedó
 * guardado no se nombra a nadie (`sin-guardar.ts`): ese no sirve de ejemplo de un sorteo común.
 */
export function revisionGuardada(nombres: readonly string[], ganadores: readonly number[], ronda = 7): Revision {
  const [contrato] = contratosOficiales("mainnet") as [ContratoOficial], huella = "00".repeat(32), firma = "ab", semilla = "cd", k = ganadores.length;
  const sello = { id: "1", organizer: `G${"A".repeat(55)}`, listHash: huella, count: nombres.length, numWinners: k, round: ronda, sealedAt: 1, meta: "", drawn: true };
  const resultado = { raffleId: "1", round: ronda, signature: firma, randomness: semilla, winners: [...ganadores], drawnAt: 2 };
  const registro = { wasm: contrato.wasmSha256, siguiente: 2, sello, resultado };
  return { veredicto: "verde", motivos: [], falta: null, ancla: { tipo: "oficial", contrato, id: "1" }, nombres: [...nombres], huella, ronda, firma, firmaOk: true, semilla, k, ganadores: [...ganadores], registro, fuente: "estado", historial: null };
}

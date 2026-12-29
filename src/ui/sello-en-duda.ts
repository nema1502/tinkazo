import { olvidarLosDeLaRonda } from "../llave/sin-resolver";
import { network } from "../stellar/config";
import type { Entry } from "./history";

/**
 * Un sello que se mandó y del que no se supo si entró queda anotado con su lista: al sellarla otra vez se retoma ese. Si después aparece
 * en la cadena y se sigue desde Mis sorteos, ya no hay nada que averiguar (#744). Sin olvidarlo, un sorteo nuevo con la misma gente
 * traería el viejo, con quienes ya ganaron. Solo el de esa ronda: otro de la misma lista sigue anotado.
 */
export async function olvidarElSelloEnDuda(fila: Pick<Entry, "id" | "organizer" | "listHash" | "round">, cuenta?: string): Promise<void> {
  // Sin número en la cadena todavía no se sabe si entró.
  if (fila.id === undefined) return;
  const seguro = await import("./sello-seguro"), contrato = network.contractId ?? "";
  for (const organizer of new Set([fila.organizer, ...(cuenta ? [cuenta] : [])])) {
    const suyo = { organizer, listHash: fila.listHash };
    if (seguro.leerPendiente(organizer, fila.listHash, network.name, contrato)?.intento.round === fila.round) seguro.guardarPendiente(null, network.name, contrato, "", suyo);
  }
  if (import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba") {
    olvidarLosDeLaRonda(network.name === "mainnet" ? "mainnet" : "testnet", fila.listHash, fila.round, localStorage);
  }
}

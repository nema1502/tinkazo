import { HUELLAS_DE_EJEMPLO } from "../../../src/ejemplo";
import { tieneCodigos } from "../../../src/forma-de-codigo";
import type { Proof } from "../../../src/protocol/proof";
import type { Revision } from "../../../src/protocol/verificacion";
import { sorteoQueDiceSer } from "../../../src/sorteo-que-dice-ser";
import { sealsDelHistorial, sealsOf } from "../../../src/stellar/seals";
import { inTime } from "../../sdk/src/deadline";

/**
 * Si con la misma lista se guardó otro sorteo. Es la única trampa conocida que un comprobante solo no muestra: repetir el sorteo hasta
 * que gane quien uno quiere y mostrar ese. Se busca igual que en la página del comprobante (`src/verify.ts`, `cargarSellos` y
 * `cargarSellosDelHistorial`): los de la misma cuenta, y los de otra que son de antes. Uno posterior de otra cuenta no dice nada, porque
 * una lista publicada la puede guardar cualquiera.
 */

/**
 * - `no`: no hay otro entre los que guarda el contrato.
 * - `yes`: hay otro.
 * - `not-first`: no se encontró otro, y lo que se guardó con la lista dice que no es el primer sorteo de este grupo. Manda sobre los
 *   demás, menos `not-looked`: si no se buscó, decir solo esto daría a entender que no apareció otro.
 * - `not-in-latest`: hay más sorteos de los que se leen, y entre los más nuevos no hay otro.
 * - `not-looked`: no se pudo mirar, o no hacía falta porque el resultado no es `valid`.
 * - `coded`: la lista tiene códigos en vez de nombres y no hay otro igual. Los códigos son nuevos en cada sorteo (docs/lista-con-codigos.md,
 *   sección 7): si esta gente estuvo en otro, así no se ve.
 * - `sample`: es la lista de ejemplo del sitio, que la guarda cualquiera que lo prueba.
 */
export type Repeated = "no" | "yes" | "not-first" | "not-in-latest" | "not-looked" | "coded" | "sample";

/** Cuánto se espera, en total. Son hasta once lecturas seguidas, y cada una ya tiene su plazo: esto es para que no quede mirando sin fin. */
const PATIENCE_MS = 60_000;

/** De un sorteo que coincide. Nunca lanza. */
export async function repeatedList(proof: Proof, r: Revision, patience = PATIENCE_MS): Promise<Repeated> {
  const found = await inTheContract(proof, r, patience);
  const saved = r.registro?.sello?.meta ?? (r.historial?.ok ? r.historial.sello.meta : "");
  return found === "yes" || found === "not-looked" || sorteoQueDiceSer(saved) === null ? found : "not-first";
}

async function inTheContract(proof: Proof, r: Revision, patience: number): Promise<Exclude<Repeated, "not-first">> {
  if (HUELLAS_DE_EJEMPLO.has(r.huella)) return "sample";
  const seal = r.registro?.sello;
  const past = r.fuente === "historial" && r.historial?.ok ? r.historial.sello : undefined;
  try {
    const found = await inTime(patience, undefined, async () => (past ? sealsDelHistorial(past, String(proof.net), false) : seal ? sealsOf(proof, seal, false) : null));
    if (!found) return "not-looked";
    const own = past ? found.suNumero : seal?.id;
    if (found.elsewhere?.length || found.raffles.some((x) => x.listHash === r.huella && x.id !== own)) return "yes";
    // El contrato lo tiene y en esta lectura no vino: tampoco se sabe qué más faltó.
    if (!found.truncated && !past && !found.raffles.some((x) => x.id === own)) return "not-looked";
    if (tieneCodigos(r.nombres)) return "coded";
    return found.truncated ? "not-in-latest" : "no";
  } catch {
    return "not-looked";
  }
}

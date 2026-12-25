import { ponerEtiquetas } from "../equipos/etiquetas";
import { canonicalList, listHash } from "../protocol/canonical";
import { bytesToHex } from "../protocol/quicknet";
import { listaBloqueada, parseNames, setList } from "./participants";

/**
 * Los nombres que una campaña borrada al salir (#845) dejó en el cuadro del sorteo de esta pestaña y en lo que se guarda para reponerlo.
 * No depende del panel: puede no estar, o estar en el otro modo. Una lista que no es de esa campaña no se toca.
 */

const BORRADOR = "tinkazo.borrador";
const huellaDe = (lineas: readonly string[]): string => bytesToHex(listHash([...lineas]));

/** La huella de la lista guardada para reponer, o `null`. */
function huellaDelBorrador(): string | null {
  try {
    const b = JSON.parse(sessionStorage.getItem(BORRADOR) ?? "null") as { texto?: unknown } | null;
    return typeof b?.texto === "string" ? huellaDe(canonicalList(b.texto)) : null;
  } catch {
    return null;
  }
}

/** `huellas`: las de las listas que esas campañas pasaron al cuadro. */
export function sacarDelCuadro(huellas: readonly string[]): void {
  if (huellas.length === 0) return;
  const guardada = huellaDelBorrador();
  if (guardada !== null && huellas.includes(guardada)) sessionStorage.removeItem(BORRADOR);
  // Hay páginas con la cuenta y sin el cuadro.
  if (document.getElementById("ta") === null || listaBloqueada() || !huellas.includes(huellaDe(parseNames()))) return;
  setList("");
  // Los nombres van aparte de la lista, que lleva solo una línea por persona.
  ponerEtiquetas(new Map());
}

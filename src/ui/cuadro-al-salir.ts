import { CLAVE_ETIQUETAS, ponerEtiquetas } from "../equipos/etiquetas";
import { canonicalList, listHash } from "../protocol/canonical";
import { bytesToHex } from "../protocol/quicknet";
import { listaBloqueada, setList } from "./participants";

/**
 * Los nombres que una campaña borrada al salir (#845) dejó en el cuadro del sorteo de esta pestaña y en lo que se guarda para reponerlo.
 * No depende del panel: puede no estar, o estar en el otro modo. Una lista que no es de esa campaña no se toca, y de una que se cambió a
 * mano queda lo que se sumó.
 */

const BORRADOR = "tinkazo.borrador";
const huellaDe = (lineas: readonly string[]): string => bytesToHex(listHash([...lineas]));

/** Las líneas con nombre que recuerda esta pestaña. Una campaña las pone todas, en el orden de su lista: su huella dice si son de ella. */
function lineasConNombre(): string[] {
  try {
    const x: unknown = JSON.parse(sessionStorage.getItem(CLAVE_ETIQUETAS) ?? "[]");
    return Array.isArray(x) ? x.map((par: unknown) => String(Array.isArray(par) ? par[0] : "")) : [];
  } catch {
    return [];
  }
}

/** `huellas`: las de las listas que esas campañas pasaron al cuadro. */
export function sacarDelCuadro(huellas: readonly string[]): void {
  // Con la lista trabada, lo que hay es de un sorteo que está a la vista.
  if (huellas.length === 0 || listaBloqueada()) return;
  const conNombre = lineasConNombre();
  const suyas = new Set(huellas.includes(huellaDe(conNombre)) ? conNombre : []);
  /** Lo que queda de ese texto sin las líneas de la campaña. */
  const sinLasSuyas = (texto: string): string => {
    if (huellas.includes(huellaDe(canonicalList(texto)))) return "";
    if (suyas.size === 0) return texto;
    return texto.split(/\r?\n/).filter((linea) => !suyas.has(canonicalList(linea)[0] ?? "")).join("\n");
  };
  limpiarElBorrador(sinLasSuyas);
  // Hay páginas con la cuenta y sin el cuadro.
  const hay = (document.getElementById("ta") as HTMLTextAreaElement | null)?.value ?? "";
  const queda = sinLasSuyas(hay);
  if (queda !== hay) setList(queda);
  // Los nombres van aparte de la lista, que lleva solo una línea por persona.
  if (suyas.size > 0 || queda !== hay) ponerEtiquetas(new Map());
}

/** Lo mismo con la lista guardada para reponer. Si no queda nada de ella, se va entera. */
function limpiarElBorrador(sinLasSuyas: (texto: string) => string): void {
  try {
    const b = JSON.parse(sessionStorage.getItem(BORRADOR) ?? "null") as { texto?: unknown } | null;
    if (typeof b?.texto !== "string") return;
    const texto = sinLasSuyas(b.texto);
    if (texto === b.texto) return;
    if (texto.trim() === "") sessionStorage.removeItem(BORRADOR);
    else sessionStorage.setItem(BORRADOR, JSON.stringify({ ...b, texto }));
  } catch {
    /* no se entiende o no se puede escribir: queda como estaba */
  }
}

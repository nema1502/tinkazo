import { MuyGrande, NavegadorViejo, descomprimir } from "../protocol/descomprimir";
import { TOPES, leerRecibo, type ReciboLeido } from "./recibo";

/**
 * El recibo que viene después del `#` de un enlace, comprimido como los comprobantes de la v2 (`encodeFragment` de
 * `src/protocol/proof.ts`, que es con lo que se escribe).
 *
 * Un texto de pocas letras puede ocupar cientos de megas al descomprimirse: `descomprimir` cuenta mientras descomprime, y al pasar el
 * tope corta.
 */

function deBase64Url(texto: string): Uint8Array<ArrayBuffer> {
  const letras = atob(texto.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(letras, (c) => c.charCodeAt(0));
}

/** Lee el recibo de un enlace. Nunca lanza: si no se pudo, dice por qué. `tope` son los bytes que puede ocupar ya descomprimido. */
export async function leerEnlace(fragmento: string, tope: number = TOPES.enlace): Promise<ReciboLeido> {
  const texto = fragmento.replace(/^#/, "");
  // Comprimido nunca ocupa más que abierto, y en base64 son cuatro letras cada tres bytes.
  if (texto.length > 1 + 4 * Math.ceil(tope / 3)) return { ok: false, porque: "muy-grande" };
  const forma = texto.slice(0, 1);
  if (forma !== "z" && forma !== "r") return { ok: false, porque: "no-es" };
  try {
    const cuerpo = deBase64Url(texto.slice(1));
    const json = forma === "z" ? await descomprimir(cuerpo, tope) : cuerpo;
    return leerRecibo(JSON.parse(new TextDecoder().decode(json)));
  } catch (e) {
    return { ok: false, porque: e instanceof MuyGrande ? "muy-grande" : e instanceof NavegadorViejo ? "navegador-viejo" : "no-es" };
  }
}

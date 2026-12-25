/**
 * De qué sorteo es el comprobante que manda el panel. La sala lee a las ganadoras del contrato, y el enlace de Cómo se eligió tiene que
 * ser el de ese mismo sorteo: el comprobante lleva adentro su red, su contrato y su número.
 *
 * El sitio manda siempre el enlace largo, con el comprobante en el fragmento (`proofUrl`, en `src/protocol/proof.ts`), a veces con el
 * modo del sorteo delante (`withMode`, en `src/modos/bandera.ts`). Solo se acepta esa forma exacta. Un enlace corto no se acepta: su
 * clave no llega nunca a un servidor, así que acá no se podría saber de qué sorteo es, y el sitio no manda ninguno.
 */
import { CAMINO_DEL_COMPROBANTE } from "../../../src/campana/camino-comprobante";

export interface DeQueSorteo {
  red: unknown;
  contrato: unknown;
  sorteo: unknown;
}

/** Lo más que puede ocupar un comprobante abierto. El enlace entra en 24.000 letras y su lista casi no se comprime. */
const TOPE_ABIERTO = 512 * 1024;

const bytesDe = (base64url: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(base64url.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

/** Descomprime hasta el tope. Lo que pasa de ahí no es un comprobante: se corta sin terminar de abrirlo. */
async function descomprimir(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const lector = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const partes: Uint8Array[] = [];
  let largo = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    largo += value.length;
    if (largo > TOPE_ABIERTO) {
      await lector.cancel();
      throw new Error("comprobante demasiado grande");
    }
    partes.push(value);
  }
  const todo = new Uint8Array(largo);
  let en = 0;
  for (const parte of partes) {
    todo.set(parte, en);
    en += parte.length;
  }
  return todo;
}

/** Lo que el enlace dice de su sorteo, o `null` si no es un comprobante con la forma exacta que arma el sitio. */
export async function deQueSorteoEs(camino: string): Promise<DeQueSorteo | null> {
  if (!CAMINO_DEL_COMPROBANTE.test(camino)) return null;
  const partes = /^[^?#]*(?:\?modo=[a-z]+)?#([rz])([A-Za-z0-9_-]+)$/u.exec(camino);
  if (!partes) return null;
  try {
    const bytes = bytesDe(partes[2] as string);
    const datos = JSON.parse(new TextDecoder().decode(partes[1] === "z" ? await descomprimir(bytes) : bytes)) as Record<string, unknown> | null;
    if (typeof datos !== "object" || datos === null || !Array.isArray(datos.names)) return null;
    return { red: datos.net, contrato: datos.contract, sorteo: datos.id };
  } catch {
    return null;
  }
}

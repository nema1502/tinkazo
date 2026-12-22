import { TOPES, leerRecibo, type ReciboLeido } from "./recibo";

/**
 * El recibo que viene después del `#` de un enlace, comprimido como los comprobantes de la v2 (`encodeFragment` de
 * `src/protocol/proof.ts`, que es con lo que se escribe).
 *
 * Se lee acá y no con la función de la v2 porque un texto de pocas letras puede ocupar cientos de megas al descomprimirse, y aquella
 * lo abre entero. Esta cuenta mientras descomprime, y al pasar el tope corta.
 */

class MuyGrande extends Error {}
class NavegadorViejo extends Error {}

/** De a cuántos bytes se descomprime. Cada uno puede dar hasta unos mil: con trozos grandes, el corte llegaría tarde. */
const TROZO = 1_024;

function deBase64Url(texto: string): Uint8Array<ArrayBuffer> {
  const letras = atob(texto.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(letras, (c) => c.charCodeAt(0));
}

async function descomprimir(bytes: Uint8Array<ArrayBuffer>, tope: number): Promise<Uint8Array> {
  let abrir: DecompressionStream;
  try {
    abrir = new DecompressionStream("deflate-raw");
  } catch {
    throw new NavegadorViejo();
  }
  let desde = 0;
  const deATrozos = new ReadableStream<Uint8Array<ArrayBuffer>>({
    pull(salida) {
      if (desde >= bytes.length) return salida.close();
      salida.enqueue(bytes.slice(desde, desde + TROZO));
      desde += TROZO;
    },
  });
  const lector = deATrozos.pipeThrough(abrir).getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.length;
    if (total > tope) {
      // Sin esperar: lo que falte cerrar no cambia la respuesta.
      lector.cancel().catch(() => undefined);
      throw new MuyGrande();
    }
    partes.push(value);
  }
  const todo = new Uint8Array(total);
  let en = 0;
  for (const p of partes) {
    todo.set(p, en);
    en += p.length;
  }
  return todo;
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

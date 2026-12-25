/**
 * Descomprime lo que viene después del `#` de un enlace (deflate-raw, como lo escribe `encodeFragment` de `proof.ts`) sin abrirlo entero:
 * un texto de pocas letras puede ocupar cientos de megas al descomprimirse. Cuenta mientras descomprime, y al pasar el tope corta. Lo usan
 * los comprobantes de la v2 (`decodeFragment`, #840) y los recibos de la v3 (`src/recibo-v3/enlace.ts`).
 */

export class MuyGrande extends Error {}
export class NavegadorViejo extends Error {}

/** De a cuántos bytes se descomprime. Cada uno puede dar hasta unos mil: con trozos grandes, el corte llegaría tarde. */
const TROZO = 1_024;

/** `tope` son los bytes que puede ocupar ya descomprimido. Pasado el tope lanza `MuyGrande`, y sin con qué descomprimir, `NavegadorViejo`. */
export async function descomprimir(bytes: Uint8Array<ArrayBuffer>, tope: number): Promise<Uint8Array> {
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

/**
 * Para las pruebas de las rutas: un pedido sin `Content-Length` cuyo cuerpo entrega pedazos de 1 KB, hasta 2 MB, y anota cuántos
 * bytes entregó y si lo cancelaron. Una ruta que lee con tope corta apenas pasa el suyo y cancela; una que lee todo se lleva los
 * 2 MB.
 */

/** Los bytes que entrega como mucho: mucho más que cualquier tope de las rutas. */
export const CUERPO_LARGO_MAXIMO = 2 * 1024 * 1024;

export interface CuerpoQueCuenta {
  request: Request;
  /** Los bytes que el cuerpo entregó hasta ahora. */
  entregados: () => number;
  /** Si quien leía canceló la lectura. */
  cancelado: () => boolean;
}

export function cuerpoQueCuenta(url: string, cabeceras: HeadersInit = {}, metodo = "POST"): CuerpoQueCuenta {
  const pedazo = new TextEncoder().encode("x".repeat(1024));
  let entregados = 0;
  let cancelado = false;
  const stream = new ReadableStream<Uint8Array>({
    pull(control) {
      if (entregados >= CUERPO_LARGO_MAXIMO) {
        control.close();
        return;
      }
      entregados += pedazo.byteLength;
      control.enqueue(pedazo);
    },
    cancel() {
      cancelado = true;
    },
  });
  const request = new Request(url, { method: metodo, headers: cabeceras, body: stream, duplex: "half" } as RequestInit);
  return { request, entregados: () => entregados, cancelado: () => cancelado };
}

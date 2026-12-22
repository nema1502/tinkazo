/**
 * Leer el cuerpo de un pedido sin creerle al largo declarado: se lee de a pedazos y se corta apenas lo leído pasa de `tope`
 * bytes, venga o no la cabecera `Content-Length`. null si pasó el tope o si la lectura falló. Los bytes que no son UTF-8
 * válido se reemplazan, como hacía `request.text()`, y el JSON o el XDR que no sirvan los rechaza quien llama con su motivo.
 * Sin Cloudflare, para que las rutas se prueben en Node.
 */
export async function leerCuerpoConTope(request: Request, tope: number): Promise<string | null> {
  if (!request.body) return "";
  const lector = request.body.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await lector.read();
      if (done) break;
      total += value.byteLength;
      if (total > tope) {
        await lector.cancel().catch(() => undefined);
        return null;
      }
      partes.push(value);
    }
  } catch {
    await lector.cancel().catch(() => undefined);
    return null;
  }
  const bytes = new Uint8Array(total);
  let desde = 0;
  for (const p of partes) {
    bytes.set(p, desde);
    desde += p.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
}

/** El largo declarado en `Content-Length`, o null si falta o no es un entero. Sirve para cortar antes de leer. */
export function largoDeclarado(request: Request): number | null {
  const crudo = request.headers.get("Content-Length");
  if (crudo === null || !/^\d{1,12}$/.test(crudo.trim())) return null;
  return Number(crudo.trim());
}

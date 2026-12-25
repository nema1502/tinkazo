/** Un navegador de hace unos años no abre un enlace comprimido, y eso no es culpa del enlace. */
export function sabeDescomprimir(): boolean {
  try {
    return new DecompressionStream("deflate-raw") !== null;
  } catch {
    return false;
  }
}

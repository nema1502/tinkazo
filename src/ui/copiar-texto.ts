/**
 * Copiar un texto al portapapeles, con el respaldo para los navegadores de una app (Instagram, Facebook y parecidos), que a
 * veces no tienen portapapeles. Lo usan el enlace con cupón (`cupon-enlace-entorno.ts`) y la ventana de entrar desde una
 * app (`wallet-ui.ts`) y la pantalla de compartir: es el mismo copiado, en un solo lugar. Devuelve si se copió. `donde` es el
 * diálogo abierto, si lo hay: lo que queda afuera de uno no se puede seleccionar.
 */
export async function copiarTexto(texto: string, donde: HTMLElement = document.body): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    // Sin portapapeles: se copia seleccionando un campo que no se ve.
    try {
      const campo = document.createElement("textarea");
      campo.value = texto;
      campo.setAttribute("readonly", "");
      campo.style.cssText = "position:fixed;top:0;left:0;opacity:0";
      donde.appendChild(campo);
      try {
        campo.select();
        return document.execCommand("copy");
      } finally {
        campo.remove();
      }
    } catch {
      return false;
    }
  }
}

/**
 * Copia en el acto, seleccionando un campo que no se ve. Sirve donde no hay portapapeles y también antes de abrir otra pestaña: con ella
 * delante el navegador ya no deja copiar. El foco vuelve a donde estaba.
 */
export function copiarYa(texto: string, donde: HTMLElement = document.body): boolean {
  const foco = document.activeElement, campo = document.createElement("textarea");
  campo.value = texto;
  campo.setAttribute("readonly", "");
  campo.style.cssText = "position:fixed;top:0;left:0;opacity:0";
  try {
    donde.appendChild(campo);
    campo.focus({ preventScroll: true });
    campo.select();
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    campo.remove();
    if (foco instanceof HTMLElement) foco.focus({ preventScroll: true });
  }
}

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
    return copiarYa(texto, donde);
  }
}

/**
 * Si no se pudo mandar ni copiar, el enlace queda a la vista, debajo de `despuesDe`, ya elegido para copiarlo a mano. `dice` es su nombre
 * para el lector de pantalla.
 */
export function dejarElegido(enlace: string, dice: string, despuesDe: Element): HTMLInputElement {
  const campo = document.createElement("input");
  campo.type = "text";
  campo.readOnly = true;
  campo.value = enlace;
  campo.setAttribute("aria-label", dice);
  despuesDe.after(campo);
  campo.focus();
  campo.select();
  return campo;
}

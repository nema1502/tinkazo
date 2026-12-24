/**
 * Alguien se asoma a saludar: adentro del micro se agacha, y sale por la ventanilla una copia suya, delante de la chapa y cortada al ras del
 * antepecho. Así nunca salta de atrás del marco a adelante, ni al salir ni al volver. Lo usan el viaje y la mesa con la lista sellada.
 */
export function asomar(gente: Element | null | undefined): void {
  const suya = gente?.querySelector(".fig"), donde = gente?.parentElement;
  if (!gente || !suya || !donde) return;
  const copia = suya.cloneNode(true), sale = document.createElement("div");
  // Un lienzo se copia vacío: se le vuelve a poner lo que tiene.
  if (suya instanceof HTMLCanvasElement) (copia as HTMLCanvasElement).getContext("2d")?.drawImage(suya, 0, 0);
  sale.className = "mi-asoma";
  // Es la misma persona: si su muñeco llega mientras saluda, cambian los dos.
  const de = gente.getAttribute("data-de");
  if (de) sale.setAttribute("data-de", de);
  sale.style.cssText = (gente as HTMLElement).style.cssText;
  sale.append(copia);
  gente.setAttribute("data-hola", "");
  donde.append(sale);
}

/** Vuelve a su asiento quien se había asomado. */
export function sentar(micro: Element): void {
  for (const a of micro.querySelectorAll(".mi-asoma")) a.remove();
  for (const p of micro.querySelectorAll("[data-hola]")) p.removeAttribute("data-hola");
}

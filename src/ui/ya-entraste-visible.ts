/**
 * Si la línea "Ya entraste. Sellá tu lista de N personas." (`#ya-entraste`) se ve de verdad. En la ficha queda para el lector
 * de pantalla: mostrada pero recortada a la vista. El anuncio de la entrada (`wallet-ui.ts`) se calla solo cuando la línea se
 * dibuja, para no decir dos veces lo mismo. Si está recortada, el aviso que se ve sale igual.
 */
export function yaEntrasteSeVe(linea: HTMLElement | null): boolean {
  return !!linea && linea.style.display !== "none" && !linea.classList.contains("sr-only");
}

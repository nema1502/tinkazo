import "./sombra.css";

/**
 * Mientras baja la imagen de alguien de muestra se ve su sombra, en su mismo lugar (`.s-viene`): con la conexión lenta el
 * premio no queda en el aire. Si no llega a bajar, queda la sombra.
 * Su hoja va aparte: solo la usan Crear campaña y Ganaron, y en `piezas.css` la bajaban todas las páginas.
 */
export function conSombra(donde: ParentNode): void {
  for (const img of donde.querySelectorAll<HTMLImageElement>(".s-alza > img.fig")) {
    const caja = img.parentElement;
    if (!caja || (img.complete && img.naturalWidth > 0)) continue;
    caja.classList.add("s-viene");
    img.addEventListener("load", () => caja.classList.remove("s-viene"), { once: true });
  }
}

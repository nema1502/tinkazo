/** Lo que se deja entre el logo y lo que tiene al lado. */
const AIRE = 16;

/** Hasta dónde llega lo que está escrito en el título, que en la página ocupa todo el ancho. */
function finDeLoEscrito(titulo: HTMLElement): number {
  let fin = 0;
  const renglon = document.createRange();
  for (const de of [titulo, ...titulo.children]) for (const que of de.childNodes) {
    if (que.nodeType !== Node.TEXT_NODE) continue;
    renglon.selectNodeContents(que);
    fin = Math.max(fin, renglon.getBoundingClientRect().right);
  }
  return fin;
}

/**
 * En un ejemplo con logo, con todos juntos: el aviso y el logo de quien organiza van arriba a la derecha, y debajo empieza la lista. Con el
 * aviso al lado del título, el logo quedaba debajo de él y encima de los primeros nombres. Si entra, va a la izquierda del aviso, en el
 * renglón del título, y no le saca lugar a nadie. Si no, el título llega hasta donde termina el logo, y la lista empieza después.
 * En un celular el logo tiene su propio renglón, y en una ventana bajita ya está acomodado: ahí no se toca (`show.css`).
 */
export function ponerElLogoConElAviso(c: { raiz: HTMLElement; pedirMedida: () => unknown; soltar: (() => void)[] }): void {
  const cual = (q: string): HTMLElement | null => c.raiz.querySelector<HTMLElement>(`:scope > ${q}`), logo = cual(".sg-logo"), aviso = cual(".sg-nota"), titulo = cual(".sg-titulo");
  if (!logo || !aviso || !titulo) return;
  /** Devuelve si algo cambió de lugar. */
  const acomodar = (): boolean => {
    const como = (): string => logo.style.cssText + titulo.style.cssText, antes = como();
    logo.style.cssText = titulo.style.cssText = "";
    if (innerWidth >= 700 && innerHeight > 520) {
      // Al costado del título, y no arriba de él.
      const alLado = aviso.offsetLeft > titulo.offsetLeft, fin = finDeLoEscrito(titulo) + AIRE;
      if (alLado && aviso.offsetLeft - AIRE - logo.offsetWidth >= fin) {
        Object.assign(logo.style, { top: `${aviso.offsetTop}px`, right: `${c.raiz.clientWidth - aviso.offsetLeft + AIRE}px`, marginRight: "0" });
      } else if (fin > logo.offsetLeft) {
        // Un título largo pasa al renglón de abajo antes de tocar el logo.
        titulo.style.paddingRight = `${titulo.offsetLeft + titulo.offsetWidth - logo.offsetLeft + AIRE}px`;
      }
      titulo.style.minHeight = `${Math.max(0, logo.offsetTop + logo.offsetHeight - titulo.offsetTop)}px`;
    }
    return como() !== antes;
  };
  acomodar();
  if (typeof ResizeObserver === "undefined") return;
  // La ventana, el idioma o la imagen del logo, que llega después: con otra medida, otra cuenta.
  const ojo = new ResizeObserver(() => {
    if (acomodar()) c.pedirMedida();
  });
  for (const e of [c.raiz, titulo, aviso, logo]) ojo.observe(e);
  c.soltar.push(() => ojo.disconnect());
}

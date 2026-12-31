import "./show-en-chico.css";

/**
 * El show sigue en un lugar de la página, en chico y vivo: es el mismo estadio, que no se frena ni se vuelve a armar. Los juegos se dibujan a
 * la medida de la ventana, así que se achica entero con `transform` y no se entera nadie. No se toca ni se lee: lo que se toca es su lugar.
 *
 * El teclado es de la página: lo que oye ella está en `document`, y lo que oye el show, en `window`, un paso después. Las teclas llegan
 * hasta la página y ahí se quedan.
 *
 * Devuelve cómo dejarlo como estaba.
 */
const soloLaPagina = (e: Event): void => e.stopPropagation();

export function ponerEnChico(estadio: HTMLElement, lugar: HTMLElement): () => void {
  const { body } = document;
  const acomodar = (): void => {
    if (!lugar.isConnected) return;
    lugar.style.setProperty("--vista", String(innerWidth / Math.max(1, innerHeight)));
    // Se mide desde donde cae sin moverlo: así da igual en qué parte de la página esté.
    Object.assign(estadio.style, { left: "0px", top: "0px", width: `${innerWidth}px`, height: `${innerHeight}px` });
    const { left, top, width } = lugar.getBoundingClientRect(), cae = estadio.getBoundingClientRect();
    estadio.style.setProperty("--chico", String(width / Math.max(1, innerWidth)));
    Object.assign(estadio.style, { left: `${left - cae.left}px`, top: `${top - cae.top}px` });
  };
  body.dataset.showChico = "1";
  document.addEventListener("keydown", soloLaPagina);
  estadio.setAttribute("inert", "");
  acomodar();
  const mira = typeof ResizeObserver === "function" ? new ResizeObserver(acomodar) : null;
  for (const e of [lugar, body]) mira?.observe(e);
  addEventListener("resize", acomodar);
  return () => {
    mira?.disconnect();
    removeEventListener("resize", acomodar);
    delete body.dataset.showChico;
    document.removeEventListener("keydown", soloLaPagina);
    estadio.removeAttribute("inert");
    for (const p of ["left", "top", "width", "height", "--chico"]) estadio.style.removeProperty(p);
  };
}

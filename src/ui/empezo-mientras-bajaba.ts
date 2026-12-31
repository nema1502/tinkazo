/**
 * Algo que la persona pidió y todavía baja (la ayuda): ¿el sorteo empezó en el medio? Entonces ya no se abre (docs/ux.md, principio 9). Se
 * compara con el momento del toque: quien la pide con la lista sellada, o con el resultado a la vista, la está pidiendo ahí. `enElMomento`
 * vale desde Sellar hasta la lista siguiente, y `hayShow` solo mientras hay un sorteo en marcha o un juego a la vista: sellado puede faltar el
 * show, y entre un premio y otro falta el que sigue.
 */
export function empezoMientrasBajaba(enElMomento: () => boolean, hayShow: () => boolean): () => boolean {
  const antes = enElMomento(), habiaShow = hayShow();
  return () => (!antes && enElMomento()) || (!habiaShow && hayShow());
}

/** El botón que se tocó se ve ocupado hasta que llega lo suyo: con la red lenta, sin eso el toque parecía perdido. */
export function ocupadoMientras(boton: HTMLElement | null, baja: Promise<unknown>): void {
  boton?.setAttribute("aria-busy", "true");
  void baja.finally(() => boton?.removeAttribute("aria-busy"));
}

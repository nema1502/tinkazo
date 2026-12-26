/**
 * Los saltos a otra página, en un solo lugar (#854): ir, reemplazar y volver a cargar. `saltos-de-pagina.test.ts` no deja que nadie llame
 * a `location` por su cuenta.
 *
 * Cada uno avisa antes de irse, y lo que queda por acomodar en el historial espera (`ui/lo-de-encima.ts`): volver un paso con la ida en
 * camino la cancela, y la persona se queda donde estaba. Le pasaba a quien cierra una ventana y navega en el mismo toque. En la compu y en
 * Android el navegador lo avisa solo (`beforeunload`), pero en el iPhone no.
 *
 * Volver un paso no está acá: en este sitio `history.back()` nunca sale de la página.
 */
let alIrse: (() => void) | null = null;

/** Quien cuida el historial de esta página. Con `null`, nadie. */
export const cuandoSeVa = (f: (() => void) | null): void => void (alIrse = f);

/** Cambiar solo lo que va después del `#`, o abrir el correo u otra aplicación, no es irse. */
function avisar(destino: string): void {
  if (!alIrse) return;
  const [pagina = "", ancla] = new URL(destino, location.href).href.split("#");
  if (pagina.startsWith("http") && (ancla === undefined || pagina !== location.href.split("#")[0])) alIrse();
}

export const irAPagina = (destino: string): void => {
  avisar(destino);
  location.assign(destino);
};

/** Sin dejar esta en el historial. */
export const reemplazarPagina = (destino: string): void => {
  avisar(destino);
  location.replace(destino);
};

export const recargarPagina = (): void => {
  alIrse?.();
  location.reload();
};

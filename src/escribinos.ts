/**
 * El enlace para escribirnos, copiado del pie, para las pantallas donde el pie no se ve (Crear campaña). Así la dirección y el asunto se
 * escriben una sola vez. Lleva su `data-i`: al cambiar de idioma cambia solo. Si el pie de la página no lo trae, no hay nada que copiar.
 */
export function escribinos(clase: string): HTMLElement[] {
  const suyo = document.querySelector<HTMLElement>('footer [data-i="navEscribinos"]')?.cloneNode(true) as HTMLElement | undefined;
  if (!suyo) return [];
  suyo.className = clase;
  return [suyo];
}

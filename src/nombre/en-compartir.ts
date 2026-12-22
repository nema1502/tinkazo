import { crearNombre } from "./campo";
import { anotado, direccion, nombreDe, seguir } from "./mio";
import type { Enlace } from "./red";

/** El nombre de un evento, en la pantalla de compartir (`ui/pantalla-compartir.ts`): los sorteos de esa noche, en una sola dirección. */
export interface NombreDelEvento {
  /** De qué evento es: su nombre, que es lo que lo distingue en Mis sorteos. */
  de: string;
  sugerido: string;
  enlace: Enlace;
}

/**
 * La dirección con nombre de ese evento, o null. El enlace de un evento lleva sus sorteos adentro, así que cada vez que se le suma uno es
 * otro: el nombre va con el de ahora antes de mandarlo.
 */
export async function direccionDelEvento(n: NombreDelEvento): Promise<string | null> {
  if (!anotado(n.de)) return null;
  if (!nombreDe(n.de, n.enlace.id)) await seguir(n.de, n.enlace);
  const m = nombreDe(n.de, n.enlace.id);
  return m ? direccion(m.dir) : null;
}

/** Pone el botón al final de la pantalla. `alCambiar` recibe la dirección que hay que mandar desde ahora, o null si no lleva nombre. */
export function ponerEnCompartir(lado: Element, n: NombreDelEvento, tx: (clave: string) => string, alCambiar: (url: string | null) => void): () => void {
  const c = crearNombre({ de: n.de, tx, enlace: async () => n.enlace, id: () => n.enlace.id, sugerido: () => n.sugerido, alCambiar: () => alCambiar(c.url()) });
  lado.append(c.el);
  return c.quitar;
}

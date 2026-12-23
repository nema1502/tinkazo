import { crearNombre } from "./campo";
import { type Mio, anotado, direccion, llevarSinFalta, nombreDe } from "./mio";
import type { SorteoDelEvento } from "../protocol/evento";
import type { Enlace } from "./red";

/** El nombre de un evento, en la pantalla de compartir (`ui/pantalla-compartir.ts`): los sorteos de esa noche, en una sola dirección. */
export interface NombreDelEvento {
  /** De qué evento es: su nombre, que es lo que lo distingue en Mis sorteos. */
  de: string;
  sugerido: string;
  /** Con sus `sorteos`: dos eventos se pueden llamar igual. */
  enlace: Enlace;
}

/** Cuál es cada sorteo, para comparar dos enlaces de un evento: su ronda, cuándo se selló y cuánta gente tenía. */
export const cualEs = (s: SorteoDelEvento): string => `${s.round}.${s.sealedAt ?? 0}.${s.names.length}`;

/**
 * El enlace de un evento lleva sus sorteos adentro, así que cada vez que se le suma uno es otro. Si trae todos los que ya abría el nombre,
 * es el mismo evento y el nombre sirve. Con menos, o con otros, quien lo tiene mandado abriría otra cosa: eso se pregunta.
 */
const esElMismo = (n: NombreDelEvento) => (m: Mio): boolean => {
  const ahora = new Set(n.enlace.sorteos);
  return !!m.sorteos?.length && m.sorteos.every((x) => ahora.has(x));
};

/** La dirección con nombre de ese evento, o null. No le pide nada a nadie y no cambia a dónde lleva: mirar no es mandar. */
export function direccionDelEvento(n: NombreDelEvento): string | null {
  const m = anotado(n.de);
  return m && (nombreDe(n.de, n.enlace.id) || esElMismo(n)(m)) ? direccion(m.dir) : null;
}

/** Se está mandando: si el evento creció, la dirección pasa a abrir el de ahora. No hace esperar al toque. */
export function alMandarElEvento(n: NombreDelEvento): void {
  if (direccionDelEvento(n) && !nombreDe(n.de, n.enlace.id)) void llevarSinFalta(n.de, n.enlace);
}

/** Pone el botón al final de la pantalla. `alCambiar` recibe la dirección que hay que mandar desde ahora, o null si no lleva nombre. */
export function ponerEnCompartir(lado: Element, n: NombreDelEvento, tx: (clave: string) => string, alCambiar: (url: string | null) => void): () => void {
  const c = crearNombre({ de: n.de, tx, enlace: async () => n.enlace, id: () => n.enlace.id, sugerido: () => n.sugerido, sirve: esElMismo(n), alCambiar: () => alCambiar(c.url()) });
  lado.append(c.el);
  return c.quitar;
}

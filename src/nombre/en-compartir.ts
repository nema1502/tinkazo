import { crearNombre } from "./campo";
import { esClaveDeEvento } from "./de-evento";
import { type Mio, anotado, direccion, elQueCumple, llevarSinFalta, mudar, nombreDe, seguir } from "./mio";
import type { SorteoDelEvento } from "../protocol/evento";
import type { Enlace } from "./red";

/** El nombre de un evento, en la pantalla de compartir (`ui/pantalla-compartir.ts`): los sorteos de esa noche, en una sola dirección. */
export interface NombreDelEvento {
  /** De qué evento es: el suyo de Mis sorteos (`de-evento.ts`), o el nombre si son los sorteos de un día, que no tienen evento. */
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

/**
 * Hasta el 24 de diciembre de 2026 la dirección quedaba anotada con el nombre del evento, y dos que se llamaban igual la compartían. La que
 * abre los sorteos de este pasa a ser la suya.
 */
export function heredar(n: NombreDelEvento): void {
  if (!esClaveDeEvento(n.de) || anotado(n.de)) return;
  const antes = elQueCumple((de, m) => de.startsWith("evento:") && !esClaveDeEvento(de) && esElMismo(n)(m));
  if (antes !== null) mudar(antes, n.de);
}

/** Lo que vale que el servicio haya dicho que el nombre es suyo. Pasado esto, se pregunta otra vez antes de mandarlo. */
const VALE_MS = 60 * 60_000;

/**
 * La dirección con nombre que se puede mandar ya: lleva a este enlace, con todos sus sorteos, y el servicio lo dijo hace poco. Si no, null, y
 * va el enlace corto, que siempre abre lo que se está compartiendo. Un nombre vencido puede ser de otra persona.
 */
export function direccionDelEvento(n: NombreDelEvento): string | null {
  const m = nombreDe(n.de, n.enlace.id);
  return m && Math.abs(Date.now() - m.t) < VALE_MS ? direccion(m.dir) : null;
}

/**
 * Se está mandando: si el evento creció, la dirección pasa a abrir el de ahora. No hace esperar al toque, así que lo que sale en este
 * mensaje es el enlace corto. Mirar no es mandar: abrir la pantalla no cambia adónde lleva.
 */
export function alMandarElEvento(n: NombreDelEvento): void {
  const m = anotado(n.de);
  if (m && !direccionDelEvento(n) && (m.enlace === n.enlace.id || esElMismo(n)(m))) void llevarSinFalta(n.de, n.enlace);
}

/** Pone el botón al final de la pantalla. `alCambiar` recibe la dirección que hay que mandar desde ahora, o null si no lleva nombre. */
export function ponerEnCompartir(lado: Element, n: NombreDelEvento, tx: (clave: string) => string, alCambiar: (url: string | null) => void): () => void {
  const c = crearNombre({
    de: n.de,
    tx,
    enlace: async () => n.enlace,
    id: () => n.enlace.id,
    sugerido: () => n.sugerido,
    sabe: tx("nomSabeEvento"),
    sirve: esElMismo(n),
    // El evento creció y la dirección todavía abre el de antes: no se invita a entrar por ahí hasta que lleve a este.
    hasta: (m) => (m.enlace === n.enlace.id ? "" : null),
    atrasado: { dice: "nomAtrasado", boton: "nomAlDia", listo: "nomQuedoAlDia" },
    renovar: async () => (await seguir(n.de, n.enlace)) === "listo",
    alCambiar: () => alCambiar(direccionDelEvento(n)),
  });
  lado.append(c.el);
  // El que ya lleva a este enlace se confirma al abrir, sin hacer esperar: en cuanto el servicio contesta, el mensaje pasa a llevarlo.
  if (nombreDe(n.de, n.enlace.id) && !direccionDelEvento(n)) void seguir(n.de, n.enlace);
  return c.quitar;
}

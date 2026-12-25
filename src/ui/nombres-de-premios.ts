import { enteros, leerListaCorta } from "./lugares-de-meta";

/**
 * De qué sorteo son los nombres enteros de unos premios (docs/premios.md). Dos sorteos pueden llevar el mismo texto corto con otros
 * nombres, por ejemplo uno sellado en otro aparato: por eso van con su sorteo, en su fila de Mis sorteos (`Entry.premios`), y se borran con
 * ella. Mientras se sella todavía no hay fila: quedan en la pestaña, con la huella de su lista, y se van con ella.
 *
 * `enteros` se arma de ahí. Un texto que en Mis sorteos lleva también un sorteo sin sus nombres, o con otros, se lee como se selló.
 */

/** Lo que se está sellando en esta pestaña: el texto, sus premios y la huella de la lista. */
export const CLAVE_POR_SELLAR = "tinkazo.premios-por-sellar";

const sonTextos = (x: unknown): x is string[] => Array.isArray(x) && x.every((p) => typeof p === "string");

function porSellar(): [meta: string, premios: string[], huella: string] | null {
  try {
    const x = JSON.parse(sessionStorage.getItem(CLAVE_POR_SELLAR) ?? "null") as unknown[] | null;
    return x && typeof x[0] === "string" && sonTextos(x[1]) && typeof x[2] === "string" ? [x[0], x[1], x[2]] : null;
  } catch {
    return null;
  }
}

function sacarLosPorSellar(): void {
  try {
    sessionStorage.removeItem(CLAVE_POR_SELLAR);
  } catch {
    /* sin almacenamiento no había nada guardado */
  }
}

/** Los premios de cada texto corto de Mis sorteos, en los dos modos. Null si no se sabe de cuál de sus sorteos son. */
function delHistorial(): Map<string, string[] | null> {
  const van = new Map<string, string[] | null>();
  for (const red of ["testnet", "mainnet"]) {
    try {
      const crudo = localStorage.getItem(`tinkazo.history.${red}`) ?? "";
      // El historial puede ser largo, y casi ninguno trae una lista corta.
      if (!/ (?:en orden|in order): /.test(crudo)) continue;
      for (const e of JSON.parse(crudo) as ({ prize?: unknown; premios?: unknown } | null)[]) {
        if (typeof e?.prize !== "string" || !leerListaCorta(e.prize)) continue;
        const suyos = sonTextos(e.premios) ? e.premios : null;
        van.set(e.prize, van.has(e.prize) && JSON.stringify(van.get(e.prize)) !== JSON.stringify(suyos) ? null : suyos);
      }
    } catch {
      /* con datos rotos, se ve lo sellado */
    }
  }
  return van;
}

/** Pone al día `enteros` con lo que hay en Mis sorteos. */
export function ponerLosDelHistorial(): void {
  for (const [meta, suyos] of delHistorial()) enteros.set(meta, suyos);
}

/** Al abrir la página: los de Mis sorteos y los del sello que quedó en camino. */
export function leerEnteros(): void {
  ponerLosDelHistorial();
  const p = porSellar();
  if (p && !enteros.has(p[0])) enteros.set(p[0], p[1]);
}

/** Ese texto se está por sellar con esta lista. */
export function anotarPorSellar(meta: string, huella: string): void {
  const suyos = enteros.get(meta);
  if (!suyos) return;
  try {
    sessionStorage.setItem(CLAVE_POR_SELLAR, JSON.stringify([meta, suyos, huella]));
  } catch {
    /* sin almacenamiento, duran lo que la página */
  }
}

/** El sorteo de esa lista pasa a Mis sorteos: sus premios van en su fila. */
export function tomarLosDelSello(meta: string, huella: string): string[] | undefined {
  const p = porSellar();
  if (!p || p[0] !== meta || p[2] !== huella) return undefined;
  sacarLosPorSellar();
  return p[1];
}

/**
 * El sello no salió: sus nombres no quedan, tampoco en la página, donde el próximo sello los tomaría por los de otro sorteo y se acortaría
 * más. Los campos los siguen teniendo. Los de otro sorteo de Mis sorteos con el mismo texto se quedan.
 */
export function soltarEnteros(meta: string): void {
  if (porSellar()?.[0] === meta) sacarLosPorSellar();
  if (!delHistorial().has(meta)) enteros.delete(meta);
}

/** Se borró el historial: quedan los de los sorteos que siguen. */
export function olvidarLosBorrados(): void {
  sacarLosPorSellar();
  enteros.clear();
  ponerLosDelHistorial();
}

import type { Receta } from "../logo-motor";

/**
 * Tus logos: lo que permite volver a editar un logo, guardado en este navegador (IndexedDB). Baja con la ventana.
 *
 * Cada renglón es una imagen que trajo quien organiza, por la huella de esa imagen (`id`): la misma imagen traída dos
 * veces es el mismo renglón, con su arreglo. Guarda la imagen redibujada (a 2048 px como mucho, sin los datos de la
 * cámara), la receta del arreglo, una miniatura y, si se confirmó con Listo, la huella del archivo que viaja (`huella`).
 * Ese archivo vive en `localStorage` (`logo-guardado.ts`), que es lo que leen las pantallas y donde está cuál va en el
 * próximo sorteo. Nada de esto sale del navegador ni es parte del sorteo.
 *
 * A la base va solo lo que se confirmó con Listo (`vaALaBase`). Una imagen que se trajo para probar queda en Tus logos
 * mientras dure la página, y se va al cerrarla: una foto o un documento soltado por error no queda guardado.
 */

export interface Reciente {
  id: string;
  /** La huella del archivo que viaja, si se confirmó con Listo. */
  huella?: string;
  /** La imagen que trajo, redibujada. Un SVG, tal cual. */
  original: Blob;
  receta: Receta & { v: 1 };
  /** La versión del análisis: una receta de otra versión se descarta y la imagen se acomoda sola otra vez. */
  motor: number;
  /** Una miniatura de 160 px, como dirección `data:`. */
  mini: string;
  usado: number;
  confirmado: boolean;
  /** No se pudo guardar: vale hasta cerrar el navegador. Solo en memoria. */
  soloVez?: boolean;
}

/** Cuántos se recuerdan. */
export const MEMORIA = 8;

/**
 * Cuál sale cuando hay más de ocho. Primero el más viejo que nunca se confirmó con Listo (probar tres fotos feas no echa a
 * las buenas), después el de uso más viejo que ningún sorteo de Mis sorteos tenga anotado, y al final el más viejo. Nunca
 * el que está puesto ni el que acaba de llegar.
 */
export function quienSale(lista: readonly Reciente[], puesto: string | null, nuevo: string, usadas: ReadonlySet<string>): Reciente | undefined {
  const libres = lista.filter((q) => q.id !== nuevo && !(puesto && q.huella === puesto));
  const viejo = (L: Reciente[]): Reciente | undefined => [...L].sort((a, b) => a.usado - b.usado)[0];
  return viejo(libres.filter((q) => !q.confirmado)) ?? viejo(libres.filter((q) => !q.huella || !usadas.has(q.huella))) ?? viejo(libres);
}

/** El orden de Tus logos: el puesto primero (con la tilde, nunca escondido detrás del más), después el que se mira y los demás del más nuevo al más viejo. */
export function enOrden(lista: readonly Reciente[], puesto: string | null, mirando: string | null): Reciente[] {
  const es = (q: Reciente): number => (puesto && q.huella === puesto ? 2 : 0) + (mirando && q.id === mirando ? 1 : 0);
  return [...lista].sort((a, b) => es(b) - es(a) || b.usado - a.usado);
}

/**
 * Qué hacer con los archivos de logo guardados que no tienen renglón en Tus logos, para que ninguno quede guardado sin una
 * forma de verlo y borrarlo. Uno que se borró de Tus logos y se guardó para un sorteo (`oculto`) se queda mientras un sorteo
 * lo use, y después se olvida. Los demás llevan su renglón: el puesto, uno de antes de la ventana o uno cuyo renglón no se
 * pudo escribir (el modo privado). Tus logos se arma con lo que hay.
 */
export function huerfanos(
  guardadas: readonly { huella: string; oculto: boolean }[],
  filas: readonly Pick<Reciente, "huella">[],
  puesto: string | null,
  usadas: ReadonlySet<string>,
): { filas: string[]; olvidar: string[] } {
  const conFila = new Set(filas.map((q) => q.huella).filter(Boolean));
  const salida = { filas: [] as string[], olvidar: [] as string[] };
  for (const { huella: h, oculto } of guardadas) {
    if (conFila.has(h)) continue;
    if (h === puesto || !oculto) salida.filas.push(h);
    else if (!usadas.has(h)) salida.olvidar.push(h);
  }
  return salida;
}

/* ------------------------------------------------------------- la base */

let base: Promise<IDBDatabase> | null = null;
const abrir = (): Promise<IDBDatabase> =>
  (base ??= new Promise((r, j) => {
    const q = indexedDB.open("tinkazo-logo", 1);
    q.onupgradeneeded = () => q.result.createObjectStore("logos", { keyPath: "id" });
    q.onsuccess = () => r(q.result);
    q.onerror = () => j(q.error);
  }));
/** Si el navegador no deja guardar (lleno, en privado o porque lo borró), devuelve null: el logo vale hasta cerrar y lo dice su ícono. */
async function con<T>(modo: IDBTransactionMode, f: (t: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  try {
    const t = (await abrir()).transaction("logos", modo).objectStore("logos");
    return await new Promise<T>((r, j) => {
      const q = f(t);
      q.onsuccess = () => r(q.result);
      q.onerror = () => j(q.error);
    });
  } catch {
    return null;
  }
}
/** Si un renglón se escribe en la base: solo lo que se confirmó con Listo. */
export const vaALaBase = (x: Pick<Reciente, "confirmado">): boolean => x.confirmado === true;

const valido = (x: unknown): x is Reciente =>
  !!x && typeof x === "object" && typeof (x as Reciente).id === "string" && (x as Reciente).original instanceof Blob && typeof (x as Reciente).mini === "string" && (x as Reciente).mini.startsWith("data:image/");

export const DB = {
  /** Todos, del más nuevo al más viejo. */
  async todos(): Promise<Reciente[]> {
    const L = ((await con<unknown[]>("readonly", (t) => t.getAll())) ?? []).filter(valido);
    // Lo que quedó sin confirmar de antes (cuando también se guardaba lo que solo se probaba) sale de la base.
    for (const x of L) if (!vaALaBase(x)) await con("readwrite", (t) => t.delete(x.id));
    return L.filter(vaALaBase).sort((a, b) => b.usado - a.usado);
  },
  /**
   * Escribe uno, sin lo que vale solo en memoria. Lo que no se confirmó no se escribe: vive en la página. Devuelve si quedó
   * como tenía que quedar.
   */
  async poner(x: Reciente): Promise<boolean> {
    if (!vaALaBase(x)) return true;
    const { soloVez: _, ...guardar } = x;
    return (await con("readwrite", (t) => t.put(guardar))) !== null;
  },
  async sacar(id: string): Promise<void> {
    await con("readwrite", (t) => t.delete(id));
  },
};

/** La huella de la imagen que trajo: SHA-256, o un resumen corto donde el navegador no la calcula (una página sin HTTPS). */
export async function huellaDe(b: Blob): Promise<string> {
  const buf = await b.arrayBuffer();
  try {
    const h = await crypto.subtle.digest("SHA-256", buf);
    return "h" + [...new Uint8Array(h).slice(0, 10)].map((x) => x.toString(16).padStart(2, "0")).join("");
  } catch {
    const u = new Uint8Array(buf);
    let a = 0x811c9dc5;
    for (let i = 0; i < u.length; i += Math.max(1, (u.length / 2e6) | 0)) {
      a ^= u[i]!;
      a = Math.imul(a, 16777619);
    }
    return "f" + (a >>> 0).toString(16) + u.length.toString(36);
  }
}

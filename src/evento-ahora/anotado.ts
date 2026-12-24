import { network } from "../stellar/config";
import type { SorteoGuardado } from "../ui/eventos";

/** Lo que se guarda del evento de ahora (`./cual.ts`), y nada más: lo leen también Mis sorteos y sus pruebas, que no arman la herramienta. */
export interface DeAhora {
  /** El suyo en la lista de eventos. */
  id: string;
  nombre: string;
  cuenta: string;
  /** Cuándo se usó por última vez, en milisegundos. */
  t: number;
  /** La dirección que ya es suya, sin el sitio. */
  dir?: string;
  /** La que pidió y todavía no abre. Sin `dir` ni `pide` no tiene ninguna: la persona la sacó, y no se pide sola. */
  pide?: string;
  /** Se llama con el nombre que venía puesto, igual que los de otros: su dirección lleva un número, y si justo está tomada va otra sin preguntar. */
  puesta?: true;
  /** Hay sorteos que su página todavía no muestra. */
  falta?: true;
  /** La dirección que tenía antes: se deja recién cuando la nueva abre. */
  era?: string;
  /** El enlace con que se pidió una dirección, mientras no se sepa si salió: el servicio se la vuelve a dar a ese, y a otro le diría que ya tiene dueño. */
  medio?: { dir: string; id: string; clave: string; permiso: string };
  /** Son demasiados para una página: muestra los últimos, estos. */
  entran?: number;
  /** Ya tiene algún sorteo. El que recién se preparó espera más antes de quedar en pausa. */
  usado?: true;
  /** Los que terminaron con el evento en pausa, y cuándo: si se dice que sigue, entran. */
  esperan?: Array<SorteoGuardado & { t: number }>;
}
export interface Anotado {
  ahora?: DeAhora;
  /** El que se cerró con Otro evento: se puede volver a él. */
  antes?: DeAhora;
}

export const CAMBIO_EL_EVENTO = "tinkazo:evento";
/** Pasado este rato sin usarlo no se le suma ningún sorteo solo: se pregunta con un toque. Lo que ya es suyo llega igual a su página. */
export const PAUSA_MS = 12 * 60 * 60_000;
/** El que todavía no tuvo ningún sorteo se pudo preparar unos días antes, con su QR. */
export const SIN_USAR_MS = 3 * 24 * 60 * 60_000;

const clave = (): string => `tinkazo.evento-de-ahora.${network.name}`;
let enMemoria: Anotado | null = null;
/** No hay dónde guardar: lo anotado dura lo que la página, y la lista de eventos está vacía. */
export const sinDondeGuardar = (): boolean => enMemoria !== null;

const esUno = (x: unknown): x is DeAhora => {
  const e = x as Partial<DeAhora> | null | undefined;
  return !!e && typeof e.id === "string" && typeof e.nombre === "string" && e.nombre.trim() !== "" && typeof e.cuenta === "string" && typeof e.t === "number";
};

export function loAnotado(): Anotado {
  if (enMemoria) return enMemoria;
  try {
    const j = JSON.parse(localStorage.getItem(clave()) ?? "{}") as { ahora?: unknown; antes?: unknown } | null;
    return { ...(esUno(j?.ahora) ? { ahora: j.ahora } : {}), ...(esUno(j?.antes) ? { antes: j.antes } : {}) };
  } catch {
    return {};
  }
}

export function anotar(x: Anotado): void {
  try {
    localStorage.setItem(clave(), JSON.stringify(x));
    enMemoria = null;
  } catch {
    // Sin almacenamiento, dura lo que la página.
    enMemoria = x;
  }
  document.dispatchEvent(new Event(CAMBIO_EL_EVENTO));
}

/** Cómo se llama cada uno, para el que ya no es el de ahora ni el de antes y sigue a la vista con su sorteo. */
const seLlaman = new Map<string, string>();
export const seLlama = (id: string, nombre: string): void => void seLlaman.set(id, nombre);
export const seLlamaba = (id: string): string => seLlaman.get(id) ?? "";

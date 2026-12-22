import { type Enlace, type Red, dejar, llevar, tomar } from "./red";
import { paraBuscar } from "./reglas";

/**
 * Los nombres que tiene este navegador, con el permiso de cada uno (`tinkazo.nombres`). Cada nombre es de una cosa: la noche en vivo, un
 * evento o una campaña. Con el permiso, el mismo nombre sirve para la noche siguiente.
 */
export interface Mio {
  dir: string;
  permiso: string;
  /** El enlace al que lleva: con otro a la vista, el nombre todavía no es de este. */
  enlace: string;
  t: number;
}

const GUARDADO = "tinkazo.nombres";
/** Lo mismo que lo guarda el servicio sin usarse. */
const VIVE_MS = 30 * 86_400_000;
/** Lo que cambió: la pantalla que lo muestra se vuelve a pintar. */
export const CAMBIO_EL_NOMBRE = "tinkazo:nombre";

function leer(): Record<string, Mio> {
  try {
    const j = JSON.parse(localStorage.getItem(GUARDADO) ?? "{}") as Record<string, Partial<Mio>> | null;
    const bien = Object.entries(j && typeof j === "object" && !Array.isArray(j) ? j : {}).filter(
      (x): x is [string, Mio] => typeof x[1]?.dir === "string" && typeof x[1].permiso === "string" && typeof x[1].enlace === "string" && typeof x[1].t === "number" && Date.now() - x[1].t < VIVE_MS,
    );
    return Object.fromEntries(bien);
  } catch {
    return {};
  }
}
/** Sin almacenamiento, dura lo que la página. */
let enMemoria: Record<string, Mio> | null = null;
const todos = (): Record<string, Mio> => enMemoria ?? leer();
function guardar(x: Record<string, Mio>): void {
  try {
    localStorage.setItem(GUARDADO, JSON.stringify(x));
    enMemoria = null;
  } catch {
    enMemoria = x;
  }
  document.dispatchEvent(new CustomEvent(CAMBIO_EL_NOMBRE));
}

/** El nombre anotado para algo, lleve o no al enlace de ahora. */
export const anotado = (de: string): Mio | null => todos()[de] ?? null;
/** El nombre que abre este enlace, o null. */
export const nombreDe = (de: string, enlace: string | undefined): Mio | null => {
  const m = anotado(de);
  return m && enlace !== undefined && m.enlace === enlace ? m : null;
};
const PORTAS = "tinkazo.nombres.portas";
/** El enlace que sostiene el nombre de una campaña (`en-campana.ts`): lo lee, o lo guarda si se pasa. */
export function porta(de: string, nueva?: Enlace): Enlace | null {
  try {
    const j = JSON.parse(localStorage.getItem(PORTAS) ?? "{}") as Record<string, Partial<Enlace>>;
    if (nueva) {
      // Unas pocas: la de una campaña de hace meses no hace falta.
      const otras = Object.entries(j).filter(([k]) => k !== de).slice(-9);
      localStorage.setItem(PORTAS, JSON.stringify({ ...Object.fromEntries(otras), [de]: { id: nueva.id, clave: nueva.clave, permiso: nueva.permiso } }));
      return nueva;
    }
    const p = j[de];
    return p?.id && p.clave && p.permiso ? { id: p.id, clave: p.clave, permiso: p.permiso } : null;
  } catch {
    return nueva ?? null;
  }
}

/** El último nombre que usó este navegador, para proponerlo en la noche que sigue. */
export const ultimo = (): string => Object.values(todos()).sort((a, b) => b.t - a.t)[0]?.dir ?? "";

export const direccion = (dir: string, origen: string = location.origin): string => `${origen}/${dir}`;

function anotar(de: string, m: Mio | null): void {
  const x = todos();
  delete x[de];
  // Un nombre es de una sola cosa: si se usaba para otra, dejó de ser de esa.
  for (const [k, v] of Object.entries(x)) if (m && paraBuscar(v.dir) === paraBuscar(m.dir)) delete x[k];
  if (m) x[de] = m;
  guardar(x);
}

/**
 * Pone `dir` al enlace `e` de `de`. Si ese nombre ya es de este navegador, lo lleva ahí: el de la noche pasada sirve para esta. Si lo que
 * hay lleva otro nombre, lo cambia.
 */
export async function ponerNombre(de: string, dir: string, e: Enlace, red: Red = {}): Promise<"listo" | "no" | "tope" | "red"> {
  const mio = Object.values(todos()).find((m) => paraBuscar(m.dir) === paraBuscar(dir));
  const lleva = nombreDe(de, e.id);
  if (mio) {
    // El mismo nombre con un guion de más o de menos es el mismo: cambia solo cómo se muestra.
    const suelta = lleva && lleva.permiso !== mio.permiso ? lleva : null;
    if (suelta && !(await dejar(suelta.dir, suelta.permiso, red))) return "red";
    const r = await llevar(dir, mio.permiso, e, red);
    if (r === "red") return "red";
    if (r === "listo") {
      anotar(de, { dir, permiso: mio.permiso, enlace: e.id, t: Date.now() });
      return "listo";
    }
  }
  const r = await tomar(dir, e, lleva && lleva !== mio ? lleva : null, red);
  if (!r.ok) return r.motivo;
  anotar(de, { dir, permiso: r.permiso, enlace: e.id, t: Date.now() });
  return "listo";
}

/** El enlace al que llevaba cambió por dentro o por fuera, y el nombre va con él. Sin nombre no hace nada. */
export async function seguir(de: string, e: Enlace, red: Red = {}): Promise<void> {
  const m = anotado(de);
  if (!m) return;
  const r = await llevar(m.dir, m.permiso, e, red);
  if (r === "listo") anotar(de, { ...m, enlace: e.id, t: Date.now() });
  // Pasó su plazo o lo sacó Tinkazo: ya no se ofrece como si anduviera.
  else if (r === "perdido") anotar(de, null);
}

/** Lo deja. False si no se pudo saber, y entonces sigue siendo suyo. */
export async function dejarNombre(de: string, red: Red = {}): Promise<boolean> {
  const m = anotado(de);
  if (!m) return true;
  if (!(await dejar(m.dir, m.permiso, red))) return false;
  anotar(de, null);
  return true;
}

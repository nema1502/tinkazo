import { type Enlace, type Red, dejar, estaLibre, llevar, tomar } from "./red";
import { CAMBIO_EL_NOMBRE, type Perdido } from "./bandera";
import { esDeMarca, paraBuscar, seLee } from "./reglas";

/**
 * Los nombres que tiene este navegador, con el permiso de cada uno (`tinkazo.nombres`). Cada nombre es de una cosa: la noche en vivo, un
 * evento o una campaña. Con el permiso, el mismo nombre sirve para la noche siguiente.
 *
 * El que se cambió por otro o se sacó pasa a los de antes (`tinkazo.nombres.de-antes`), con su permiso: el servicio lo guarda para su
 * dueño, y puede estar dicho o impreso. Ninguno se olvida por el tiempo que pasó, porque el servicio lo estira cada vez que alguien
 * entra: se olvida cuando el servicio dice que ya no es suyo.
 */
export interface Mio extends Pick<Enlace, "vence" | "sorteos"> {
  dir: string;
  permiso: string;
  /** El enlace al que lleva: con otro a la vista, el nombre todavía no es de este. */
  enlace: string;
  /** Cuándo dijo el servicio por última vez que es suyo y que lleva ahí. */
  t: number;
  /** El enlace al que había que llevarlo y no se pudo: se vuelve a probar. */
  falta?: string;
  /** Es la de un evento, de cuando todavía no cambiaban solas (#854): lleva lo nuevo recién al mandarla o con Ponerlo al día. */
  aMano?: true;
  /** Es de una marca y Tinkazo se la dio. */
  marca?: true;
}

const GUARDADO = "tinkazo.nombres";
const DE_ANTES = "tinkazo.nombres.de-antes";
/** Cuántos de los de antes se recuerdan. */
const CABEN_DE_ANTES = 40;

/** Lo guardado en una clave, que son nombres con su permiso. Sin almacenamiento, dura lo que la página. */
function cajon<T extends { dir: string; permiso: string }>(clave: string, vale: (x: Partial<T>) => boolean) {
  let enMemoria: Record<string, T> | null = null;
  return {
    leer: (): Record<string, T> => {
      if (enMemoria) return { ...enMemoria };
      try {
        const j = JSON.parse(localStorage.getItem(clave) ?? "{}") as Record<string, Partial<T>> | null;
        return Object.fromEntries(Object.entries(j && typeof j === "object" && !Array.isArray(j) ? j : {}).filter((x): x is [string, T] => typeof x[1]?.dir === "string" && typeof x[1].permiso === "string" && vale(x[1])));
      } catch {
        return {};
      }
    },
    guardar: (x: Record<string, T>): void => {
      try {
        localStorage.setItem(clave, JSON.stringify(x));
        enMemoria = null;
      } catch {
        enMemoria = x;
      }
    },
  };
}
/**
 * Una que después pasó a ser una página del sitio, o de una marca, ya no abre: no se muestra ni se manda como si abriera. Queda guardada con
 * su permiso, por si la palabra se había sumado de más.
 */
const sigueAbriendo = (m: Pick<Mio, "dir" | "marca">): boolean => seLee(m.dir) && (!!m.marca || !esDeMarca(m.dir));
const mios = cajon<Mio>(GUARDADO, (m) => typeof m.enlace === "string" && typeof m.t === "number");
const deAntes = cajon<Pick<Mio, "dir" | "permiso" | "marca">>(DE_ANTES, () => true);
const todos = (): Record<string, Mio> => Object.fromEntries(Object.entries(mios.leer()).filter(([, m]) => sigueAbriendo(m)));
function guardar(x: Record<string, Mio>, seFue?: Perdido): void {
  mios.guardar(x);
  document.dispatchEvent(new CustomEvent(CAMBIO_EL_NOMBRE, { detail: seFue }));
}

/** El nombre anotado para algo, lleve o no al enlace de ahora. */
export const anotado = (de: string): Mio | null => todos()[de] ?? null;
/** El que tenía y ya no abre, porque la palabra pasó a ser del sitio o de una marca. Vacío si no hay. */
export const apagado = (de: string): string => {
  const m = mios.leer()[de];
  return m && !sigueAbriendo(m) ? m.dir : "";
};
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

/** De qué es ese nombre en este navegador, o null si no es suyo. */
export const deQueEs = (dir: string): string | null => Object.entries(todos()).find(([, m]) => paraBuscar(m.dir) === paraBuscar(dir))?.[0] ?? null;
/** Fue de este navegador y se cambió o se sacó: se puede volver a usar, si todavía abre. */
export const fueSuyo = (dir: string): boolean => {
  const m = deAntes.leer()[paraBuscar(dir)];
  return !!m && sigueAbriendo(m);
};
/** Los últimos que tuvo y no lleva nada: se puede volver a cualquiera de ellos. */
export const losDeAntes = (cuantos: number): string[] =>
  Object.values(deAntes.leer())
    .filter(sigueAbriendo)
    .slice(-cuantos)
    .reverse()
    .map((m) => m.dir);

/**
 * El nombre que se pidió y no se supo si salió: el servicio lo pudo guardar y la respuesta perderse. Para ese enlace se puede volver a
 * pedir, aunque el servicio diga que no está libre. Queda guardado por si la página se recarga antes.
 */
const A_MEDIAS = "tinkazo.nombres.a-medias";
const claveAMedias = (dir: string, enlace: string): string => `${paraBuscar(dir)} ${enlace}`;
export function quedoAMedias(dir: string, enlace: string | undefined): boolean {
  try {
    return enlace !== undefined && localStorage.getItem(A_MEDIAS) === claveAMedias(dir, enlace);
  } catch {
    return false;
  }
}
function anotarAMedias(clave: string | null): void {
  try {
    if (clave) localStorage.setItem(A_MEDIAS, clave);
    else localStorage.removeItem(A_MEDIAS);
  } catch {
    /* sin almacenamiento, se elige otro nombre y el servicio suelta este */
  }
}

export const direccion = (dir: string, origen: string = location.origin): string => `${origen}/${dir}`;

/** Anota el nombre de `de`, o que no tiene. El que tenía pasa a los de antes, salvo que ya no sea suyo (`perdido`). */
function anotar(de: string, m: Mio | null, perdido = false): void {
  const x = mios.leer();
  const antes = x[de];
  delete x[de];
  // Un nombre es de una sola cosa: si se usaba para otra, dejó de ser de esa.
  for (const [k, v] of Object.entries(x)) if (m && paraBuscar(v.dir) === paraBuscar(m.dir)) delete x[k];
  if (m) x[de] = m;
  const viejos = deAntes.leer();
  if (antes) {
    delete viejos[paraBuscar(antes.dir)];
    if (!perdido) viejos[paraBuscar(antes.dir)] = { dir: antes.dir, permiso: antes.permiso, ...(antes.marca ? { marca: true as const } : {}) };
  }
  if (m) delete viejos[paraBuscar(m.dir)];
  deAntes.guardar(Object.fromEntries(Object.entries(viejos).slice(-CABEN_DE_ANTES)));
  guardar(x, perdido && antes ? { de, dir: antes.dir } : undefined);
}

/** El primero que cumple, por lo que es y lo que tiene anotado, o null. */
export const elQueCumple = (vale: (de: string, m: Mio) => boolean): string | null => Object.entries(todos()).find(([de, m]) => vale(de, m))?.[0] ?? null;
/** El mismo nombre, anotado de otra manera: sigue abriendo lo mismo, y cambia recién cuando se manda. */
export function mudar(de: string, a: string): void {
  const x = mios.leer(), m = x[de];
  if (!m || x[a]) return;
  delete x[de];
  guardar({ ...x, [a]: { ...m, aMano: true } });
}
/** Deja de ser de `de` en este navegador, y devuelve cuál era. Al servicio se le dice aparte (`dejarLaDeAntes`). */
export function apartar(de: string): string {
  const m = anotado(de);
  if (m) anotar(de, null);
  return m?.dir ?? "";
}

/** El permiso de un nombre no anda más: no se ofrece como suyo. */
function olvidar(dir: string): void {
  const de = deQueEs(dir);
  if (de !== null) return anotar(de, null, true);
  const viejos = deAntes.leer();
  delete viejos[paraBuscar(dir)];
  deAntes.guardar(viejos);
}

/** `dada`: se sabe que Tinkazo se la dio. Que hoy sea el nombre de una marca no alcanza: se pudo tomar antes de que esa palabra se sumara. */
const alDia = (dir: string, permiso: string, e: Enlace, dada?: boolean): Mio => ({ dir, permiso, enlace: e.id, t: Date.now(), ...(e.vence ? { vence: e.vence } : {}), ...(e.sorteos ? { sorteos: e.sorteos } : {}), ...(dada ? { marca: true } : {}) });

/**
 * Pone `dir` al enlace `e` de `de`. Si ese nombre es o fue de este navegador, lo lleva ahí: el de la noche pasada sirve para esta. Si el
 * enlace lleva otro nombre, el servicio lo cambia por este en el mismo pedido, y si no sale, el de antes queda.
 */
export async function ponerNombre(de: string, dir: string, e: Enlace, red: Red = {}): Promise<"listo" | "no" | "tope" | "nuevos" | "vueltas" | "hoy" | "red"> {
  const suyo = Object.values(todos()).find((m) => paraBuscar(m.dir) === paraBuscar(dir)) ?? deAntes.leer()[paraBuscar(dir)];
  if (suyo && sigueAbriendo(suyo)) {
    const r = await llevar(dir, suyo.permiso, e, red);
    if (r === "red" || r === "vueltas") return r;
    if (r === "listo") {
      anotar(de, alDia(dir, suyo.permiso, e, suyo.marca));
      return "listo";
    }
    olvidar(dir);
  }
  // Una de marca que no es suya se toma solo si se le dio a este enlace: tomada por su cuenta no abre en ningún lado.
  const marca = esDeMarca(dir);
  const dada = marca ? await estaLibre(dir, red, e.id) : "libre";
  if (dada !== "libre") return dada;
  anotarAMedias(claveAMedias(dir, e.id));
  const r = await tomar(dir, e, red);
  if (r.ok || r.motivo === "no") anotarAMedias(null);
  if (!r.ok) return r.motivo;
  anotar(de, alDia(dir, r.permiso, e, marca));
  return "listo";
}

/**
 * El enlace al que llevaba cambió por dentro o por fuera, y el nombre va con él. Con el mismo enlace, el servicio confirma que sigue siendo
 * suyo y lo estira, y si ya no lo es, se olvida. Sin nombre no hace nada. Con `red` no se pudo saber, y queda anotado lo que falta.
 */
export function seguir(de: string, e: Enlace, red: Red = {}): Promise<Siguio> {
  // De a uno: el pedido de antes, con el enlace de antes, no puede llegar después que este ni pisar lo que este anote.
  const este = (enCurso.get(de) ?? Promise.resolve()).then(() => llevarlo(de, e, red));
  enCurso.set(de, este);
  return este;
}
type Siguio = "listo" | "perdido" | "red" | "nada";
const enCurso = new Map<string, Promise<unknown>>();
async function llevarlo(de: string, e: Enlace, red: Red): Promise<Siguio> {
  const m = anotado(de);
  if (!m) return "nada";
  const que = await llevar(m.dir, m.permiso, e, red);
  // Sin más cambios para ese enlace tampoco llegó: queda anotado lo que falta, igual que sin red.
  const r = que === "vueltas" ? "red" : que;
  // Mientras tanto le pusieron otro nombre: lo que haya pasado con este ya no importa.
  const ahora = anotado(de);
  if (ahora?.dir !== m.dir) return "nada";
  if (r === "listo") anotar(de, { ...alDia(m.dir, m.permiso, e, m.marca), ...(m.aMano ? { aMano: true as const } : {}) });
  // Pasó su plazo o lo sacó Tinkazo: ya no se ofrece como si anduviera.
  else if (r === "perdido") anotar(de, null, true);
  else guardar({ ...mios.leer(), [de]: { ...ahora, falta: e.id } });
  return r;
}

/** Cuánto se espera antes de cada vuelta, si no se pudo llevar el nombre a su enlace nuevo. */
export const OTRA_VEZ_MS = [3_000, 15_000, 60_000] as const;
/** Lo lleva, y si no hay red prueba otra vez sola. Quien lo escribe llega a lo de antes hasta que sale. */
export async function llevarSinFalta(de: string, e: Enlace, red: Red = {}): Promise<boolean> {
  for (const espera of [0, ...OTRA_VEZ_MS]) {
    if (espera) {
      await new Promise((r) => setTimeout(r, espera));
      if (anotado(de)?.falta !== e.id) return false;
    }
    const r = await seguir(de, e, red);
    if (r !== "red") return r === "listo";
  }
  return false;
}

/** Lo deja. False si no se pudo saber, y entonces sigue siendo suyo. */
export async function dejarNombre(de: string, red: Red = {}): Promise<boolean> {
  const m = anotado(de);
  if (!m) return true;
  if (!(await dejar(m.dir, m.permiso, red))) return false;
  anotar(de, null);
  return true;
}
/** Deja una que ya no lleva nada de este navegador. True si dejó de abrir, o si volvió a usarse y entonces no hay nada que dejar. */
export async function dejarLaDeAntes(dir: string, red: Red = {}): Promise<boolean> {
  const m = deAntes.leer()[paraBuscar(dir)];
  return !m || deQueEs(dir) !== null || dejar(m.dir, m.permiso, red);
}

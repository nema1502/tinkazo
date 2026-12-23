import { ES_ID, SERVICIO, b64url, cifrar, conEspera, descifrar, rellenar } from "../enlace-corto";
import { leerEnlaceDeCampana } from "../campana/enlace";
import { type Llaves, llavesDe } from "./clave";
import { esDeMarca, paraBuscar } from "./reglas";

/**
 * Los nombres y el servicio (`workers/enlaces/src/atender-nombres.ts`): preguntar si uno está libre, tomarlo, llevarlo a otro lado,
 * dejarlo y abrirlo. Nada de esto lanza: cada cosa dice qué pasó.
 */

/** El enlace al que lleva un nombre, con el permiso de quien lo creó. */
export interface Enlace {
  id: string;
  /** La clave del fragmento. */
  clave: string;
  permiso: string;
  /** Una campaña no viaja en un enlace corto: acá va su dirección. El enlace solo dice de quién es el nombre. */
  campana?: string;
  /** Hasta cuándo anota esa dirección: la hora (ms) y cómo se escribe. No viaja: queda anotado en este navegador. */
  vence?: { ms: number; hora: string };
  /** Los sorteos de un evento, para saber después si otro enlace es el mismo evento con alguno más. Tampoco viaja. */
  sorteos?: string[];
}
/** Adónde lleva un nombre abierto. */
export type Destino = { id: string; clave: string; campana?: string };

const ESPERA_MS = 8_000;
const ES_CLAVE = /^[A-Za-z0-9_-]{22}$/;
const ES_PERMISO = /^[A-Za-z0-9_-]{22}$/;
/** Todo lo que se guarda mide lo mismo: por el largo no se sabe si es una noche, un evento o una campaña. */
const LARGO = 640;

/** Para las pruebas: otro servicio u otro `fetch`. */
export interface Red {
  servicio?: string;
  fetch?: typeof fetch;
}

const recordadas = new Map<string, Promise<Llaves>>();
/** Las llaves de una dirección, hechas una sola vez: cuestan a propósito. */
export function llaves(dir: string): Promise<Llaves> {
  const n = paraBuscar(dir);
  let p = recordadas.get(n);
  if (!p) recordadas.set(n, (p = llavesDe(n)));
  return p;
}

function pedir(red: Red, ruta: string, init: RequestInit = {}): Promise<Response> {
  return conEspera(ESPERA_MS, (signal) => (red.fetch ?? fetch)(`${red.servicio ?? SERVICIO}/v1/nombres/${ruta}`, { ...init, signal }));
}

/** Una campaña que se puede abrir: la página del celular de este sitio, con sus partes en forma. */
export function campanaValida(ruta: unknown): ruta is string {
  if (typeof ruta !== "string" || ruta.length > 400) return false;
  const m = /^\/participar\.html(\?[^#]+)(#[A-Za-z0-9_-]+)$/.exec(ruta);
  const e = m ? leerEnlaceDeCampana(m[1] as string, m[2] as string) : null;
  return !!e?.sala && !!e.clave;
}

async function envolver(e: Enlace, k: Llaves): Promise<string> {
  const texto = JSON.stringify({ v: 1, i: e.id, k: e.clave, ...(e.campana ? { u: e.campana } : {}) });
  return b64url(await cifrar(rellenar(texto, LARGO), k.abrir));
}

/**
 * Un enlace que no lleva a ningún lado y solo dice de quién es el nombre de una campaña: su dirección no pasa por los enlaces cortos.
 * Null si el servicio no contesta.
 */
export async function crearPorta(red: Red = {}): Promise<Enlace | null> {
  try {
    const secreto = crypto.getRandomValues(new Uint8Array(16));
    const cuerpo = await cifrar(rellenar(JSON.stringify({ v: 1, u: "/#nombre" }), LARGO), secreto);
    const r = await conEspera(ESPERA_MS, (signal) => (red.fetch ?? fetch)(`${red.servicio ?? SERVICIO}/v1`, { method: "POST", body: cuerpo, signal }));
    if (r.status !== 201) return null;
    const j = (await r.json()) as { id?: unknown; borrar?: unknown };
    return typeof j.id === "string" && ES_ID.test(j.id) && typeof j.borrar === "string" && ES_PERMISO.test(j.borrar) ? { id: j.id, clave: b64url(secreto), permiso: j.borrar } : null;
  } catch {
    return null;
  }
}

/**
 * Si está libre. `red`: no se pudo saber, o el servicio todavía no conoce los nombres. Uno de marca está libre solo para el enlace al que
 * Tinkazo se lo dio: se pregunta con su `id`, y sin eso no se da, esté como esté.
 */
export async function estaLibre(dir: string, red: Red = {}, id?: string): Promise<"libre" | "no" | "tope" | "red"> {
  const marca = esDeMarca(dir);
  if (marca && !id) return "no";
  try {
    const r = await pedir(red, `${(await llaves(dir)).pedir}/libre${marca ? `?e=${id}` : ""}`);
    if (r.status === 429) return "tope";
    if (r.status !== 200) return "red";
    const j = (await r.json()) as { libre?: unknown; dado?: unknown };
    if (marca) return j.dado === true ? "libre" : "no";
    return j.libre === true ? "libre" : j.libre === false ? "no" : "red";
  } catch {
    return "red";
  }
}

/** `nuevos`: ese enlace ya pidió todos los que puede por varios días. `hoy`: no quedan hasta mañana, en ese wifi o para nadie. */
export type Tomado = { ok: true; permiso: string } | { ok: false; motivo: "no" | "nuevos" | "hoy" | "red" };

/** Si el tope que contestó es el de ese enlace, y no el de su conexión ni el de todos. */
const esDelEnlace = async (r: Response): Promise<boolean> => ((await r.json().catch(() => null)) as { error?: unknown } | null)?.error === "cupo-enlace";

/**
 * Lo toma para ese enlace. Si el enlace llevaba otro, se cambia por este en el mismo pedido. Se puede repetir: si la respuesta se perdió,
 * con el mismo enlace vuelve a salir bien y trae un permiso que anda.
 */
export async function tomar(dir: string, e: Enlace, red: Red = {}): Promise<Tomado> {
  try {
    const k = await llaves(dir);
    const r = await pedir(red, k.pedir, { method: "POST", body: JSON.stringify({ e: e.id, p: e.permiso, d: await envolver(e, k) }) });
    if (r.status === 201) {
      const j = (await r.json()) as { permiso?: unknown };
      return typeof j.permiso === "string" && ES_PERMISO.test(j.permiso) ? { ok: true, permiso: j.permiso } : { ok: false, motivo: "red" };
    }
    if (r.status === 429) return { ok: false, motivo: (await esDelEnlace(r)) ? "nuevos" : "hoy" };
    // Con `ocupado` no es que sea de otro: este mismo enlace está terminando de tomar uno.
    const deOtro = r.status === 409 && ((await r.json()) as { error?: unknown }).error !== "ocupado";
    return { ok: false, motivo: deOtro ? "no" : "red" };
  } catch {
    return { ok: false, motivo: "red" };
  }
}

/**
 * Si la respuesta dice que ese nombre ya no es de quien lo pide. Solo con su motivo propio: un 404 cualquiera lo contesta también el
 * servicio de antes, que no conoce los nombres, y tirar el permiso por eso deja a su dueño sin él.
 */
async function yaNoEsSuyo(r: Response): Promise<boolean> {
  if (r.status !== 404 && r.status !== 403) return false;
  const { error } = (await r.json()) as { error?: unknown };
  return error === "nombre-no-existe" || error === "nombre-ajeno";
}

/**
 * Lo lleva a otro enlace, o al mismo con otra dirección adentro. `perdido`: ya no es de este navegador. `vueltas`: ese enlace ya cambió de
 * nombre todas las veces que puede por varios días.
 */
export async function llevar(dir: string, permiso: string, e: Enlace, red: Red = {}): Promise<"listo" | "perdido" | "vueltas" | "red"> {
  try {
    const k = await llaves(dir);
    const r = await pedir(red, k.pedir, { method: "PUT", headers: { Authorization: `Bearer ${permiso}` }, body: JSON.stringify({ e: e.id, p: e.permiso, d: await envolver(e, k) }) });
    if (r.status === 429) return (await esDelEnlace(r)) ? "vueltas" : "red";
    return r.status === 204 ? "listo" : (await yaNoEsSuyo(r)) ? "perdido" : "red";
  } catch {
    return "red";
  }
}

/** Lo deja. True si ya no es de nadie, también si ya no lo era. */
export async function dejar(dir: string, permiso: string, red: Red = {}): Promise<boolean> {
  try {
    const r = await pedir(red, (await llaves(dir)).pedir, { method: "DELETE", headers: { Authorization: `Bearer ${permiso}` } });
    return r.status === 204 || (await yaNoEsSuyo(r));
  } catch {
    return false;
  }
}

/** Abre un nombre: adónde lleva, o qué pasó. */
export async function abrirNombre(dir: string, red: Red = {}): Promise<Destino | { error: "no-existe" | "tope" | "red" }> {
  let bytes: Uint8Array<ArrayBuffer>;
  let k: Llaves;
  try {
    k = await llaves(dir);
    const r = await pedir(red, k.pedir, { cache: "no-store" });
    if (r.status === 404) return { error: "no-existe" };
    if (r.status === 429) return { error: "tope" };
    if (!r.ok) return { error: "red" };
    // El de una marca abre solo si Tinkazo se lo dio: guardado por su cuenta, por quien sea, es como si no estuviera.
    if (esDeMarca(dir) && r.headers.get("X-Nombre-Dado") !== "1") return { error: "no-existe" };
    bytes = new Uint8Array(await r.arrayBuffer());
  } catch {
    return { error: "red" };
  }
  try {
    const j = JSON.parse(await descifrar(bytes, k.abrir)) as { v?: unknown; i?: unknown; k?: unknown; u?: unknown };
    if (j.v !== 1 || typeof j.i !== "string" || !ES_ID.test(j.i) || typeof j.k !== "string" || !ES_CLAVE.test(j.k)) return { error: "no-existe" };
    if (j.u !== undefined && !campanaValida(j.u)) return { error: "no-existe" };
    return { id: j.i, clave: j.k, ...(j.u ? { campana: j.u as string } : {}) };
  } catch {
    return { error: "no-existe" };
  }
}

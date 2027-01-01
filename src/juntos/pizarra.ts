import { ES_ID, RUTA_JUNTOS, SERVICIO, b64url, cifrar, conEspera, deB64url, descifrar, largoFijo, rellenar } from "../enlace-corto";
import { listHash } from "../protocol/canonical";
import { bytesToHex } from "../protocol/quicknet";
import { delViaje } from "../games/ediciones";
import { nombreDePersona } from "../participaciones";
import { elegidosDe, type Elegidos } from "../personajes-que-viajan";
import { PACES, type Game, type Pace } from "../state";
import type { NetworkName } from "../stellar/config";
import { contratoOficial } from "../stellar/oficiales";
import { desfaseDeLaRonda, relojComprobado } from "../reloj-de-la-ronda";
import type { Fase } from "./ritmo";

/**
 * La pizarra de la noche: un solo enlace para todo el evento.
 *
 * La sala escribe en ella en qué va la noche, y los celulares la leen (`ritmo.ts`). Es un enlace corto de los que se pueden
 * reescribir (`enlace-corto.ts`, `workers/enlaces/src/reescribir.ts`): va cifrada en el navegador y la clave viaja solo en el
 * fragmento del enlace, así que el servicio no puede leer ni la pizarra ni los nombres. Dice siempre lo que pasa ahora, nunca
 * lo que cambió: el celular que se durmió, se quedó sin internet o recién llega lee una vez y sabe todo.
 *
 * Los nombres no van en la pizarra, que se lee cada pocos segundos: van en su propia hoja (`Lista`), que se lee una vez por
 * lista. La pizarra dice cuál es y su huella, y el celular la comprueba.
 *
 * Nunca dice que empiece un show: dice a qué hora empieza, en la hora de la ronda pública (`reloj-de-la-ronda.ts`), que
 * todos los aparatos pueden medir aunque su reloj esté corrido.
 */

/** Una hoja que se puede reescribir: la pizarra o la lista. */
export interface Hoja {
  id: string;
  /** La clave del fragmento, en base64url. */
  clave: string;
  permiso: string;
  version: string | null;
  /** El largo fijo del contenido: el servicio no ve, por el largo, qué dice. */
  largo: number;
  /** Cuántas veces se escribió, contando la primera. */
  n: number;
  /** Cuándo nació (ms), en el reloj de esta compu. */
  desde: number;
}

/** Dónde se lee una hoja. */
export type Donde = Pick<Hoja, "id" | "clave"> & {
  /** Se entró escribiendo el nombre del enlace (`nombre/`): los nombres de la lista no se muestran hasta el juego. */
  porNombre?: true;
};

export interface Show {
  /** Qué show del sorteo es: 1 el primero que ve la sala. */
  n: number;
  /** A qué hora empieza, en ms de la hora de la ronda. */
  t: number;
  /**
   * 1: la sala pide que la esperen, porque su juego no corre o va a otro tiempo (`sala.ts`). Otro número: va a horario, y el celular sigue de
   * largo. Es hasta qué hora vale que lo haya dicho (ms de la ronda), que mira un celular con el sitio de antes: para ese, 1 es una hora pasada.
   */
  p?: number;
  /** 1 si la sala no pudo medir su reloj: `t` puede estar corrida lo que esté corrida su compu. */
  d?: 1;
  /**
   * Salen juntos varios premios: 1, o si además la sala va a horario, hasta qué hora vale que lo haya dicho (como la hora de `p`). Va
   * aparte porque un celular con el sitio de antes juega un premio solo, que termina a otra hora: sin `p` espera a que la sala los muestre, y no nombra a nadie antes.
   */
  f?: number;
  /**
   * Si en la sala ya se empieza a ver quién gana, que es un momento antes de su cartel: 0 todavía no, 1 ya. Va desde que el show se anuncia:
   * sin él, la sala tiene el sitio de antes, no lo va a avisar y no hay a quién esperar.
   */
  c?: 0 | 1;
}

/**
 * Un sorteo que la sala ya mostró, con quiénes ganaron lo que se vio. Van sus nombres y no la lista: quien escanea después no lee a los demás.
 * Lo dice la sala, como el resto de la pizarra. Quien quiere comprobarlo tiene el comprobante de ese sorteo.
 */
export interface Salio {
  r: number;
  net: NetworkName;
  k: string;
  i: string;
  /** Cuántos premios mostró, que son todos si salieron en un mismo juego, cuántos eran, y entre cuántas personas. */
  m: number;
  w: number;
  q: number;
  z?: string;
  /** Quién ganó cada lugar que se vio, contando desde cero. Quien no estaba (#744) no va. */
  g: [number, string][];
  /** Los que se llaman igual que alguno de ellos y no ganaron: con esto se sabe que hay que preguntar de quién es. */
  n?: string[];
}

export interface Pizarra {
  /** En qué va: `e` esperando, `s` lista cerrada, `j` jugando, `m` mostrado, `c` la página de la sala se recargó a mitad de un sorteo. */
  x: Fase;
  /** Cuánta gente hay en la lista. */
  q: number;
  /** Cuántos premios se sortean. */
  w: number;
  g: Game;
  /** Con qué edición de ese juego (`paraElViaje`). Solo al escribirla: al leerla, `g` ya la trae puesta. */
  s?: Game;
  p: Pace;
  /** Qué se sortea, si tiene nombre. */
  z?: string;
  /** La versión de la espera animada que ve la sala. */
  a?: string;
  /** 1 si los premios se muestran de a uno. */
  o?: 1;
  /** La hoja de la lista y su huella. `c`: la marca de los personajes elegidos que lleva, si lleva. Con otra, se lee de nuevo. */
  l?: { i: string; k: string; h: string; c?: string };
  /** El sorteo sellado: la ronda, la red, el contrato y el número. */
  d?: { r: number; net: NetworkName; k: string; i: string };
  /** 1 si la sala lo lanza sola cuando nace el número. */
  u?: 1;
  j?: Show;
  /** Cuántos shows de este sorteo ya terminó la sala. */
  m?: number;
  /**
   * Cuántos premios salieron solos antes del juego que juntó a los que faltaban (#809). Con todo mostrado, quien llega recién sabe con
   * esto cómo salieron, y su Ver de nuevo repite los mismos shows. Sin esto, cada premio tuvo el suyo.
   */
  y?: number;
  /**
   * Los nombres de quienes ganaron y no estaban (#744), como los lee la sala: su premio se sortea de nuevo. Un celular con el sitio de antes
   * lo ignora.
   */
  r?: string[];
  /** De quienes están en `r`, los lugares que conservan, porque ese premio ya se les pagó. */
  c?: number[];
  /**
   * El último sorteo que mostró la sala, antes que el de `d`. El celular que estuvo apagado o sin internet justo ahí, que recargó la página o
   * que recién entra se entera de si ganó. Sigue también mientras corre y se muestra el que viene.
   */
  t?: Salio;
  /** En el sorteo que los reemplaza, ya sellado, los nombres de esas personas: si alguna mira, su celular le dice qué pasó con su premio. */
  v?: string[];
  /**
   * A quiénes se les quitó un premio en toda la noche porque no estaban, y ya se sortea de nuevo (`marcaDeQuitado`). Sigue aunque la sala pase
   * a otro sorteo: el celular que estuvo apagado también deja de decir que ese premio es suyo. Van sin su nombre.
   */
  f?: string[];
  /** El número público con su firma, para el celular que no lo puede traer solo. */
  b?: string;
  /** La noche sigue en otra pizarra: esta llegó a su tope de cambios. */
  n?: { i: string; k: string };
}

export interface Lista {
  /** Los nombres, tal cual están en la lista. */
  n: string[];
  /** Los nombres de los equipos o las personas de una lista de cuentas, y de quiénes son (1: personas). */
  e?: [string, string][];
  q?: 0 | 1;
  /** Los personajes elegidos que se ven en la pantalla (#849). Cambian solo cómo se dibuja a cada persona: un celular con el sitio de antes los ignora. */
  m?: Elegidos;
}

const VERSION = 1;
const ES_CLAVE = /^[A-Za-z0-9_-]{22}$/;
const ES_HUELLA = /^[0-9a-f]{64}$/;
const ES_JUEGO = /^[a-z0-9-]{2,32}$/;
const FASES: readonly string[] = ["e", "s", "j", "m", "c"];
const LEER_MS = 8_000;
const ESCRIBIR_MS = 8_000;
/** Cuántos nombres de quienes no estaban van en la pizarra: se lee cada pocos segundos, y en un celular no se leen más. */
export const MAX_FALTARON = 12;
/** Y cuántos de quienes ganaron el sorteo de antes. */
export const MAX_SALIERON = 200;
/** Y cuántos premios quitados se recuerdan, los últimos. */
export const MAX_QUITADOS = 40;
/**
 * Las marcas de antes con las de ahora, hasta el cupo. Las de ahora van al final y en el mismo orden: si en cada mirada se dieran vuelta, con
 * más que el cupo la sala reescribiría la pizarra sin parar.
 */
export const sumarQuitados = (antes: readonly string[], ahora: readonly string[]): string[] => {
  const nuevas = [...new Set(ahora)].slice(0, MAX_QUITADOS), estan = new Set(nuevas);
  return [...antes.filter((x) => !estan.has(x)), ...nuevas].slice(-MAX_QUITADOS);
};
/** El tope del servicio, en bytes. */
const MAX_BYTES = 256 * 1024;

const entero = (x: unknown, desde: number, hasta = Number.MAX_SAFE_INTEGER): x is number => typeof x === "number" && Number.isSafeInteger(x) && x >= desde && x <= hasta;
const donde = (x: unknown): x is { i: string; k: string } => {
  const d = x as { i?: unknown; k?: unknown } | null;
  return !!d && typeof d === "object" && typeof d.i === "string" && ES_ID.test(d.i) && typeof d.k === "string" && ES_CLAVE.test(d.k);
};

/** La huella de una lista: la misma que se sella (protocolo §1). */
export const huellaDeLaLista = (nombres: readonly string[]): string => bytesToHex(listHash([...nombres]));

/** Que a esa persona se le quitó lo que ganó en el sorteo de esa ronda. Con `lugar`, solo ese premio: otro ya se le pagó y sigue siendo suyo. */
export const marcaDeQuitado = (ronda: number, nombre: string, lugar?: number): string => huellaDeLaLista([String(ronda), nombreDePersona(nombre), ...(lugar === undefined ? [] : [String(lugar)])]).slice(0, 16);

/** Qué se le dice a quien le quitaron lo que ganó en la ronda `ronda`: se sortea de nuevo, o el sorteo que lo reemplaza ya salió. */
export const comoSeLoQuitaron = (p: Pizarra | null, ronda: number): "jvTuPremio" | "jvTuPremioYa" => ((p?.t?.r ?? 0) > ronda || (p?.x === "m" && (p.d?.r ?? 0) > ronda) ? "jvTuPremioYa" : "jvTuPremio");

/** El sorteo sellado que nombra un contenido: su ronda, su red, su contrato y su número. Null si no es de un contrato oficial. */
function selloDe(v: unknown): NonNullable<Pizarra["d"]> | null {
  const d = v as { r?: unknown; net?: unknown; k?: unknown; i?: unknown } | undefined;
  return d && entero(d.r, 1) && typeof d.i === "string" && /^[0-9]{1,20}$/.test(d.i) && contratoOficial(d.net, d.k) ? { r: d.r, net: d.net as NetworkName, k: String(d.k), i: d.i } : null;
}
const esNombre = (x: unknown): x is string => typeof x === "string" && !!x.trim() && x.length <= 300;
/** El sorteo de antes que trae un contenido, o null si no se entiende. */
function salioDe(v: unknown): Salio | null {
  const t = v as Partial<Record<keyof Salio, unknown>> | undefined, suyo = selloDe(t);
  if (!t || !suyo || !entero(t.m, 1, 100_000) || !entero(t.w, 1, 100_000) || !entero(t.q, 1, 100_000) || !Array.isArray(t.g)) return null;
  const w = t.w, g = t.g.filter((x): x is [number, string] => Array.isArray(x) && entero(x[0], 0, w - 1) && esNombre(x[1])).slice(0, MAX_SALIERON).map(([k, n]): [number, string] => [k, n]);
  const n = Array.isArray(t.n) ? t.n.filter(esNombre).slice(0, MAX_SALIERON) : [];
  return { ...suyo, m: t.m, w, q: t.q, ...(typeof t.z === "string" && t.z.length <= 400 ? { z: t.z } : {}), g, ...(n.length ? { n } : {}) };
}

/**
 * La pizarra que trae un contenido, o null si no se entiende. Un sorteo sellado tiene que nombrar un contrato oficial: sin
 * eso no hay con qué comparar la lista, y el celular no lo muestra con la marca de Tinkazo.
 */
export function pizarraDe(v: unknown): Pizarra | null {
  if (!v || typeof v !== "object") return null;
  const j = v as Record<string, unknown>;
  if (typeof j.x !== "string" || !FASES.includes(j.x)) return null;
  if (!entero(j.q, 0, 100_000) || !entero(j.w, 1, 100_000)) return null;
  if (typeof j.g !== "string" || !ES_JUEGO.test(j.g)) return null;
  if (typeof j.p !== "string" || !Object.prototype.hasOwnProperty.call(PACES, j.p)) return null;
  const p: Pizarra = { x: j.x as Fase, q: j.q, w: j.w, g: delViaje(j.g, j.s), p: j.p as Pace };
  if (typeof j.z === "string" && j.z.length <= 400) p.z = j.z;
  if (typeof j.a === "string" && j.a.length <= 20) p.a = j.a;
  if (j.o === 1) p.o = 1;
  if (j.u === 1) p.u = 1;
  if (donde(j.n)) p.n = { i: j.n.i, k: j.n.k };
  if (donde(j.l) && ES_HUELLA.test(String((j.l as { h?: unknown }).h))) {
    const { h, c } = j.l as { h?: unknown; c?: unknown };
    p.l = { i: j.l.i, k: j.l.k, h: String(h), ...(typeof c === "string" && /^[0-9a-f]{16}$/.test(c) ? { c } : {}) };
  }
  if (typeof j.b === "string" && /^[0-9a-f]{96}$/.test(j.b)) p.b = j.b;
  if (entero(j.m, 0, 100_000)) p.m = j.m;
  if (entero(j.y, 0, 100_000)) p.y = j.y;
  for (const k of ["r", "v"] as const) {
    const x = j[k], faltaron = Array.isArray(x) ? x.filter((n): n is string => typeof n === "string" && !!n.trim()).slice(0, MAX_FALTARON).map((n) => n.slice(0, 80)) : [];
    if (faltaron.length) p[k] = faltaron;
  }
  const conservan = Array.isArray(j.c) ? j.c.filter((k): k is number => entero(k, 0, p.w - 1)).slice(0, MAX_SALIERON) : [];
  if (conservan.length) p.c = conservan;
  const f = Array.isArray(j.f) ? j.f.filter((x): x is string => typeof x === "string" && /^[0-9a-f]{16}$/.test(x)).slice(-MAX_QUITADOS) : [];
  if (f.length) p.f = f;
  const d = selloDe(j.d), antes = salioDe(j.t);
  if (d) p.d = d;
  if (antes) p.t = antes;
  const s = j.j as { n?: unknown; t?: unknown; p?: unknown; d?: unknown; f?: unknown; c?: unknown } | undefined;
  const hasta = (h: unknown): h is number => typeof h === "number" && Number.isFinite(h) && h > 0;
  if (s && entero(s.n, 1, 100_000) && hasta(s.t)) p.j = { n: s.n, t: s.t, ...(hasta(s.p) ? { p: s.p } : {}), ...(s.d === 1 ? { d: 1 as const } : {}), ...(hasta(s.f) ? { f: s.f } : {}), ...(s.c === 0 || s.c === 1 ? { c: s.c } : {}) };
  // Un sorteo en marcha sin su lista o sin su sello no se puede seguir.
  if ((p.x === "s" || p.x === "j" || p.x === "m") && (!p.d || !p.l || p.w > p.q)) return null;
  if (p.x === "j" && !p.j) return null;
  return p;
}

/** La lista que trae un contenido, o null si no se entiende o no es la de esa huella. */
export function listaDe(v: unknown, huella: string): Lista | null {
  const j = v as { n?: unknown; e?: unknown; q?: unknown } | null;
  if (!j || !Array.isArray(j.n) || !j.n.every((x): x is string => typeof x === "string" && !!x)) return null;
  const nombres = j.n;
  if (huellaDeLaLista(nombres) !== huella) return null;
  const l: Lista = { n: nombres }, visten = elegidosDe((j as { m?: unknown }).m, nombres.length);
  if (visten.length) l.m = visten;
  if (Array.isArray(j.e)) {
    const estan = new Set(nombres);
    const pares = j.e.filter((x): x is [string, string] => Array.isArray(x) && x.length === 2 && typeof x[0] === "string" && typeof x[1] === "string" && estan.has(x[0]) && !!x[1].trim());
    if (pares.length) {
      l.e = pares.map(([c, n]) => [c, n.trim().slice(0, 60)]);
      l.q = j.q === 1 ? 1 : 0;
    }
  }
  return l;
}

/* ------------------------------------------------------------------ la red */

/** Para las pruebas: otro servicio, otra espera u otro `fetch`. */
export interface Red {
  servicio?: string;
  fetch?: typeof fetch;
  espera?: number;
  /** Para cortar esta escritura antes de que venza. */
  senal?: AbortSignal;
}

/** En las pruebas nadie sale a la red sin pedirlo: sin un `fetch` propio, el servicio no contesta. */
const conRed = (red: Red): Red | null => (red.fetch || import.meta.env?.MODE !== "test" ? red : null);

/**
 * Lo que va cifrado. `t`: cuándo nació la hoja, en la hora de la ronda. Sin medirla no se dice: con la fecha de la compu mal
 * puesta, los celulares darían por vieja una noche de hoy.
 */
const texto = (contenido: object, n: number, desde: number): string =>
  JSON.stringify({ v: VERSION, u: RUTA_JUNTOS, n, ...(relojComprobado() ? { t: Math.round(desde + desfaseDeLaRonda() * 1000) } : {}), b: contenido });

/** El largo más chico de la hoja de la lista. Desde ahí, siempre el doble. */
const LISTA_MIN = 4 * 1024;
/**
 * El largo fijo de una hoja. El de la lista crece de a dobles: de a poco, el servicio vería por el largo cuánta gente hay. Así
 * ve solo de qué tamaño es, más o menos. Una tan grande que el doble no entra crece de a poco, como las demás.
 */
function largoDe(contenido: object, t: string, antes = 0): number {
  const justo = largoFijo(t, antes);
  if (justo === antes || !Array.isArray((contenido as Partial<Lista>).n)) return justo;
  let doble = LISTA_MIN;
  while (doble < justo) doble *= 2;
  return doble < MAX_BYTES ? doble : justo;
}

/** Crea una hoja que se puede reescribir. Null si el servicio no contesta, no la deja cambiar o no entra. */
export async function crearHoja(contenido: object, red: Red = {}): Promise<Hoja | null> {
  if (!conRed(red)) return null;
  try {
    const secreto = crypto.getRandomValues(new Uint8Array(16));
    const desde = Date.now();
    const t = texto(contenido, 1, desde);
    const largo = largoDe(contenido, t);
    const cuerpo = await cifrar(rellenar(t, largo), secreto);
    if (cuerpo.length > MAX_BYTES) return null;
    const pedir = red.fetch ?? fetch;
    return await conEspera(red.espera ?? ESCRIBIR_MS, async (signal) => {
      // Sin Content-Type: el pedido es simple, sin consulta previa.
      const r = await pedir(`${red.servicio ?? SERVICIO}/v1?cambia=1`, { method: "POST", body: cuerpo, signal });
      if (r.status !== 201) return null;
      const j = (await r.json()) as { id?: unknown; borrar?: unknown; cambia?: unknown; version?: unknown };
      if (typeof j.id !== "string" || !ES_ID.test(j.id) || typeof j.borrar !== "string" || !j.borrar || j.cambia !== true) return null;
      return { id: j.id, clave: b64url(secreto), permiso: j.borrar, version: typeof j.version === "string" ? j.version : null, largo, n: 1, desde };
    });
  } catch {
    return null;
  }
}

/**
 * Lo que dio escribir una hoja. `otra`: la versión no era la que se creía (otra pestaña, o una escritura que llegó y su
 * respuesta no). `quieta`: ya no se puede cambiar (pasaron sus horas, llegó a su tope de cambios, o no está). `cupo`: esta
 * conexión escribió demasiado en la última hora, y el servicio pide esperar. `dia`: el servicio entero llegó a su tope del
 * día, y hasta mañana no deja cambiar nada.
 */
export type Escrita = { ok: true; hoja: Hoja } | { ok: false; motivo: "otra" | "quieta" | "cupo" | "dia" | "red" };

/** El motivo que da el servicio cuando no deja, o vacío. */
async function motivoDe(r: Response): Promise<string> {
  const j = (await r.json().catch(() => null)) as { error?: unknown } | null;
  return typeof j?.error === "string" ? j.error : "";
}

/** Una señal que corta con la primera de estas dos (los Safari de hace unos años no traen `AbortSignal.any`). */
function laPrimera(a: AbortSignal, b: AbortSignal): AbortSignal {
  const ctl = new AbortController();
  for (const s of [a, b]) {
    if (s.aborted) ctl.abort();
    else s.addEventListener("abort", () => ctl.abort(), { once: true });
  }
  return ctl.signal;
}

/** Reescribe una hoja con otro contenido. Nunca lanza. */
export async function escribirHoja(h: Hoja, contenido: object, red: Red = {}): Promise<Escrita> {
  if (!conRed(red)) return { ok: false, motivo: "red" };
  try {
    const n = h.n + 1;
    const t = texto(contenido, n, h.desde);
    const largo = largoDe(contenido, t, h.largo);
    const cuerpo = await cifrar(rellenar(t, largo), deB64url(h.clave));
    if (cuerpo.length > MAX_BYTES) return { ok: false, motivo: "quieta" };
    const pedir = red.fetch ?? fetch;
    const r = await conEspera(red.espera ?? ESCRIBIR_MS, async (vence) => {
      const signal = red.senal ? laPrimera(vence, red.senal) : vence;
      const res = await pedir(`${red.servicio ?? SERVICIO}/v1/${h.id}`, {
        method: "PUT",
        body: cuerpo,
        headers: { Authorization: `Bearer ${h.permiso}`, ...(h.version ? { "If-Match": h.version } : {}) },
        signal,
      });
      return { status: res.status, version: res.headers.get("ETag"), error: res.status === 429 ? await motivoDe(res) : "" };
    });
    if (r.status === 204) return { ok: true, hoja: { ...h, version: r.version, n, largo } };
    if (r.status === 412) return { ok: false, motivo: "otra" };
    // Con el tope de esta hoja no sirve esperar. Con el de la conexión, sí.
    if (r.status === 429) return { ok: false, motivo: r.error === "tope" ? "quieta" : r.error === "cupo-dia" ? "dia" : "cupo" };
    if (r.status === 409 || r.status === 404 || r.status === 403) return { ok: false, motivo: "quieta" };
    return { ok: false, motivo: "red" };
  } catch {
    return { ok: false, motivo: "red" };
  }
}

/** Borra una hoja del servicio. Devuelve si ya no está, y false si no se pudo saber: entonces se vuelve a probar. Nunca lanza. */
export async function borrarHoja(h: Pick<Hoja, "id" | "permiso">, red: Red = {}): Promise<boolean> {
  if (!conRed(red)) return false;
  try {
    const pedir = red.fetch ?? fetch;
    const r = await conEspera(red.espera ?? ESCRIBIR_MS, (signal) => pedir(`${red.servicio ?? SERVICIO}/v1/${h.id}`, { method: "DELETE", headers: { Authorization: `Bearer ${h.permiso}` }, signal }));
    // Con un permiso que no es (403) no hay nada que volver a probar.
    return r.ok || r.status === 404 || r.status === 403;
  } catch {
    return false;
  }
}

/**
 * Lo que dio leer una hoja: su contenido y su contador, o `null` si no contestó. `no-esta` lo dice solo el servicio: no
 * existe, o la borraron. `no-se-entiende` es que contestó otra cosa: la clave no es esa, o una página del wifi se metió en el
 * medio. `desde` es cuándo nació, en ms de la hora de la ronda, o null si la compu que la escribió no la pudo medir.
 */
export type Leida = { contenido: unknown; n: number; version: string | null; desde?: number | null } | "no-esta" | "no-se-entiende" | null;

/** Lee una hoja, siempre lo de ahora. `marca`: para contar este celular una vez (`marca.ts`). Nunca lanza. */
export async function leerHoja(d: Donde, red: Red = {}, marca = ""): Promise<Leida> {
  if (!ES_ID.test(d.id) || !ES_CLAVE.test(d.clave)) return "no-esta";
  if (!conRed(red)) return null;
  let bytes: Uint8Array<ArrayBuffer>;
  let version: string | null;
  try {
    const pedir = red.fetch ?? fetch;
    const r = await conEspera(red.espera ?? LEER_MS, async (signal) => {
      const res = await pedir(`${red.servicio ?? SERVICIO}/v1/${d.id}${marca ? `?a=${marca}` : ""}`, { cache: "no-store", signal });
      return { ok: res.ok, estado: res.status, version: res.headers.get("ETag"), bytes: res.ok ? new Uint8Array(await res.arrayBuffer()) : null };
    });
    if (r.estado === 404) return "no-esta";
    if (!r.ok || !r.bytes) return null;
    bytes = r.bytes;
    version = r.version;
  } catch {
    return null;
  }
  try {
    const j = JSON.parse(await descifrar(bytes, deB64url(d.clave))) as { v?: unknown; u?: unknown; n?: unknown; t?: unknown; b?: unknown };
    if (j.v !== VERSION || j.u !== RUTA_JUNTOS || !j.b) return "no-se-entiende";
    return { contenido: j.b, n: entero(j.n, 1) ? j.n : 1, version, desde: entero(j.t, 1) ? j.t : null };
  } catch {
    return "no-se-entiende";
  }
}

/** El fragmento con que `c.ts` abre la noche en el celular: el id y la clave. Con `.n`, quien entró escribió el nombre (`n.ts`). */
const FRAGMENTO = /^#juntos=([0-9A-Za-z]{8})\.([A-Za-z0-9_-]{22})(\.n)?$/;
export function dondeDelFragmento(hash: string): Donde | null {
  const m = FRAGMENTO.exec(hash);
  return m?.[1] && m[2] ? { id: m[1], clave: m[2], ...(m[3] ? { porNombre: true as const } : {}) } : null;
}

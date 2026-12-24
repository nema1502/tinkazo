/**
 * Los pedidos de verificar la cuenta (#849). La sesión va en la cabecera y nunca en la dirección, no se guarda nada de lo
 * que contesta y nada lanza: lo que salió mal también es una respuesta (`leer`, en `estado.ts`).
 */
import { configDelPortero } from "../stellar/patrocinio-config";
import { leer, type Manera, type Respuesta } from "./estado";

/** De quién es el pedido. `token`: el de su sesión de ahora, o null si no hay. */
export interface Quien {
  /** Su clave en este aparato: la de la sesión propia, o la dirección de su cuenta. */
  persona: string;
  red: "mainnet" | "testnet";
  /** El nombre de su cuenta, para que no lo escriba de cero. */
  nombre: string;
  token: () => Promise<string | null>;
}

/** Lo que se espera una respuesta. Abrir le pregunta a otro servicio, y puede llevar más. */
const ESPERA_MS = 12_000;
const ESPERA_AL_ABRIR_MS = 25_000;
/** Lo que se espera a lo que solo ayuda: el vale, y saber si el servicio está apagado. */
const ESPERA_CORTA_MS = 3_000;

async function conPlazo<T>(ms: number, pedido: (corte: AbortSignal) => Promise<T>): Promise<T | null> {
  const control = new AbortController(), reloj = setTimeout(() => control.abort(), ms);
  try {
    return await pedido(control.signal);
  } catch {
    return null;
  } finally {
    clearTimeout(reloj);
  }
}
const PELADO = { cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer" } as const;

/** Algo contestó en esta carga: el servicio está, y lo que falle después es la conexión. */
let contesto = false;
/**
 * Un portero sin estas rutas, o con las suyas apagadas, no deja salir un pedido con sesión: el navegador lo frena antes, y se ve igual que
 * estar sin internet. Se mira sin la sesión: si el servidor está y a esta página no le contesta, no hay nada que mostrar.
 */
async function estaApagado(ruta: string): Promise<boolean> {
  const mirar = (mode: RequestMode): Promise<number | null> => conPlazo(ESPERA_CORTA_MS, async (signal) => (await fetch(ruta, { ...PELADO, mode, signal })).status);
  const [contesta, esta] = await Promise.all([mirar("cors"), mirar("no-cors")]);
  return contesta === 404 || (contesta === null && esta !== null);
}

type Metodo = "GET" | "POST" | "DELETE";

async function pedir(red: Quien["red"], metodo: Metodo, ruta: string, token: string | null, cuerpo?: unknown, espera = ESPERA_MS): Promise<Respuesta> {
  let base: URL;
  try {
    base = new URL(configDelPortero({ red }).url ?? "");
  } catch {
    return { tipo: "apagado" };
  }
  // La sesión no sale en claro.
  if (base.protocol !== "https:") return { tipo: "apagado" };
  const control = new AbortController(), reloj = setTimeout(() => control.abort(), espera);
  try {
    const r = await fetch(`${base.origin}/v1/identidad${ruta}`, {
      method: metodo,
      headers: { ...(cuerpo === undefined ? {} : { "Content-Type": "application/json" }), ...(token === null ? {} : { Authorization: `Bearer ${token}` }) },
      ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo) }),
      signal: control.signal,
      ...PELADO,
    });
    contesto = true;
    return leer(r.status, await r.json().catch(() => null));
  } catch {
    // Se cortó por el plazo y no por la conexión: no se dice que no hay internet, porque no se sabe.
    if (control.signal.aborted && (contesto || navigator.onLine)) return { tipo: "fallo" };
    const puedeEstarApagado = token !== null && !contesto && !control.signal.aborted;
    return { tipo: puedeEstarApagado && (await estaApagado(`${base.origin}/v1/identidad`)) ? "apagado" : "sin-red" };
  } finally {
    clearTimeout(reloj);
  }
}

async function conSesion(q: Quien, metodo: Metodo, ruta: string, cuerpo?: unknown, espera?: number): Promise<Respuesta> {
  const token = await q.token().catch(() => null);
  return token ? pedir(q.red, metodo, ruta, token, cuerpo, espera) : { tipo: "sesion" };
}

export interface ParaAbrir {
  nombre: string;
  apellido: string;
  idioma: "es" | "en";
  /** La página a la que vuelve, sin nada detrás. */
  vuelta: string;
  /** Qué versión del texto aceptó. */
  texto: string;
  deNuevo?: true;
}

const VALE = /^\d{13}_[\d.]{7,15}_[0-9a-f]{64}$/;
/**
 * El vale de su conexión (`api/conexion.mjs`): el servicio compara desde dónde se la vio, y quien sale por IPv6 necesita también la otra. Lo
 * firma el sitio y acá solo se lleva. Sin él se sigue igual.
 */
async function vale(): Promise<{ vale?: string }> {
  const x = await conPlazo(ESPERA_CORTA_MS, async (signal) => {
    const r = await fetch(`${location.origin}/api/conexion`, { ...PELADO, signal });
    return r.ok ? ((await r.json()) as { vale?: unknown } | null)?.vale : null;
  });
  return typeof x === "string" && VALE.test(x) ? { vale: x } : {};
}

export const estado = (q: Quien): Promise<Respuesta> => conSesion(q, "GET", "");
export const abrir = (q: Quien, p: ParaAbrir): Promise<Respuesta> => vale().then((v) => conSesion(q, "POST", "/abrir", { ...p, ...v }, ESPERA_AL_ABRIR_MS));
export const volvio = (q: Quien, revision: string): Promise<Respuesta> => vale().then((v) => conSesion(q, "POST", "/vuelta", { revision, ...v }, ESPERA_AL_ABRIR_MS));
/** Entró sin pasar por la página de Didit: se avisa desde dónde. Preguntar ya cuenta como llegar, así que sin vale no suma nada: null. */
export const llego = async (q: Quien): Promise<Respuesta | null> => {
  const v = await vale();
  return v.vale ? conSesion(q, "POST", "/vuelta", v, ESPERA_AL_ABRIR_MS) : null;
};
export const mostrar = (q: Quien, como: Manera): Promise<Respuesta> => conSesion(q, "POST", "/mostrar", { como });
export const borrar = (q: Quien, todo: boolean): Promise<Respuesta> => conSesion(q, "DELETE", todo ? "?todo=1" : "");
/** Sin sesión: quien hizo la revisión de otra persona quizá no tiene cuenta. */
export const anular = (red: Quien["red"], revision: string): Promise<Respuesta> => pedir(red, "POST", "/anular", null, { revision });

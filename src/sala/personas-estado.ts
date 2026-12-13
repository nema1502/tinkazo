/**
 * La pregunta que el panel de quien organiza le hace a la sala antes de cobrar una campaña de personas: si las tiene prendidas
 * y con el mismo identificador de cliente de Google (público) que el sitio. Con la sala apagada la campaña no se podría activar,
 * y con otro identificador nadie podría anotarse, así que sin un sí completo no se cobra.
 *
 * La misma respuesta trae, con algún cobro del evento prendido en la sala, lo que ella cobra por el evento: el panel lo compara
 * con lo que cobra el sitio y, si no dicen lo mismo, no cobra.
 *
 * Es un pedido sin sesión ni token, que no gasta nada en la sala. Se baja recién cuando hay un borrador de personas a la vista.
 */
import type { CobroDelEvento } from "../campana/cobro-evento";
import { clienteDeGoogleDelSitio } from "../campana/persona-bandera";
import { senalConPlazo } from "../senal-con-plazo";
import { servicioDeSala } from "./cliente";

/** Cuánto se espera la respuesta de la sala antes de darla por perdida. */
export const PLAZO_DE_PERSONAS_MS = 10_000;

/** Lo que se le puede cambiar desde afuera: en las pruebas, el pedido, la señal que corta la espera y el identificador del sitio. */
export interface DependenciasDePersonas {
  fetch?: typeof fetch;
  senal?: () => AbortSignal;
  /** El identificador de cliente de Google con que se construyó el sitio, o `null` si no abre campañas de personas. */
  cliente?: () => string | null;
}

const esObjeto = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

/** Lo que contestó la sala, ya mirado: si las personas están listas para este sitio y el campo del evento tal como vino. */
type Respuesta = { listas: boolean; evento: unknown } | "sin-respuesta" | "sin-cliente";

async function preguntar(dep: DependenciasDePersonas, servicio: string): Promise<Respuesta> {
  try {
    const delSitio = (dep.cliente ?? clienteDeGoogleDelSitio)();
    // Un sitio sin identificador no abre ninguna campaña de personas: no hay con qué comparar ni nada que preguntar.
    if (delSitio === null || delSitio === "") return "sin-cliente";
    const senal = (dep.senal ?? ((): AbortSignal => senalConPlazo(PLAZO_DE_PERSONAS_MS)))();
    const r = await (dep.fetch ?? fetch)(`${servicio}/v1/personas/estado`, { signal: senal });
    if (r.status !== 200) return "sin-respuesta";
    const x: unknown = await r.json();
    if (!esObjeto(x)) return { listas: false, evento: undefined };
    return { listas: x.prendido === true && x.cliente === delSitio, evento: x.evento };
  } catch {
    return "sin-respuesta";
  }
}

/**
 * Si la sala tiene las campañas de personas listas para este sitio: contesta 200, dice que están prendidas y su identificador de
 * Google es el del sitio. Con cualquier otra cosa (apagadas, otro identificador, una sala de antes sin la ruta, sin respuesta a
 * tiempo, o un sitio que no abre campañas de personas), no. Nunca lanza.
 */
export async function personasListas(dep: DependenciasDePersonas = {}, servicio = servicioDeSala()): Promise<boolean> {
  const r = await preguntar(dep, servicio);
  return typeof r === "object" && r.listas;
}

const ES_STROOPS = /^\d{1,20}$/u;

/**
 * Lo que la sala cobra por el evento, leído con cuidado: `en_mano` y `con_dolares` booleanos, `chico` y `grande` cifras de
 * stroops mayores que cero. Sin el campo, `null` (la sala no cobra el evento). Con otra forma, `"mal"`.
 */
export function leerElEventoDeLaSala(crudo: unknown): CobroDelEvento | null | "mal" {
  if (crudo === undefined) return null;
  if (!esObjeto(crudo)) return "mal";
  const { en_mano: enMano, con_dolares: conDolares, chico, grande } = crudo;
  if (typeof enMano !== "boolean" || typeof conDolares !== "boolean") return "mal";
  if (typeof chico !== "string" || typeof grande !== "string" || !ES_STROOPS.test(chico) || !ES_STROOPS.test(grande)) return "mal";
  const precios = { 150: BigInt(chico), 300: BigInt(grande) };
  if (precios[150] <= 0n || precios[300] <= 0n) return "mal";
  return { enMano, conDolares, precios };
}

/**
 * La misma pregunta, con lo que la sala cobra por el evento: `listas` es lo que diría `personasListas` y `evento` lo que cobra la
 * sala (`null` si no lo cobra). Sin respuesta, o con el campo del evento en otra forma, `null`: sin una respuesta clara no se
 * cobra. Un sitio sin identificador de Google no pregunta: las personas no están listas. Nunca lanza.
 */
export async function estadoDePersonas(
  dep: DependenciasDePersonas = {},
  servicio = servicioDeSala(),
): Promise<{ listas: boolean; evento: CobroDelEvento | null } | null> {
  const r = await preguntar(dep, servicio);
  if (r === "sin-cliente") return { listas: false, evento: null };
  if (r === "sin-respuesta") return null;
  const evento = leerElEventoDeLaSala(r.evento);
  return evento === "mal" ? null : { listas: r.listas, evento };
}

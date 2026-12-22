import { cuentaConectada, entradaDelEvento } from "../campana/en-curso";
import { premioDelCuadroEnIdioma } from "../campana/formato";
import type { Lang } from "../idioma";
import { leerCampanaDeSala, leerOrg } from "../sala/campana-org";
import { network } from "../stellar/config";
import type { Empresa } from "./foto";

/**
 * Lo que la foto del resultado dice de la campaña de una empresa: su nombre, su color y su logo, leídos de la campaña que está en
 * la sala que recuerda esta compu, y el premio en el idioma de la página. Se baja recién al compartir el sorteo de una campaña.
 */
export interface CampanaEnLaFoto {
  empresa: Empresa;
  premio: string;
}

/** Lo que se espera a la sala. La foto no se frena por la marca: sin respuesta sale con la de Tinkazo. */
const PLAZO_MS = 4_000;
/** Lo que se recuerda una respuesta, también la que no llegó: compartir otra vez no vuelve a esperar a una sala que no contestó. */
const RECORDAR_MS = 60_000;

type Respuesta = Awaited<ReturnType<typeof leerCampanaDeSala>> | null;
/** Lo que se le preguntó a la sala por cada sorteo: la pregunta en curso, o su respuesta hasta `vence`. */
const preguntado = new Map<string, { respuesta: Promise<Respuesta>; vence: number }>();

/** Para las pruebas: como una página recién abierta. */
export function olvidarLoPreguntado(): void {
  preguntado.clear();
}

/** La campaña de la sala, una vez por sorteo: el resultado pregunta al aparecer, y compartir usa esa misma pregunta. */
function preguntar(clave: string, leer: () => Promise<Respuesta>): Promise<Respuesta> {
  const antes = preguntado.get(clave);
  if (antes && Date.now() < antes.vence) return antes.respuesta;
  const respuesta = Promise.race([leer().catch(() => null), new Promise<null>((r) => setTimeout(r, PLAZO_MS, null))]);
  const esta = { respuesta, vence: Infinity };
  preguntado.set(clave, esta);
  void respuesta.then(() => (esta.vence = Date.now() + RECORDAR_MS));
  return respuesta;
}

/**
 * La campaña de este sorteo, o null si la sala es de otra (quien organiza puede mirar un resultado viejo con una campaña nueva
 * abierta: ese no es de ella) o si no contesta.
 */
export async function campanaEnLaFoto(raffleId: bigint, premio: string, lang: Lang): Promise<CampanaEnLaFoto | null> {
  const cuenta = cuentaConectada();
  const sala = leerOrg(localStorage, Date.now(), network.name, cuenta)?.sala;
  const entrada = sala && entradaDelEvento(network.name, sala.evento, localStorage, cuenta);
  if (!sala || !entrada || entrada.contrato !== (network.contractId ?? "")) return null;
  const id = String(raffleId);
  if (entrada.sorteo !== id && !entrada.mandados?.includes(id)) return null;
  const campana = await preguntar(`${network.name} ${sala.evento} ${id}`, () => leerCampanaDeSala(sala));
  if (!campana || typeof campana === "string") return null;
  // El sello lleva el premio siempre en español: acá va como lo lee la persona.
  return { empresa: campana.empresa, premio: campana.premioEnMano?.[lang] ?? premioDelCuadroEnIdioma(premio, lang) };
}

import { PLAZO_DEL_RELAY_MS, conPlazo } from "../pedido-con-plazo";
import { verifyRoundAsync } from "../protocol/firma";
import { QUICKNET, fetchRound, roundTime } from "../protocol/quicknet";
import { anclaDeLaRondaUnaVez, horaDeLaRonda } from "../reloj-de-la-ronda";

/**
 * El número del sorteo, traído antes de ofrecer el juego.
 *
 * La tecla decía Ver el juego apenas llegaba la hora de la ronda, sin saber si el número ya había llegado a este aparato: con la fuente
 * cortada, el toque dejaba a la sala mirando Ya casi y volvía a la página. Ahora se trae solo y se comprueba, y la tecla lo ofrece
 * recién con el número acá. El sorteo usa este mismo (`resolveBeacon` en `draw.ts`), que vuelve a comprobar su firma.
 */

/** Los que ya llegaron, comprobados. */
const llegados = new Map<number, string>();

/** En las pruebas nadie sale a la red sin pedirlo: ahí el número se da por llegado, como siempre. */
const enPruebas = (): boolean => import.meta.env?.MODE === "test";

export const firmaQueLlego = (round: number): string | null => llegados.get(round) ?? null;
export const yaLlegoElNumero = (round: number): boolean => enPruebas() || llegados.has(round);

/** Cuánto se espera entre un pedido a todas las fuentes y el siguiente. Después de la última, se sigue con ella. */
export const ESPERAS_MS = [1_000, 2_000, 5_000] as const;
/** Cuánto tarda en decirse que el número no llega: lo normal es menos de un segundo. */
export const TARDA_MS = 6_000;
/**
 * Con el sorteo ya lanzado, cuándo se empieza a mirar si es internet. Un wifi con señal y sin salida tarda cuatro segundos en darse por
 * mudo: así se sabe por qué no sale el juego antes de los ocho.
 */
export const SE_MIRA_INTERNET_MS = 3_000;
/**
 * Con internet andando y el sorteo ya lanzado, cuánto se espera antes de decir en la tarjeta del juego que tarda. Una fuente que no
 * contesta se deja a los cuatro segundos y dos después se le pide a la siguiente: con menos que esto, la sala leía un aviso de más.
 */
export const TARDA_CON_INTERNET_MS = 12_000;
/** Pasado esto hay algo que tocar: puede ser la red del lugar. Se lo sigue pidiendo igual. */
export const TARDA_DEMASIADO_MS = 5 * 60_000;

export interface Espera {
  /** Si todavía hace falta: el sorteo sigue ahí, sin lanzar. */
  sigue(): boolean;
  tarda(): void;
  tardaDemasiado(): void;
}

/** Trae el número y lo comprueba. Devuelve si llegó, o `false` si dejó de hacer falta. */
export async function traerElNumero(round: number, o: Espera, fetchFn: typeof fetch = conPlazo(fetch, PLAZO_DEL_RELAY_MS)): Promise<boolean> {
  const relojes = [setTimeout(() => o.sigue() && !llegados.has(round) && o.tarda(), TARDA_MS), setTimeout(() => o.sigue() && !llegados.has(round) && o.tardaDemasiado(), TARDA_DEMASIADO_MS)];
  const anotar = async (firma: string | null | undefined): Promise<boolean> => {
    if (!firma || !(await verifyRoundAsync(round, firma).catch(() => false))) return false;
    llegados.set(round, firma);
    if (llegados.size > 8) llegados.delete(llegados.keys().next().value as number);
    return true;
  };
  // El pedido que ya estaba esperando que nazca (`freeze.ts`) suele traerlo en centésimas. Con una ronda de hace rato no se lo arma.
  if (horaDeLaRonda() - roundTime(round) < 5) void anclaDeLaRondaUnaVez(round).then((a) => anotar(a?.firma));
  try {
    for (let i = 0; o.sigue(); i++) {
      // Se le da un instante a ese pedido antes de salir a buscarlo a las demás fuentes.
      if (i === 0) await new Promise((r) => setTimeout(r, 250));
      if (llegados.has(round)) return true;
      const r = await fetchRound(round, { attempts: QUICKNET.relays.length, delayMs: 0, fetchFn }).catch(() => null);
      if (llegados.has(round) || (await anotar(r?.signature))) return o.sigue();
      await new Promise((r) => setTimeout(r, ESPERAS_MS[Math.min(i, ESPERAS_MS.length - 1)]));
    }
    return false;
  } finally {
    for (const r of relojes) clearTimeout(r);
  }
}

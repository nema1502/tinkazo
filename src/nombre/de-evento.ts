import { network } from "../stellar/config";
import { leerEventos } from "../ui/eventos";

/**
 * De qué evento es una dirección con nombre (#854): de cuál de los de Mis sorteos, y de qué red. Así cambiarle el nombre al evento no le hace
 * perder su dirección, dos que se llaman igual tienen cada uno la suya, y el ensayo en Prueba no se confunde con el evento de verdad.
 */
const FORMA = /^evento:(testnet|mainnet):([^:]+)$/;
export const claveDelEvento = (id: string, red: string = network.name): string => `evento:${red}:${id}`;
export const esClaveDeEvento = (de: string): boolean => FORMA.test(de);
/** Es de un evento de Prueba, y no de Oficial. */
export const esDePrueba = (de: string): boolean => FORMA.exec(de)?.[1] === "testnet";
/** Cómo se llama ese evento, para decirlo. Vacío si ya no está. Las de antes traen el nombre mismo. */
export function nombreDeSuClave(de: string): string {
  const m = FORMA.exec(de);
  return m ? (leerEventos(m[1] as string).find((e) => e.id === m[2])?.nombre ?? "") : de.replace(/^evento:/, "");
}

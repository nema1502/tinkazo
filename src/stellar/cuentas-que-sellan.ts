import type { NetworkName } from "./config";

/**
 * Las cuentas por donde pasan los sellos y los sorteos de Tinkazo, por red. Son
 * públicas: están en cada transacción, y son las mismas que publica
 * `docs/metricas/caminos.json` (sin las que ahí dicen `prueba`).
 *
 * Sirven para leer una noche en el historial de la red cuando el contrato ya no la
 * guarda (`historial-noche.ts`): Horizon lista las transacciones de una cuenta, y
 * un sello no siempre sale de la cuenta que lo autoriza.
 *
 * - `paga`: la cuenta de comisiones del servicio. Paga los sellos de las cuentas
 *   comunes y envuelve los de la llave.
 * - `selladoras`: de donde salen los sellos con la llave. La organizadora es una
 *   cuenta de contrato, que no tiene historial propio.
 * - `sorteadoras`: las que mandan el sorteo por el servicio. Por ellas se sabe si un
 *   sello del historial se sorteó.
 *
 * Una organizadora con su propia cuenta de Stellar sella desde ella: esa se suma
 * aparte (`cuentasDeLaNoche`).
 */
export const CUENTAS_QUE_SELLAN: Record<NetworkName, { paga: string[]; selladoras: string[]; sorteadoras: string[] }> = {
  mainnet: {
    paga: ["GAFEWZYBN2UNAEL7CSGEH24NCWUQLFTYM4YFWHNV5GISN7DJW36QLRYK"],
    selladoras: ["GANI2NEENDLM6ZATXKFJ4DM5J63BCOUAY2XAFQQUSNVRIKESRYL7VEYH", "GDHRH6TSWXSO7BJNOSOZPODFNJVCAE3QB7EKCFEAZ5AFZBNE6V27W6VU"],
    sorteadoras: ["GA3BYBWZ7NA23EV4G7DJBVYAN7DRLLW6PGHRSHSLHGHNBR4U7E2T7S4U"],
  },
  // La red de prueba se reinicia y cada corrida local crea sus selladoras: acá queda solo la que paga.
  testnet: {
    paga: ["GALXYDWHICOPBU5PYAVKNFOT7EDSHUAKJPQPPV5OUAVRDTCVHXBPIPOH"],
    selladoras: [],
    sorteadoras: [],
  },
};

const ES_CUENTA_COMUN = /^G[A-Z2-7]{55}$/;

/**
 * Las cuentas que se leen para la noche de una organizadora: la suya si es una cuenta común, las selladoras, las
 * sorteadoras y al final la que paga, que es la que más páginas tiene (ve a todas las organizadoras). Sin repetir.
 */
export function cuentasDeLaNoche(red: NetworkName, organizer: string): string[] {
  const c = CUENTAS_QUE_SELLAN[red];
  const propia = ES_CUENTA_COMUN.test(organizer) ? [organizer] : [];
  return [...new Set([...propia, ...c.selladoras, ...c.sorteadoras, ...c.paga])];
}

/*
 * Estas cuentas no alcanzan nunca para ver todos los sellos de una organizadora: un `seal` lo puede mandar cualquier
 * cuenta con la autorización de la organizadora adentro, y Horizon no lo lista en ninguna de estas. Por eso la noche
 * leída del historial nunca se da por completa (`historial-noche.ts`).
 */

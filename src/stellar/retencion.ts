import type { NetworkName } from "./modo-valor";

/**
 * Cuánto guarda el contrato cada sorteo, en segundos: 7 días en la red de prueba y 120 en la principal. Pasado eso, un sello puede no estar más en
 * él aunque otro de esa noche siga: el que se cerró antes vence antes.
 */
export const RETENCION_DEL_CONTRATO_S: Record<NetworkName, number> = { testnet: 7 * 86_400, mainnet: 120 * 86_400 };

import { t } from "../i18n";
import { hayModoOficial, network } from "../stellar/config";

/**
 * Las bases de un sorteo de Prueba empiezan diciéndolo, como el mensaje que se comparte (`modos/mensajes.ts`): se pegan en un grupo,
 * lejos de la página que lo dice arriba. `sellado` es si el sorteo ya tiene su número: uno que se cerró sin sello no está en
 * ninguna red, y sus bases ya cuentan que nadie más lo puede atestiguar. Sin el modo Oficial a la vista no hay qué distinguir.
 */
export const conMarcaDePrueba = (bases: string, sellado = true): string =>
  sellado && hayModoOficial && network.name === "testnet" ? `${t("msgPrueba")}\n${bases}` : bases;

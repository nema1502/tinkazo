import { getLang } from "../i18n";
import { duraPorPremio, paceSeconds, type Pace } from "../state";

const POR_PREMIO = { es: "por premio", en: "per prize" } as const;

/**
 * Lo que dura con ese ritmo: 41 s, o 41 s por premio si cada uno sale en su juego. Sin aclararlo, quien calcula el tiempo de su evento
 * con el selector se queda corto. El total de todos los juegos lo dice la tarjeta de la ventana de los premios (`mundo/como-salen-ventana.ts`).
 */
export const duracionDicha = (p: Pace): string => `${paceSeconds(p)} s${duraPorPremio() ? ` ${POR_PREMIO[getLang()]}` : ""}`;

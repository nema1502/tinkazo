/**
 * Lo que hace falta saber para ofrecer Ver el video (#748): si el aparato puede armarlo y si ese sorteo lo tiene. No baja nada, así que
 * las páginas lo preguntan antes y el botón sale en el mismo paso que lo demás.
 */

import { esLineaDePersona } from "../../campana/forma-persona";
import { ES_CUENTA } from "../../equipos/modelo";
import { isSecretSanta } from "../../modos/amigo";
import { isTurnOrder } from "../../modos/turnos";
import { esSinSello } from "../../protocol/proof";
import { caminoDelVideo, MEDIDAS_DEL_VIDEO } from "../../video-camino";
import { seGrabaEnVivo } from "./sonido-del-toque";

let puede: Promise<boolean> | null = null, sabido = false;
/** Si este aparato puede armar un video. Donde no, no aparece ningún botón: queda la foto. */
export const sePuede = (): Promise<boolean> => (puede ??= caminoDelVideo(MEDIDAS_DEL_VIDEO.vertical).then((c) => {
  seGrabaEnVivo(c === "grabador");
  return (sabido = c !== null);
}, () => false));
/** Lo mismo, si ya se preguntó y contestó que sí. */
export const yaSePuede = (): boolean => sabido;

/** Si hay a quién festejar: los turnos y el Amigo secreto no tienen ganadores que mostrar. */
export const hayAQuienFestejar = (lineas: number, ganan: number, premio: string): boolean => ganan > 0 && !isTurnOrder(lineas, ganan, premio) && !isSecretSanta(lineas, ganan, premio);

/** Lo que hace falta de un sorteo para saber si tiene video. */
export interface SorteoParaVer {
  readonly names: readonly string[];
  readonly ganadores: readonly string[];
  readonly prize?: string | undefined;
  readonly sinSello?: unknown;
  readonly net?: unknown;
  readonly contract?: unknown;
  readonly id?: unknown;
}

/** Los turnos, el Amigo secreto, uno sin sello y una lista con cuentas o códigos en lugar de nombres no tienen video. */
export const tieneVideo = (s: SorteoParaVer): boolean =>
  hayAQuienFestejar(s.names.length, s.ganadores.length, s.prize ?? "") && s.ganadores.every((g) => s.names.includes(g)) && !esSinSello(s) && !s.names.some((n) => ES_CUENTA.test(n) || esLineaDePersona(n));

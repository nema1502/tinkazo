import { app } from "../state";

/**
 * Desde que se sella hasta que se cierra el resultado en grande no se ofrece nada nuevo (docs/ux.md, principio 9). La invitación y la
 * lista en grande también se abren ahí: entonces va la dirección que ya había, y nada para elegir ni para contar.
 */
export const enElMomento = (): boolean => !!document.querySelector(".pantalla, .espera") || (!!app.frozen && !app.drawn);

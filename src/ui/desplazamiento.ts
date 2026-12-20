import { motionReduced } from "../state";

/**
 * Cómo se desplaza la página hasta algo que hay que mostrar: deslizando, salvo que la persona haya pedido menos
 * movimiento en su sistema, que entonces salta sin animación (issue #657). La preferencia la lee `motionReduced`,
 * la misma que miran los juegos.
 */
export const desplazamiento = (): ScrollBehavior => (motionReduced() ? "auto" : "smooth");

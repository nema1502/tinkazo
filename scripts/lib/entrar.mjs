/**
 * El botón de entrar, para los auditores (13 de noviembre de 2026).
 *
 * Los guiones abrían la lista de entrar tocando el primer botón de la caja de la cabecera (`#wallet-box button`). Con los
 * modos, el primer botón de esa caja es el de Prueba u Oficial, y tocarlo abre la hoja que pregunta en qué modo se sortea:
 * la ventana de ingreso nunca aparecía y todo lo que se mide después de entrar quedaba sin medir.
 *
 * Lo que distingue al botón de entrar es el estado que lleva el chip de la cuenta (`src/ui/cuenta-chip.ts`):
 * `data-estado="fuera"`. Es el mismo marcador que el sitio usa para elegir qué dibujar, así que nadie lo cambia sin
 * querer, y la prueba de este archivo lo arma con el chip de verdad. Dentro, conectando y retomando llevan otro estado:
 * mientras la cuenta no esté afuera, el botón de entrar no existe y las esperas no se adelantan.
 *
 * Primero el botón del cuadro de la herramienta (`#gate`, el de «Entrar» que aparece al pedir la cuenta) y, si no está,
 * el de la cabecera. Es el mismo orden de siempre, con el chip bien elegido. El botón del cuadro cuenta solo si se ve:
 * con la puerta escondida (`display:none`, como en la demostración o en el ensayo) el botón sigue en el documento pero
 * no tiene rectángulos, tocarlo no hace nada, y el auditor se quedaba esperando una ventana que nunca se abría. Se mira
 * `getClientRects().length` del botón: vale cero si él o cualquiera de sus padres está escondido.
 *
 * Son expresiones de JavaScript para `page.eval` y `page.waitFor`: se evalúan en la página.
 */

/** El chip de la cabecera cuando la cuenta está afuera: el botón «Entrar». */
export const SELECTOR_CHIP_ENTRAR = "#wallet-box .cuenta-chip[data-estado='fuera']";

/** El cuadro de la herramienta que pide la cuenta. Tiene un solo botón, el de entrar. */
export const SELECTOR_BOTON_DEL_CUADRO = "#gate button";

/**
 * El botón de entrar: el del cuadro de la herramienta si se ve y, si no, el de la cabecera. `null` si no hay ninguno.
 * Un botón sin rectángulos (la puerta escondida) no se toma.
 */
export const BOTON_ENTRAR_JS = `((() => { const p = document.querySelector(${JSON.stringify(SELECTOR_BOTON_DEL_CUADRO)}); return (p && p.getClientRects().length > 0 ? p : null) || document.querySelector(${JSON.stringify(SELECTOR_CHIP_ENTRAR)}); })())`;

/** Verdadero cuando hay un botón de entrar para tocar. Para `page.waitFor`. */
export const HAY_BOTON_ENTRAR_JS = `!!${BOTON_ENTRAR_JS}`;

/** La ventana de entrar, y el botón de la cuenta de prueba, que en Prueba está a la vista. Al entrar, el recibimiento usa la misma capa. */
export const SELECTOR_CUENTA_DE_PRUEBA = "[data-cuenta-de-prueba]";

/** Verdadero cuando la ventana de entrar está abierta. Para `page.waitFor`. */
export const HAY_VENTANA_JS = "!!document.querySelector('.ent-velo.in-ventana')";

/** Toca Cuenta de prueba. Devuelve `true` si estaba a la vista. Para `page.eval`. */
export const TOCAR_CUENTA_DE_PRUEBA_JS = "(() => { const b = document.querySelector('[data-cuenta-de-prueba]'); if (!b || b.closest('[hidden]')) return false; b.click(); return true; })()";

/** Verdadero cuando ya se entró: con la cuenta puesta, sin ninguna ventana y con el recibimiento terminado. Para `page.waitFor`. */
export const YA_ENTRO_JS = "!document.querySelector('.modal-back, .ent-velo') && !!document.querySelector('#wallet-box .hello')";

/** Toca el botón de entrar. Devuelve `true` si lo tocó y `false` si no había ninguno. Para `page.eval`. */
export const TOCAR_ENTRAR_JS = `(() => { const b = ${BOTON_ENTRAR_JS}; if (!b) return false; b.click(); return true; })()`;

/**
 * Verdadero cuando la herramienta está armada y a la vista. Para `page.waitFor`. No alcanza con que la página cargue: la herramienta baja
 * aparte, sus botones ya están en el HTML y, hasta que llega, tocarlos no hace nada.
 */
export const HERRAMIENTA_ARMADA_JS = "document.readyState === 'complete' && document.body.dataset.vista === 'app'";

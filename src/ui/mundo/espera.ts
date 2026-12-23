/**
 * Lo que se ve mientras baja el mundo (#773), o lo del stand al entrar a uno (`data-mundo-viene`, mundo.ts). Lo pide la bandera
 * (`bandera.ts`) aparte y solo prendida: quien no la tiene no lo baja.
 */
const PUNTOS = ['body[data-mundo="1"][data-vista="app"]:not([data-mundo-listo])::before', "body[data-mundo-viene]::before"];
/** Con menos movimiento, o con las animaciones apagadas, aparecen igual a las tres décimas y quedan quietos. */
const quietos = (puntos: string): string => `${puntos} { opacity: .5; animation: mundo-esta 1ms .3s backwards; }`;
/** Mientras se espera, y recién a las tres décimas, tres cuadraditos dicen que algo viene: nadie mira una pantalla vacía.
 * Cuelgan de la página y no de la herramienta, que mientras bajan sus hojas está transparente (`styles.css`, `data-estilos`). */
export const SE_ESTA_ARMANDO = `
@keyframes mundo-viene { 0%, 100% { opacity: 0; } 50% { opacity: .7; } }
@keyframes mundo-esta { 0%, 100% { opacity: 0; } }
${PUNTOS.map((puntos) => `${puntos} { content: ""; position: fixed; left: calc(50% - 7px); top: 45%; width: 14px; height: 14px; background: currentColor; box-shadow: -28px 0, 28px 0; animation: mundo-viene 1s ease-in-out .3s infinite backwards; }
@media (prefers-reduced-motion: reduce) { ${quietos(puntos)} }
html[data-mov="apagado"] ${quietos(puntos)}`).join("\n")}`;

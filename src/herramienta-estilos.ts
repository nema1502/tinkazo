/**
 * Las hojas de la herramienta: la de sus avisos, la de la pestaña Sortear, la de la ficha, la del movimiento y los dibujos de la mesa (#626), en este orden, después de styles.css. Bajan recién
 * cuando se abre la herramienta (`herramienta-carga.ts`): la portada y el celular de quien mira el show no las descargan.
 * Todas sus reglas cuelgan de la vista de la herramienta (`body[data-vista="app"]`), así que llegar después no cambia nada más.
 */
import "./avisos-de-la-herramienta.css";
import "./herramienta.css";
import "./ficha.css";
import "./movimiento.css";
import "./iconos-mesa.css";

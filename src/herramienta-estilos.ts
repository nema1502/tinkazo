/**
 * Las hojas de la herramienta: la de la pestaña Sortear y la de la ficha, en este orden, después de styles.css. Bajan recién
 * cuando se abre la herramienta (`herramienta-carga.ts`): la portada y el celular de quien mira el show no las descargan.
 * Todas sus reglas cuelgan de la vista de la herramienta (`body[data-vista="app"]`), así que llegar después no cambia nada más.
 */
import "./herramienta.css";
import "./ficha.css";

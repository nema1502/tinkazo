import { equiposActivo } from "./bandera";

/**
 * El botón que abre la herramienta con el registro de equipos a la vista (Sorteo para eventos). Con la bandera apagada la
 * herramienta no ofrece el registro: la sección del botón se esconde entera, título incluido.
 */
export function esconderLaEntradaDeEquipos(doc: Document, activo: boolean = equiposActivo()): void {
  const seccion = doc.getElementById("btn-equipos")?.closest("section");
  if (seccion) seccion.hidden = !activo;
}

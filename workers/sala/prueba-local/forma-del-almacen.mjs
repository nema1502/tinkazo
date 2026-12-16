/** Las tablas que nacen con Tus campañas y cuya ausencia esperaba la prueba de la forma anterior. */
export const TABLAS_NUEVAS = ["campanas_de_cuenta", "tomas", "eventos_sellados", "cuenta_ritmo"];

/**
 * Decide qué comprobaciones de la forma anterior aplican según lo que dejó escrito la versión de partida. Las decisiones
 * son independientes porque las columnas, las tablas y la ronda del sello no tienen que haber llegado en la misma versión.
 * `salas` contiene los registros de clave y valor leídos de cada sala.
 */
export function comprobacionesDeLaFormaVieja({ columnas, tablas, salas }) {
  const eventosSinColumnaDuena = !columnas.includes("duena");
  return {
    eventosSinColumnasNuevas: eventosSinColumnaDuena && !columnas.includes("revisada"),
    tablasNuevasAusentes: TABLAS_NUEVAS.every((tabla) => !tablas.includes(tabla)),
    salasSinRondaSello: salas.every((sala) => !("ronda_sello" in sala)),
    eventosSinColumnaDuena,
  };
}

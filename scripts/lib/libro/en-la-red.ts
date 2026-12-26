/** Lo que el libro en la red de prueba usa del sitio, junto. Lo carga Vite (ensayo-v3/cargar.mjs). Acá no se escribe ninguna regla. */
export * from "../noche-v3/aplicacion";
export { auditBook } from "../../../src/protocol/v3/auditoria-del-libro";
export { ORDER_LABELS, anyoneClosesAt, basesText, bookId, bookKey, closingOf, openingOf } from "../../../src/protocol/v3/libro";
export { recount } from "../../../src/protocol/v3/rehacer-del-libro";
export { peopleByLine } from "../../../src/protocol/v3/reglas";
export { delHistorial, firmaDeLaRonda, mirarElLibro } from "../../../src/stellar/v3/libro";

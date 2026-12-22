/**
 * El evento del contrato v3 para las pantallas: armarlo, planear una tanda, mandarla y seguirla. Baja con `import()` y solo si hay un
 * evento v3 (`src/stellar/v3/bandera.ts`). No depende de ninguna pantalla.
 */
export * from "./cuaderno";
export * from "./estado";
export * from "./etiqueta";
export * from "./fila";
export * from "./firmantes";
export * from "./guardado";
export * from "./lineas";
export * from "./mandar";
export * from "./personas";
export * from "./plan";
export * from "./sal-del-evento";
export { relojDelAparato, type Reloj } from "./resolver";

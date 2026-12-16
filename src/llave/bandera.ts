/**
 * `VITE_LLAVE`: la llave de quien organiza en el sitio. Nace apagada.
 *
 * Tres valores: sin definir o vacía (apagada, el armado no lleva el módulo), `1` (la red principal, solo en tinkazo.app) y
 * `prueba` (la red de prueba, solo en localhost contra un portero local). Cualquier otro valor frena el armado
 * (`en-el-build.ts`). No hay parámetro de dirección que la prenda.
 *
 * Archivo mínimo a propósito, sin importar nada: lo pueden leer las pantallas sin bajar el módulo. El entorno entra como
 * argumento para probarlo. La carga del módulo NO usa esta función: `carga.ts` lee el literal de `import.meta.env`, que es
 * lo que deja al armado borrar el `import()` con la llave apagada.
 */
export type ArmadoDeLlave = "1" | "prueba";

/** El valor de la bandera en este armado, o null si está apagada. */
export function armadoDeLlave(env?: Record<string, unknown>): ArmadoDeLlave | null {
  const valor = env ? env.VITE_LLAVE : import.meta.env.VITE_LLAVE;
  return valor === "1" || valor === "prueba" ? valor : null;
}

/** La red en la que sella la llave de este armado: la principal con `1`, la de prueba con `prueba`, y null apagada. */
export function redDeLaLlave(env?: Record<string, unknown>): "mainnet" | "testnet" | null {
  const armado = armadoDeLlave(env);
  return armado === "1" ? "mainnet" : armado === "prueba" ? "testnet" : null;
}

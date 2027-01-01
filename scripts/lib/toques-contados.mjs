/**
 * Cómo se cuentan los toques de la persona en el auditor de flujo: lo que de verdad pasó (clics de confianza y pedidos de la
 * passkey) comparado con la lista de diseño de `src/ingreso/toques.ts`. No importa nada: la leen el auditor y sus pruebas.
 */

/** Desde acá para arriba, Pegar la lista está a la vista y no hace falta abrir la ventana de la gente. */
export const CON_PEGAR_A_LA_VISTA_PX = 1100;

export const esAngosto = (ancho) => ancho < CON_PEGAR_A_LA_VISTA_PX;

/** Las pantallas en las que se cuentan los toques: etiqueta, ancho, alto, densidad y si es un celular. */
const PANTALLAS_DE_TOQUES = [
  ["compu", 1362, 632, 1, false],
  ["tableta", 1024, 560, 1, false],
  ["celular", 390, 844, 2, true],
];
/** Los nombres con que el resto del auditor llama a esas mismas pantallas. */
const TAMBIEN = { "laptop-100": "compu", "tablet-h": "tableta" };

/**
 * Qué pantallas y qué temas recorre `--toques` con lo que se le pidió, o `error` con lo que se puede pedir. Sin pedir nada van las tres, en oscuro. Un nombre
 * que acá no se mide es un error y no se saltea: si no, el auditor terminaba bien sin haber contado un solo toque.
 */
export function queRecorrer(vistas, temas) {
  const nombres = vistas.map((v) => TAMBIEN[v] ?? v), malas = vistas.filter((_, i) => !PANTALLAS_DE_TOQUES.some((p) => p[0] === nombres[i])), malos = temas.filter((t) => t !== "dark" && t !== "light");
  if (malas.length || malos.length) return { error: `uso con --toques: --vistas ${PANTALLAS_DE_TOQUES.map((p) => p[0]).join(",")} --temas dark,light (no va: ${[...malas, ...malos].join(", ")})`, vistas: [], temas: [] };
  return { error: "", vistas: PANTALLAS_DE_TOQUES.filter((p) => !nombres.length || nombres.includes(p[0])), temas: temas.length ? [...new Set(temas)] : ["dark"] };
}

/**
 * Qué listas de `src/ingreso/toques.ts` se miden, según las banderas que el armado deja en `banderas.json` (null si no se pudo leer): con
 * el permiso por horas son otras dos.
 */
export function recorridosDelArmado(banderas) {
  const permiso = banderas?.VITE_PERMISO === "1";
  return { permiso, primera: permiso ? "PRIMERA_VEZ_CON_PERMISO" : "PRIMERA_VEZ", segunda: permiso ? "CON_EL_PERMISO" : "CON_LA_CUENTA_LISTA" };
}

/**
 * El resumen de un recorrido medido: cuántos clics de la persona y cuántos pedidos de la passkey se vieron hasta quedar sellada,
 * contra lo que dice la lista de diseño para ese ancho. `coincide` es falso si sobra o falta un toque o un desbloqueo.
 */
export function resumenDelRecorrido({ ancho, clics, desbloqueos, esperados }) {
  const toquesEsperados = esperados.toques;
  const desbloqueosEsperados = esperados.desbloqueos;
  return {
    ancho,
    angosto: esAngosto(ancho),
    toques: clics,
    desbloqueos,
    toquesEsperados,
    desbloqueosEsperados,
    coincide: clics === toquesEsperados && desbloqueos === desbloqueosEsperados,
  };
}

/** La frase que va a docs/ux.md y al resumen del auditor. */
export function textoDeToques(r) {
  return `${r.toques} toques y ${r.desbloqueos} desbloqueos`;
}

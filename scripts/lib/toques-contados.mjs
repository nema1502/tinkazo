/**
 * Cómo se cuentan los toques de la persona en el auditor de flujo: lo que de verdad pasó (clics de confianza y pedidos de la
 * passkey) comparado con la lista de diseño de `src/ingreso/toques.ts`. No importa nada: la leen el auditor y sus pruebas.
 */

/** Desde acá para arriba, Pegar la lista está a la vista y no hace falta abrir la ventana de la gente. */
export const CON_PEGAR_A_LA_VISTA_PX = 1100;

export const esAngosto = (ancho) => ancho < CON_PEGAR_A_LA_VISTA_PX;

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

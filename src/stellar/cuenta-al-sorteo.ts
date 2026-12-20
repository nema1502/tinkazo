import { ingresoPropioALaVista } from "../ingreso/bandera";

/**
 * `VITE_CUENTA_AL_SORTEO`: el paso «Dejá tu cuenta lista» se abre antes del primer sello oficial y no al entrar.
 *
 * Nace apagada. Vale solo con el valor exacto `1` y solo en la red principal: sin definir, con cualquier otro valor o en
 * Prueba, el paso se abre como siempre (al entrar y al retomar la sesión) y con sus textos de siempre. No hay parámetro
 * de dirección que la prenda: apagada, el sitio es el mismo para todos.
 *
 * Prendida no saca ninguna de las dos partes del paso (crear la cuenta y dejarle una forma de recuperarla): cambia
 * cuándo aparecen, que el paso se puede cerrar con Volver y lo que dice (`cuenta-lista-al-sorteo.ts`).
 *
 * Es un archivo mínimo a propósito, sin importar nada más que la bandera del ingreso propio: la red la pasa quien llama y el entorno entra como argumento, así
 * se prueba solo y apagada no depende de nada.
 */
export function cuentaAlSorteo(red: string, env?: Record<string, unknown>): boolean {
  // Con el ingreso propio (#557) el paso de la cuenta del proveedor va al entrar, nunca al sellar: el momento del sorteo no se
  // interrumpe. Detrás del literal, el armado sin la bandera borra esta línea.
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && !env && ingresoPropioALaVista()) return false;
  return red === "mainnet" && (env ? env.VITE_CUENTA_AL_SORTEO : import.meta.env.VITE_CUENTA_AL_SORTEO) === "1";
}

/**
 * Cerrar la sesión para entrar con otra cuenta (`cerrarSesion` con `paraCambiar`, `wallet-ui.ts`), y si se puede seguir. Lo usan todos los
 * lugares que ofrecen otra cuenta.
 */

/** El motivo con que `cerrarSesion` no cierra: otra pestaña está sorteando o pagando con esa cuenta (#718). El aviso ya lo dijo. */
export const LA_USA_OTRA_PESTANA = "salir-pendiente";

export const laUsaOtraPestana = (e: unknown): boolean => e instanceof Error && e.message === LA_USA_OTRA_PESTANA;

/**
 * Devuelve si se sigue: abrir la ventana de entrar, o recargar. `false` si otra pestaña usa la cuenta: la sesión sigue adentro, y quien
 * llama deja a la persona donde estaba, con su botón para probar de nuevo. Cualquier otro fallo al cerrar no la frena.
 */
export async function cerrarParaCambiar(cerrarSesion: (opciones: { paraCambiar: boolean }) => Promise<void>): Promise<boolean> {
  try {
    await cerrarSesion({ paraCambiar: true });
    return true;
  } catch (e) {
    return !laUsaOtraPestana(e);
  }
}

/**
 * Cambiar de cuenta desde una ventana que se cierra al irse. `alSalir` corre en el mismo toque, sin esperar a la red: con el proveedor
 * lento, la ventana quedaba a la vista con su botón activo y cada toque cerraba y abría otra vez. Si otra pestaña usa la cuenta no
 * corre: el aviso lo dice y la ventana queda, con su botón. `entrar` abre la entrada cuando la sesión terminó de cerrarse.
 */
export async function cambiarDesdeUnaVentana(o: { frena: () => boolean; cerrarSesion: Parameters<typeof cerrarParaCambiar>[0]; alSalir: () => void; entrar: () => void }): Promise<void> {
  const sigue = !o.frena();
  if (sigue) o.alSalir();
  if ((await cerrarParaCambiar(o.cerrarSesion)) && sigue) o.entrar();
}

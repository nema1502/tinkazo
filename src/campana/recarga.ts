import { recargarPagina } from "../se-va";
/**
 * Probar de nuevo cuando la sala guarda una campaña que esta página no sirve (otra red, otro evento o una campaña que no se lee).
 * Pedirla otra vez traería lo mismo, pero una versión vieja de esta página guardada en el navegador sí se arregla recargando. Se
 * recarga una sola vez por sala y por pestaña: si la página vuelve y sigue igual, ya no se recarga y cada toque vuelve a pedir la
 * campaña a la sala (quien organiza la puede arreglar mientras se espera), con Cargando a la vista desde el toque y, si sigue igual,
 * la línea que dice a quién avisar. Sin esto, el botón recargaría para siempre, y sin ese botón la persona quedaría sin ninguna acción.
 *
 * Va en su propio archivo porque solo se baja si se toca ese botón: la entrada de la página del celular no lo lleva.
 */

const CLAVE_DE_LA_RECARGA = "tinkazo-recarga";

/**
 * Recarga la página la primera vez y, si ya se recargó por esta sala, llama a `pedir` en vez de recargar: pide la campaña otra vez, y
 * eso pinta Cargando en el mismo toque y, si falla, vuelve a la pantalla de antes. Repintar esa pantalla sin pedir nada sería un
 * toque sin respuesta. Sin almacén de la pestaña no se puede saber si ya se recargó: ahí tampoco se recarga, para que la persona
 * nunca quede en un ciclo.
 */
export function probarOtraVez(
  sala: string,
  pedir: () => void,
  recargar: () => void = recargarPagina,
  almacen: () => Storage = () => sessionStorage,
): void {
  let sePuedeRecargar = false;
  try {
    const a = almacen();
    if (a.getItem(CLAVE_DE_LA_RECARGA) !== sala) {
      a.setItem(CLAVE_DE_LA_RECARGA, sala);
      sePuedeRecargar = true;
    }
  } catch {
    // Sin almacén no hay marca: no se recarga.
  }
  if (sePuedeRecargar) recargar();
  else pedir();
}

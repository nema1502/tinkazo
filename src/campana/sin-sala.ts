/**
 * Lo que participar.html muestra sin la sala de un evento: la demostración (`?demo=campana`) y la vista para quien arma una campaña.
 *
 * Va en su propio archivo por el peso de la entrada, que baja cada celular. Por cada `import()` el armado escribe los nombres de todo
 * lo que arrastra, y los de estos dos caminos viajan acá, con quien los usa. Quien escanea el QR de un evento no baja nada de esto.
 */

import { onLangChange, setLang } from "../idioma";
import { network } from "../stellar/config";
import type { DepsDelCelular } from "./celular";
import type { BaseDelCelular } from "./conectar";

/** El modo vista: baja la vista y la deja escuchando. `alMontar` corre cuando llega la primera campaña. */
export async function escucharVista(raiz: HTMLElement, base: BaseDelCelular, alMontar: () => void): Promise<void> {
  const m = await import("./vista-previa");
  m.montarVistaEnLaPagina({ raiz, base, cambiarIdioma: setLang, alCambiarIdioma: onLangChange, red: network.name, alMontar });
}

/** La demostración, lista para montar en la pantalla que pide `estado`. Sus dos partes bajan juntas. */
export async function depsDeEjemplo(base: BaseDelCelular, estado: string | null): Promise<DepsDelCelular> {
  const [ejemplo, demostracion] = await Promise.all([import("./ejemplo"), import("./demostracion")]);
  return demostracion.depsDeDemostracion(base, ejemplo.campanaDeEjemplo(Date.now()), estado);
}

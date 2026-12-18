/**
 * El módulo de la llave en el sitio, sin ninguna fila de red. Lo baja `carga.ts` con su único `import()`, a través del punto
 * de entrada de la red del armado (`modulo-principal.ts` con `VITE_LLAVE=1`, `modulo-de-prueba.ts` con `prueba`), que le suma
 * su fila. Con la llave apagada el armado no lleva nada de esto.
 *
 * Lo que llaman las pantallas (paquete de pantallas) y el ingreso propio:
 * - `contextoDelArmado()` (del punto de entrada): la red, el RP ID, el desplegador y el portero de este armado y esta página,
 *   o null (falla cerrado).
 * - Preparar el aparato: `prepararAparato` (con `credencialesQueExcluir` para lo que no se registra de nuevo),
 *   `seguirCreacion` (también para la creación a medias que dejó una recarga, `creacionPendiente`), `volverAComprobar` y
 *   `usarLlaveExistente`.
 * - Sellar: `prepararSello` y `refrescarLectura` antes del toque; `alTocarSellar` en el toque; `mandarSello` para Probar de
 *   nuevo con la misma firma; `resolverSelloIncierto` para preguntar por un sello que pudo haber salido.
 * - El estado del aparato, por red (`estado`), y el cliente de las rutas (`crearClientePortero`).
 * - El cupón y la compra con la llave (`loCompradoConLaSesion`, #552), con la forma de las pantallas de la cuenta de Google.
 * - El ingreso con Google propio: `montarP0a` (la pantalla) o `montarIngreso` (solo el botón, con el desafío del portero como
 *   `nonce`); `tokenParaElToque` adentro del toque de Preparar y `tokenParaMandar` para marcar perdida; la sesión del portero
 *   en la pestaña (`sesionGuardada`, `recordarSesion` con el `cierreDeAhora` de antes del pedido, `olvidarSesiones`,
 *   `estadoConSesion`); los textos (`textoDeLaLlave`).
 */
import { HORIZON_URLS, RPC_LISTAS } from "../stellar/config";
import { configDelPortero } from "../stellar/patrocinio-config";
import { armadoDeLlave } from "./bandera";
import { crearClientePortero, type ClientePortero } from "./portero-llave";
import type { RedDeLlave } from "./red-base";
import { clienteDeGoogleDelArmado, desplegadorDelArmado, rpIdDelArmado } from "./red-del-armado";
import { rpDeLaLlave, type RpDeLaLlave } from "./rp";
import { crearLlamadorRpc, type LlamadorRpc } from "./rpc-llave";

export { creacionDeLaGuardada, creacionPendiente, credencialesQueExcluir, prepararAparato, seguirCreacion, usarLlaveExistente, volverAComprobar, ESPERA_DE_CREACION_MS } from "./aparato";
export type { ComprobacionPendiente, ContextoDelAparato, CreacionPedida, ParDeLaLlave, PedidoDePreparar, ResultadoDePreparar, SesionDelPortero } from "./aparato";
export { caminoDeSello } from "./camino";
export type { Camino, DatosDelCamino } from "./camino";
export { controlEnVivo } from "./control-vivo";
export { alTocarSellar, mandarSello } from "./desbloqueo";
export type { ListaParaSellar, ResultadoDelEnvio, ResultadoDelToque, SelloFirmado } from "./desbloqueo";
export { revisarAparato } from "./dispositivo";
export * as estado from "./estado";
export { comprobarCreacion, confirmarNacimiento } from "./nacimiento";
export { nombreVisible } from "./nombre-visible";
export { buscarLlaveEnElEstado, crearClientePortero, resolverSelloIncierto } from "./portero-llave";
export { loCompradoConLaSesion } from "./comprado";
export type { LoCompradoDeLaLlave } from "./comprado";
export { prepararSello, refrescarLectura, sigueListo } from "./revision";
export type { SelloPreparado } from "./revision";
export { leerUltimoLedger } from "./rpc-llave";
export { MARGEN_PARA_CREAR_MS, montarIngreso, tokenParaElToque, tokenParaMandar, vigenciaDelToken } from "./ingreso";
export type { FallaConSalida, FallaDelIngreso, FaseDelIngreso, IngresoListo, IngresoMontado, OpcionesDelIngreso, TokenDeGoogle } from "./ingreso";
export { CLAVE_DE_LA_FALLA, montarP0a } from "./p0a";
export type { LugaresDeP0a, OpcionesDeP0a, P0aMontada } from "./p0a";
export { cierreDeAhora, estadoConSesion, guardarSesion, olvidarSesion, olvidarSesiones, recordarSesion, sesionGuardada } from "./sesion";
export type { EstadoConSesion, SesionGuardada } from "./sesion";
export { TEXTOS_LLAVE, textoDeLaLlave } from "./textos";
export type { ClaveDeLaLlave } from "./textos";
export { crearLlaveDeLaPagina, hayPantallaAbierta, laLlaveDeLaPagina } from "./pagina";
export type { AccionesDeLaPagina, DatosDeLaPagina, DesenlaceDelSello, EstadoDelBoton, LlaveDeLaPagina, ResolverDelSello } from "./pagina";
export type { Fallo } from "./fallos";

/** Todo lo de la red y la página que hace falta para la llave, ya resuelto. */
export interface ContextoDeLaLlave {
  fila: Readonly<RedDeLlave>;
  rp: RpDeLaLlave;
  desplegador: string;
  cliente: ClientePortero;
  rpc: LlamadorRpc;
  horizon: string;
  rpcUrls: readonly string[];
  /**
   * El cliente de Google del armado, o null. Sin él no se arma P0a (`montarP0a` falla con `sin-cliente`) y no se ofrece
   * preparar un aparato. Sellar con una cuenta ya sembrada no lo necesita.
   */
  clienteDeGoogle: string | null;
}

export type LugarDeLaPagina = { host: string; origen: string };

const lugarDeLaPagina = (): LugarDeLaPagina => ({ host: location.hostname, origen: location.origin });

/**
 * El contexto de la llave para la fila de la red del armado en esta página, o null: con la bandera de otra red o apagada, en
 * un anfitrión donde no se ofrece, sin desplegador para la red (un hueco que falla cerrado) o sin portero para la red. Nunca
 * lanza. Lo llama el punto de entrada de cada red con su fila.
 */
export function contextoPara(fila: Readonly<RedDeLlave>, lugar: LugarDeLaPagina = lugarDeLaPagina()): ContextoDeLaLlave | null {
  const rp = rpDeLaLlave({ armado: armadoDeLlave(), host: lugar.host, origen: lugar.origen, rpIdDelArmado: rpIdDelArmado() });
  if (!rp || rp.red !== fila.nombre) return null;
  let desplegador: string;
  try {
    desplegador = desplegadorDelArmado(fila);
  } catch {
    return null;
  }
  const portero = configDelPortero({ red: fila.nombre }).url;
  if (!portero) return null;
  const rpcUrls = [fila.rpc, ...RPC_LISTAS[fila.nombre]];
  return {
    fila,
    rp,
    desplegador,
    cliente: crearClientePortero({ base: portero }),
    rpc: crearLlamadorRpc(rpcUrls),
    horizon: HORIZON_URLS[fila.nombre],
    rpcUrls,
    clienteDeGoogle: clienteDeGoogleDelArmado(),
  };
}

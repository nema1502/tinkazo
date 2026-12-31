import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { chooseLang, getLang, onLangChange, t } from "../i18n";
import { altaLibre } from "../stellar/alta-config";
import {
  type Bienvenida,
  type CanjeDeCupon,
  type ErrorDeAlta,
  ESPERA_MS,
  type EstadoDeAlta,
  type OrdenAbierta,
  type OrdenDePago,
  type PagoDeOrden,
  type ReclamoDelRegalo,
  type ResultadoDeAlta,
  type Sigue,
  type SorteosDeAlta,
  fechaDeAlta,
} from "../stellar/alta-api";
import type { Oferta, ProductoALaVenta } from "../stellar/alta-oferta";
import { network } from "../stellar/config";
import { enlaceParaMandar } from "../campana/recibir";
import { mostrar, normalizar } from "../stellar/cupon-codigo";
import { esDeRed } from "../stellar/errores";
import { CLAVE_CANJES_SIN_RESPUESTA, TOPE_TOKEN_MS, VENTANA_TOKEN_MS } from "../stellar/pollar-config";
import type { EstadoOficial, OpcionesDeActivar, ResultadoDeActivar } from "../stellar/wallet-pollar";
import { TRAS_EL_VOTO_MS, VOTO_EN_VUELO_MS } from "../stellar/activacion-intento";
import { alTeclado } from "./al-teclado";
import { ocultarCorreo } from "./cuenta-estado";
import { contarPasoOficial } from "./contadores";
import {
  OTRO_CODIGO_S,
  SPAM_S,
  type Accion,
  type AccesoEnLaVista,
  type Boton,
  type Corre,
  type EntradaVista,
  type Falla,
  type FaseDelPago,
  type ModoDelAcceso,
  type MotivoTrasCanje,
  type PagoEnLaVista,
  type Para,
  type Secundario,
  type Texto,
  type Vista,
  activarPermitido,
  comoEntrada,
  esperaDelPaso,
  portadaDe,
  vistaDe,
} from "./cuenta-lista-estado";
import { NO_EXISTE } from "./cuenta-lista-al-sorteo";
import type { MotivoDelPago } from "../stellar/pago-con-saldo";
import { type SaldoDeDolares, alcanza, faltaPara } from "../stellar/saldo-dolares";
import { type PanelArmado, abrirPuedeSerPrincipal, marcarElPie, panelDeLaOrden } from "./pago-panel";
import { type FaseDelSaldo, type PagoConSaldo, type SaldoCorto, mediosConSaldo, trasPagar } from "./pago-saldo";
import { type Sondeo, vigilarPago } from "./pago-sondeo";
import { MEDIOS_DE_PAGO, type MedioDePago, NO_SE_VENDE, type PanelDePago, faltaDe, textoDelErrorDeLaOrden, textoDelErrorDelPago } from "./pago-vista";
import { recordarMedio } from "./medio-de-pago";
import { soltarPantallaCompleta } from "./pantalla-completa";
import { SIN_RESPUESTA, cancelo, codigoMalo, conTope, mailOk, noPermitido } from "./proteger-cuenta";
import { avisarError } from "../errores/aviso";
import { contarSegunPrecios } from "./evento-segun-precios";
import { recargarPagina } from "../se-va";

/**
 * «Dejá tu cuenta lista»: el paso a pantalla completa y obligatorio del modo Oficial.
 *
 * Con una cuenta de Google o de correo en la red principal, la cuenta no queda lista al entrar: falta activarla (Pollar
 * deja un pedido de crearla que solo se aprueba desde este navegador) y protegerla (una forma de recuperarla, sin la
 * cual no firma nada más). Este paso tapa toda la página, también la cabecera, hasta que las dos partes estén listas.
 * Lo abre `cuenta-lista-flujo.ts`: al entrar, al retomar la sesión, antes de sellar y antes de sortear.
 *
 * Obligatorio no es trampa: «Pasar a Prueba» y «Cerrar sesión» están siempre a la vista en el pie, también mientras algo
 * corre. No hay «Ahora no», ni X, ni Escape ni clic afuera que deje seguir en Oficial con la cuenta a medias. Si se abrió
 * para usar un cupón con la cuenta ya activada y protegida, no hay nada a medias: «Volver» (y Escape) vuelven a la página.
 * Con `aPedido` (solo con `VITE_CUENTA_AL_SORTEO`, cuando se abre al sellar y no al entrar), «Volver» y Escape están en
 * todo estado y devuelven `false`: la persona vuelve a su lista, sin sellar. Volver no corta lo que corre.
 *
 * Es el único lugar que llama a la activación (`activarCuenta`, una prueba lo fija): cada voto cuesta, y sale solo del
 * toque de la persona en Activar mi cuenta. Lo automático solo lee. Qué se ve en cada estado lo deciden `vistaDe` y
 * `portadaDe` (`cuenta-lista-estado.ts`), sin DOM; esto lo pinta y corre las acciones.
 *
 * Lo de proteger reusa lo aprendido en «Protegé tu cuenta» (`proteger-cuenta.ts`): cerrar el cuadro del desbloqueo no
 * es una falla, el navegador que no lo deja abrir tiene su aviso, y una espera sin respuesta tiene tope y deja reintentar.
 */

/** Lo que el paso le pide a la cuenta. Es `pollarWallet`; en la muestra y en las pruebas, un reemplazo. */
export interface CuentaDelPaso {
  estadoOficial(fresco?: boolean): Promise<EstadoOficial>;
  /** Con la hora límite del toque (`hasta`): nada de la activación espera más que eso. */
  activarCuenta(o?: OpcionesDeActivar): Promise<ResultadoDeActivar>;
  /** Si un voto guardado antes de recargar todavía puede estar en camino. La billetera real lo trae, las muestras no lo necesitan. */
  hayVotoDeActivacionEnCurso?(): boolean;
  /** Cuántos milisegundos faltan para que venza el voto guardado: la pantalla vuelve a leer cuando pasan. */
  votoDeActivacionFalta?(): number;
  alCambiarLaCuenta(cb: () => void): () => void;
  sesionViva(): boolean;
  confirmarAparatoConDesbloqueo(): Promise<boolean>;
  mandarCodigoParaEsteAparato(): Promise<void>;
  confirmarCodigoParaEsteAparato(code: string): Promise<boolean>;
  protegerConPasskey(): Promise<boolean>;
  mandarCodigoDeProteccion(mail: string): Promise<void>;
  confirmarCodigoDeProteccion(code: string): Promise<boolean>;
}

/** Las dos salidas, y volver a entrar cuando la sesión se cerró. */
export interface SalidasDelPaso {
  /** `paraCambiar`: para entrar con otra cuenta, no Salir (`wallet-ui.ts`, `cerrarSesion`). */
  cerrarSesion(opciones?: { paraCambiar?: boolean }): Promise<void>;
  /** Si Cerrar sesión borra la lista que se estaba armando (#744): cómo preguntarlo, con el paso ya cerrado. Si no, null. */
  preguntaAlSalir?(): Promise<(() => void) | null>;
  /** Pasa a Prueba (recarga la página). Devuelve si el cambio se pidió: con la guarda cerrada o sin poder recargar, `false`. */
  pasarAPrueba(): boolean;
  puedePasarAPrueba(): boolean;
  entrarDeNuevo(): void | Promise<void>;
  /** «Sortear en Prueba»: pasa a Prueba y entra solo con la cuenta de prueba. Sin esto, como «Pasar a Prueba». Devuelve lo mismo. */
  practicarEnPrueba?(): boolean;
  /** Volver a cargar, con una espera pasada de tiempo: recarga la página. Sin esto, la recarga del navegador. */
  recargar?(): void;
}

export interface OpcionesDelPaso {
  para: Para;
  /**
   * El correo de la sesión, entero: se muestra tapado. Puede ser una función, que se lee en cada pintada y al mandar el
   * código: el perfil de una sesión retomada llega unos segundos después de abrirse el paso. Solo sirve el correo que la
   * sesión del proveedor ya verificó, porque a esa dirección va el código que recupera la cuenta.
   */
  correo?: string | undefined | (() => string | undefined);
  /** Entró con su correo y no con Google. */
  viaCorreo?: boolean | undefined;
  /** A dónde vuelve el foco al cerrar. */
  volverA?: HTMLElement | null | undefined;
  /** Lo que hace el botón del final, dentro de su toque (pedir la pantalla completa, sellar). */
  alSeguir?: (() => void) | undefined;
  /** Al abrirse de verdad (no si ya estaba abierto). */
  alAbrir?: (() => void) | undefined;
  /** Lo que ya se sabe de la cuenta, para pintar sin esperar la red. */
  inicial?: Partial<EstadoOficial> | null | undefined;
  /** Si es un celular. Sin decirlo, `(pointer: coarse)`. */
  celular?: boolean | undefined;
  puedeUsarDesbloqueo?: (() => Promise<boolean>) | undefined;
  /** La confirmación del primer sello en Oficial: si falta y cómo marcarla vista. */
  primerOficial?: { pendiente(): boolean; marcar(): void } | undefined;
  /** La dirección de la sesión: si cambia (`tinkazo:sesion`), el paso se cierra. */
  direccion?: string | null | undefined;
  /**
   * El acceso al modo Oficial con el cobro por uso (`cuenta-lista-acceso.ts`): el servidor al que se le pregunta, o cómo
   * se porta sin él. Sin decirlo, en la red principal es `cerrado` (salvo el build del plan B1, `VITE_ALTA_LIBRE=1`) y
   * fuera de ella `libre`: ante la duda, no se ofrece activar.
   */
  acceso?: AccesoDelPaso | "libre" | "cerrado" | undefined;
  /** Abrir directo en el campo del cupón («Usar un cupón» de la ventana «Se te acabaron»). Con un cupón guardado, ese. */
  cupon?: "escribir" | undefined;
  /**
   * Llevar al QR del banco: con esto, el panel de pagar desde otra app ofrece Estoy en Bolivia, que recuerda la elección
   * y lo llama. Lo pasa quien abre el paso solo con la compra con QR en el build y disponible para esta cuenta
   * (`medio-de-pago.ts`, `medioDeEstaCuenta` con cambio) y con el camino del QR conectado.
   */
  alQr?: (() => void) | undefined;
  /**
   * El enlace del premio para llevarlo al otro navegador (la pared de quien ganó con una cuenta que se usó en otro lado).
   * `compartir` abre el menú del navegador (null: no hay) y `copiar` escribe en el portapapeles (null: no hay). Sin decirlo,
   * los del navegador. `origen` es la dirección del sitio: sin decirlo, la de esta página.
   */
  enlace?: {
    compartir?: ((enlace: string) => Promise<void>) | null;
    copiar?: ((enlace: string) => Promise<void>) | null;
    origen?: string;
  } | undefined;
  /**
   * El paso se abrió antes del primer sello oficial y no al entrar (`VITE_CUENTA_AL_SORTEO`): «Volver» en todo estado, y con
   * `sorteo` los textos de ese momento (`cuenta-lista-al-sorteo.ts`). Vale la de quien lo abrió primero. Sin decirlo, el paso
   * de siempre.
   */
  aPedido?: "sorteo" | "otro" | undefined;
}

/**
 * Lo que el paso le pide al servidor de las altas y al cupón de la pestaña. Es `accesoDelServidor` de
 * `cuenta-lista-acceso.ts`; en la muestra y en las pruebas, un reemplazo. Nada de esto lanza: los errores vuelven con su
 * clave de texto.
 */
export interface AccesoDelPaso {
  /** Qué acceso tiene la persona (`POST /v1/alta/estado`, con el token de la sesión verificada). */
  estado(): Promise<ResultadoDeAlta<EstadoDeAlta>>;
  /** Canjea un cupón ya normalizado (`POST /v1/alta/cupon`). */
  canjear(codigo: string): Promise<ResultadoDeAlta<CanjeDeCupon>>;
  /**
   * El regalo de quien entra con su cuenta (`POST /v1/alta/gratis`): activa el acceso y suma los sorteos, una vez por
   * persona. Sin esto, el paso no ofrece el regalo aunque el estado lo traiga.
   */
  reclamar?(): Promise<ResultadoDeAlta<ReclamoDelRegalo>>;
  /** El cupón guardado en la pestaña (el del enlace, o uno escrito), normalizado, o `null`. */
  cuponGuardado(): string | null;
  guardarCupon(codigo: string): void;
  olvidarCupon(): void;
  /** Vuelve a preguntar el cupo de la cuenta, para la línea de abajo: después de canjear y de activar. */
  refrescarCupo(): void;
  /** La cuenta de la sesión (su dirección pública), o `null`. El canje en camino es de esa cuenta y de ninguna otra. */
  cuenta(): string | null;
  // La compra del primer paquete: estas tres existen solo con la compra prendida en el build (`VITE_ALTA_PAGO`). Sin
  // ellas, el paso no pide órdenes ni pregunta por pagos, y una orden abierta que traiga el estado se deja de lado.
  /** Lo que se vende ahora (`GET /v1/alta/precios`). */
  oferta?(): Promise<Oferta>;
  /** La orden de un producto (`POST /v1/alta/orden`): la abierta, o una nueva. `cantidad`, solo el producto por unidad. */
  orden?(producto: string, cantidad?: number): Promise<ResultadoDeAlta<OrdenDePago>>;
  /** Si una orden ya está pagada (`POST /v1/alta/pago`). */
  pago?(id: string): Promise<ResultadoDeAlta<PagoDeOrden>>;
  /** Pagar con el saldo de la cuenta (`pago-saldo.ts`): solo con `VITE_PAGO_CON_SALDO` y la billetera del proveedor. */
  saldo?: PagoConSaldo;
}

/** Lo que sigue al canje, en orden. */
type PasoDelCanje = "pedido" | "activar" | "estado";

/** Los motivos del canje que dicen que ese cupón no sirve: se olvida, y se deja el campo para corregirlo. */
const CUPON_QUE_NO_SIRVE: ReadonlySet<string> = new Set(["forma", "cupon-no-existe", "cupon-vencido", "cupon-anulado", "cupon-usado", "lote-usado"]);

/** Cada cuánto se mira si ya está el pedido de crear la cuenta después del canje, hasta la hora del toque. */
export const PEDIDO_CADA_MS = 2_000;

/**
 * El canje en curso, fuera del paso: un doble toque, o cerrar y volver a abrir el paso mientras el servidor contesta,
 * no canjean el mismo cupón dos veces. Al salir bien, aunque el paso ya se haya cerrado, se olvida el cupón si el que
 * está guardado en la pestaña es el que se canjeó, y se refresca el cupo si la sesión sigue siendo la de la cuenta que
 * canjeó: en un stand, con una sola pestaña, la respuesta puede llegar cuando ya entró otra persona y guardó su cupón.
 * Es de una cuenta: si se cierra la sesión y entra otra con el mismo cupón, esa canjea con su propia sesión y nunca sigue
 * con lo que el servidor le contestó a la anterior. Sin saber la cuenta, no se comparte.
 */
let canjeEnVuelo: { cuenta: string; codigo: string; promesa: Promise<ResultadoDeAlta<CanjeDeCupon>> } | null = null;

function cuentaDelAcceso(a: AccesoDelPaso): string | null {
  try {
    return a.cuenta();
  } catch {
    return null;
  }
}

function cuponDelAcceso(a: AccesoDelPaso): string | null {
  try {
    return a.cuponGuardado();
  } catch {
    return null;
  }
}

/**
 * Los canjes que terminaron sin respuesta, por cuenta y código. Viven solo en esta pestaña: si el servidor aceptó pero
 * la respuesta se perdió, el `repetido` del reintento confirma ese canje y permite contarlo. Nunca salen del navegador.
 *
 * No se guarda la dirección ni el código: solo los primeros 16 caracteres hexadecimales de un SHA-256 del par (el hash
 * de `@noble/hashes` es síncrono, y así la marca queda escrita antes de que el próximo toque pregunte por ella), con la
 * hora. Lo de más de diez minutos se descarta y no hay más de cuatro. Cerrar sesión, olvidar el cupón y pasar a Prueba
 * la borran (`CLAVE_CANJES_SIN_RESPUESTA` está en `MARCAS_DE_LA_CUENTA`).
 */
const CANJES_SIN_RESPUESTA = CLAVE_CANJES_SIN_RESPUESTA;
export const VIGENCIA_CANJE_SIN_RESPUESTA_MS = 10 * 60_000;
export const TOPE_CANJES_SIN_RESPUESTA = 4;

interface CanjeSinRespuesta {
  h: string;
  t: number;
}

function resumenDelCanje(cuenta: string, codigo: string): string {
  return bytesToHex(sha256(new TextEncoder().encode(`${cuenta}:${codigo}`))).slice(0, 16);
}

function canjesSinRespuesta(): CanjeSinRespuesta[] {
  try {
    const v: unknown = JSON.parse(sessionStorage.getItem(CANJES_SIN_RESPUESTA) ?? "[]");
    if (!Array.isArray(v)) return [];
    const ahora = Date.now();
    return v
      .filter((x): x is CanjeSinRespuesta => !!x && typeof x.h === "string" && typeof x.t === "number" && ahora - x.t <= VIGENCIA_CANJE_SIN_RESPUESTA_MS)
      .slice(-TOPE_CANJES_SIN_RESPUESTA);
  } catch {
    return [];
  }
}

function borrarCanjesSinRespuesta(): void {
  try {
    sessionStorage.removeItem(CANJES_SIN_RESPUESTA);
  } catch {
    /* sin almacenamiento no hay nada que borrar */
  }
}

function marcarCanjeSinRespuesta(cuenta: string | null, codigo: string, si: boolean): void {
  if (!cuenta) return;
  const h = resumenDelCanje(cuenta, codigo);
  const otros = canjesSinRespuesta().filter((x) => x.h !== h);
  const siguientes = si ? [...otros, { h, t: Date.now() }].slice(-TOPE_CANJES_SIN_RESPUESTA) : otros;
  try {
    if (siguientes.length) sessionStorage.setItem(CANJES_SIN_RESPUESTA, JSON.stringify(siguientes));
    else sessionStorage.removeItem(CANJES_SIN_RESPUESTA);
  } catch {
    /* sin almacenamiento no se puede recuperar el canje de otra carga */
  }
}

function tuvoCanjeSinRespuesta(cuenta: string | null, codigo: string): boolean {
  if (cuenta === null) return false;
  const h = resumenDelCanje(cuenta, codigo);
  return canjesSinRespuesta().some((x) => x.h === h);
}

/**
 * Olvidar el cupón guardado también olvida la marca de ese par de cuenta y código, y solo esa: la de otro canje que
 * quedó sin respuesta sigue esperando su reintento. El borrado de todas queda para cerrar sesión y pasar a Prueba.
 */
function olvidarElCupon(a: AccesoDelPaso, codigo: string): void {
  marcarCanjeSinRespuesta(cuentaDelAcceso(a), codigo, false);
  a.olvidarCupon();
}

function canjearUnaVez(a: AccesoDelPaso, codigo: string): Promise<ResultadoDeAlta<CanjeDeCupon>> {
  const cuenta = cuentaDelAcceso(a);
  if (cuenta && canjeEnVuelo && canjeEnVuelo.cuenta === cuenta && canjeEnVuelo.codigo === codigo) return canjeEnVuelo.promesa;
  const sinServicio: ErrorDeAlta = { ok: false, clave: "altaErrServicio", vars: {}, motivo: "sin-red", estado: 0 };
  const promesa: Promise<ResultadoDeAlta<CanjeDeCupon>> = Promise.resolve()
    .then(() => a.canjear(codigo))
    .catch((): ResultadoDeAlta<CanjeDeCupon> => sinServicio)
    .then((r) => {
      if (r.ok) {
        // Un repetido no gastó otro uso. Cuenta solo si esta pestaña dejó antes un canje de esta cuenta y este cupón sin
        // respuesta. Límite conocido: ese repetido también puede venir de un canje que hizo la misma cuenta en otra pestaña o
        // en otro aparato, y entonces se cuenta de más, porque la métrica deduplica por pestaña y no por cuenta.
        if (!r.datos.repetido || tuvoCanjeSinRespuesta(cuenta, codigo)) contarPasoOficial("cupon", network.name);
        marcarCanjeSinRespuesta(cuenta, codigo, false);
        // Un cupón ya canjeado no queda guardado; el de otra persona que entró después en la misma pestaña, sí.
        if (cuponDelAcceso(a) === codigo) olvidarElCupon(a, codigo);
        if (cuentaDelAcceso(a) === cuenta) a.refrescarCupo();
      } else {
        // Solo sin red hay duda sobre si el canje salió. Una respuesta definitiva cierra esa duda.
        marcarCanjeSinRespuesta(cuenta, codigo, r.motivo === "sin-red");
      }
      return r;
    })
    .finally(() => {
      if (canjeEnVuelo?.promesa === promesa) canjeEnVuelo = null;
    });
  if (cuenta) canjeEnVuelo = { cuenta, codigo, promesa };
  return promesa;
}

/** Lo escrito en el campo del cupón, como se muestra: mayúsculas, la O como 0 y la I o la L como 1, y los guiones solos. */
export function formatoDelCupon(crudo: string): string {
  const enlace = /cupon=([^&\s]+)/i.exec(crudo);
  const base = enlace?.[1] ?? crudo;
  const limpio = base
    .toUpperCase()
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1")
    .replace(/[^0-9ABCDEFGHJKMNPQRSTVWXYZ]/g, "")
    .slice(0, 12);
  return (limpio.match(/.{1,4}/g) ?? []).join("-");
}

/** Qué arregla un error del servidor: entrar de nuevo, nada desde acá (se revisa a mano), o probar de nuevo. */
function arregloDe(e: ErrorDeAlta): AccesoEnLaVista["arreglo"] {
  if (e.clave === "clErrSesion") return "entrar";
  if (e.clave === "altaErrCuentaDeOtro" || e.clave === "pagoErrOrden") return "ninguno";
  return "probar";
}

/**
 * Los textos del pedido del regalo que no son los del canje: el de sin servicio y el del tope de intentos hablan de
 * cupones y pagos, y quien pide el regalo no usó ninguno. Las demás claves, como vienen.
 */
const CLAVE_DEL_PEDIDO_DEL_REGALO: Readonly<Record<string, string>> = {
  altaErrServicio: "clErrFallo",
  altaErrIntentos: "altaRegaloEspera",
  altaErrIntentos1: "altaRegaloEspera1",
};
const claveDelPedidoDelRegalo = (clave: string): string =>
  (Object.prototype.hasOwnProperty.call(CLAVE_DEL_PEDIDO_DEL_REGALO, clave) ? CLAVE_DEL_PEDIDO_DEL_REGALO[clave] : undefined) ?? clave;

/** La marca de `sessionStorage` de un código mandado (sin el correo). Es la de `MARCAS_DE_LA_CUENTA.codigo`. */
export const MARCA_CODIGO = "tinkazo.cl.codigo";

/** Cuánto se espera para decir que algo tarda, entre lecturas, y los topes de cada espera. */
const LENTO_MS = 8_000;
const CADA_LECTURA_MS = 4_000;
const SONDEO_SIN_PEDIDO_MS = 20_000;
/**
 * Lo más que gira una espera del paso sin una salida, con la hora de verdad. Pasado esto, la caja que gira ofrece Volver a
 * cargar (o Probar de nuevo, esperando el pedido de crear la cuenta). Lo que corre sigue: si termina bien, sigue sola.
 */
export const ESPERA_SIN_SALIDA_MS = 45_000;
/**
 * Lo que dura un toque que activa (Activar mi cuenta, Activar con mi cupón, o Probar de nuevo después del canje): cada
 * espera que dispara, y la activación misma (`activarCuenta` con `hasta`), termina antes de esta hora, con lo suyo o con
 * su falla. Un segundo antes de la salida, así la salida no aparece justo cuando la espera termina.
 */
export const ESPERA_DEL_TOQUE_MS = ESPERA_SIN_SALIDA_MS - 1_000;
/**
 * Una lectura de Pollar (`estadoOficial`): la que se repite al esperar el pedido de crear la cuenta y la activación.
 * También la de lo que se vende, que no lleva sesión, y la del saldo.
 */
const TOPE_LECTURA_MS = 10_000;
/**
 * Una lectura del servidor de las altas con la sesión (`acceso.estado()`, y en la compra la orden y su pago): espera el
 * token de la sesión (`TOPE_TOKEN_MS`) y después el pedido (`ESPERA_MS`). Su tope va un segundo detrás de los dos, así
 * siempre deciden primero los de adentro: con la wifi lenta de un stand, un token de 7 segundos y un pedido de 4 terminan
 * bien y no dejan «Probar de nuevo».
 */
// La lectura espera el token (con su ventana paciente de #88) y después el pedido: cubre el más largo de los dos topes del token.
export const TOPE_LECTURA_SERVIDOR_MS = Math.max(TOPE_TOKEN_MS, VENTANA_TOKEN_MS) + ESPERA_MS + 1_000;
/** La orden del paquete que no se pudo pedir por la red: su texto y Probar de nuevo. */
const SIN_RED_DE_LA_ORDEN: ErrorDeAlta = { ok: false, clave: "altaErrServicio", vars: {}, motivo: "sin-red", estado: 0 };
/** Lo más que espera «Cerrar sesión» antes de cerrar el paso igual. */
export const TOPE_CERRAR_MS = 12_000;
/** Un toque en la principal no cuenta si cambió de acción hace menos que esto (o si el paso recién se abrió). */
export const GUARDA_DE_TOQUE_MS = 500;
/** Cada cuánto se mira si llegó el correo de la sesión retomada, y cuántas veces: unos 15 segundos, como la cabecera. */
const ESPERA_DEL_CORREO_MS = 700;
const ESPERAS_DEL_CORREO = 22;

/** Las pruebas dicen que sus clics simulados valen: el navegador marca los de verdad con `isTrusted`. */
let confiarEnClicsDePrueba = false;
export function aceptarClicsDePrueba(si: boolean): void {
  confiarEnClicsDePrueba = si;
}

const LLAMA =
  '<svg viewBox="-1 -3 24 28" aria-hidden="true"><rect x="2" y="11" width="16" height="7"/><rect x="15" y="3" width="4" height="10"/><rect x="14" y="0" width="8" height="4"/><rect x="20" y="-2" width="2" height="3"/><rect x="3" y="18" width="2.5" height="6"/><rect x="8" y="18" width="2.5" height="6"/><rect x="12.5" y="18" width="2.5" height="6"/><rect x="16" y="18" width="2.5" height="6"/><rect x="0" y="9" width="3" height="4"/></svg>';
const FOCO = 'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';
/** La pantalla en la que el pie va pegado al contenido y no al borde (la misma condición que en `src/styles.css`). */
const ANCHA = "(min-width: 760px) and (min-height: 481px)";

// El premio y el pago valen lo mismo que la entrada: se reemplazan entre sí, y el sello, el sorteo y la entrada con lista le ganan.
const PRIORIDAD: Record<Para, number> = { entrada: 0, premio: 0, pago: 0, "entrada-con-lista": 1, sorteo: 2, sello: 3 };

const vacio = (): EstadoOficial => ({ activacion: "no-se-sabe", proteccion: "no-se-sabe", correoConfirmado: false, tieneLlaves: false, unicoNavegador: false, correoDeLaCuenta: null });

function texto(x: Texto): string {
  let s = t(x.clave);
  for (const [k, v] of Object.entries(x.vars ?? {})) s = s.split(`{${k}}`).join(v);
  return x.luego ? `${s} ${texto(x.luego)}` : s;
}

function leerMarca(): boolean {
  try {
    return sessionStorage.getItem(MARCA_CODIGO) !== null;
  } catch {
    return false;
  }
}
function marcarCodigo(si: boolean): void {
  try {
    if (si) sessionStorage.setItem(MARCA_CODIGO, "1");
    else sessionStorage.removeItem(MARCA_CODIGO);
  } catch {
    /* sin almacenamiento, la recarga no se nota */
  }
}

function conTopeSimple<T>(p: Promise<T>, ms: number): Promise<T> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const tope = new Promise<never>((_, no) => {
    reloj = setTimeout(() => no(new Error("tope")), ms);
  });
  return Promise.race([p, tope]).finally(() => clearTimeout(reloj));
}

const mensaje = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** El error de la activación, en palabras del paso. La activación solo lanza nuestros códigos. */
function fallaDeActivar(e: unknown, sesionViva: boolean): Falla {
  if (!sesionViva) return "sesion";
  const m = mensaje(e);
  if (m === "pollar-activacion-tope") return "tope";
  if (m === "pollar-activacion-rara") return "rara";
  if (m === "pollar-activacion-tarda") return typeof navigator !== "undefined" && navigator.onLine === false ? "red" : "tarda";
  if (m === "SDK_CREDITS_INSUFFICIENT") return "servicio";
  if (m === "SDK_NETWORK_TIMEOUT" || (typeof navigator !== "undefined" && navigator.onLine === false)) return "red";
  return "fallo";
}

/**
 * Por qué no salió lo que sigue al canje, para decirlo con su texto: tardó, sin conexión, el pedido de crear la cuenta no
 * apareció, o lo que dijo la activación (la regla o sin servicio). Sin motivo (falló de verdad, o el servidor de las altas
 * contestó otra cosa), `null`: el texto de siempre.
 */
function motivoTrasCanje(x: unknown, paso: PasoDelCanje): MotivoTrasCanje | null {
  const m = mensaje(x);
  const sinConexion = typeof navigator !== "undefined" && navigator.onLine === false;
  if (m === "sin-pedido") return "sin-pedido";
  if (m === "red") return "red";
  if (m === "tarda") return sinConexion ? "red" : "tarda";
  if (paso === "activar" && m !== "sin-acceso") {
    const f = fallaDeActivar(x, true);
    return f === "tarda" || f === "red" || f === "rara" || f === "servicio" ? f : null;
  }
  return sinConexion ? "red" : null;
}

/** El error de un código que no se aceptó. */
function fallaDelCodigo(e: unknown): Falla {
  if (e === SIN_RESPUESTA) return "prot-tarda";
  const m = mensaje(e);
  if (/EXPIRED/i.test(m)) return "codigo-vencido";
  if (/SDK_COSIGN_REQUEST_NOT_FOUND|no code was sent/i.test(m)) return "codigo-viejo";
  if (codigoMalo(e)) return "codigo-malo";
  if (esDeRed(e)) return "prot-red";
  return "correo-fallo";
}

let abierto: { promesa: Promise<boolean>; subir: (o: OpcionesDelPaso) => void } | null = null;
let repintar: (() => void) | null = null;
let idiomaEscuchado = false;

/** Hay un paso abierto. */
export const cuentaListaAbierta = (): boolean => abierto !== null;

/**
 * Abre el paso y espera. Devuelve `true` si la persona tocó el botón del final con la cuenta lista, y `false` si salió
 * («Volver», cerrar sesión, pasar a Prueba o la sesión cambió). Nunca lanza. Si ya hay uno abierto, devuelve el mismo y
 * sube el motivo (`sello` gana a todo, `sorteo` a las entradas).
 */
export function abrirCuentaLista(cuenta: CuentaDelPaso, salidas: SalidasDelPaso, opciones: OpcionesDelPaso): Promise<boolean> {
  if (abierto) {
    abierto.subir(opciones);
    return abierto.promesa;
  }
  let resolver!: (v: boolean) => void;
  const promesa = new Promise<boolean>((r) => (resolver = r));
  let op: OpcionesDelPaso = { ...opciones };
  const subir = (o: OpcionesDelPaso): void => {
    // «Usar un cupón» con el paso ya abierto: el campo, salvo que ya haya un cupón guardado. Con un pago por confirmar,
    // no: la persona ya pagó y la caja sigue con su pago.
    if (o.cupon === "escribir" && !acc.pideCupon && acc.canjeado === null && !pagoPorConfirmar) {
      acc.pideCupon = true;
      if (!cuponEnMano()) acc.escribiendo = true;
    }
    if (PRIORIDAD[o.para] < PRIORIDAD[op.para]) return pintar();
    op = { ...op, para: o.para, volverA: o.volverA ?? op.volverA, alSeguir: o.alSeguir ?? op.alSeguir };
    pintar();
  };
  abierto = { promesa, subir };
  if (!idiomaEscuchado) {
    idiomaEscuchado = true;
    onLangChange(() => repintar?.());
  }

  const celular = op.celular ?? (typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches);
  /** El correo de la sesión de ahora, o vacío si todavía no llegó. */
  const correoDeLaSesion = (): string => ((typeof op.correo === "function" ? op.correo() : op.correo) ?? "").trim();
  const st = {
    est: { ...vacio(), ...(op.inicial ?? {}) } as EstadoOficial,
    corre: "revisando" as Corre,
    lento: false,
    falla: null as Falla | null,
    aviso: null as string | null,
    hayDesbloqueo: false,
    desbloqueoFallo: false,
    eligioCorreo: false,
    /** El código mandado: a dónde, para mostrarlo; a qué correo, para mandar otro; y cuándo. */
    codigo: null as { a: string; destino: string | null; desde: number } | null,
    codigoRecargado: false,
    sinPedidoVeces: 0,
    /** El navegador no dejó compartir el enlace del premio: queda Copiar el enlace. */
    noComparte: false,
    /** Tampoco se pudo copiar: el enlace se muestra en un campo para copiarlo con la mano. */
    enlaceAMano: false,
  };

  // El acceso al modo Oficial (W3): sin decir de dónde sale, en la red principal no se activa (salvo el plan B1).
  const fuente: AccesoDelPaso | "libre" | "cerrado" = op.acceso ?? (network.name === "mainnet" && !altaLibre() ? "cerrado" : "libre");
  const acceso: AccesoDelPaso | null = typeof fuente === "object" ? fuente : null;
  const modo: ModoDelAcceso = acceso ? "servidor" : (fuente as "libre" | "cerrado");
  const acc = {
    estado: (acceso ? "revisando" : "con") as AccesoEnLaVista["estado"],
    por: null as AccesoEnLaVista["por"],
    fondeo: "inmediato" as EstadoDeAlta["fondeo"],
    pideCupon: op.cupon === "escribir",
    escribiendo: false,
    error: null as Texto | null,
    arreglo: "probar" as AccesoEnLaVista["arreglo"],
    canjeado: null as number | null,
    cadena: false,
    /** Lo que sigue al canje y no salió: «Probar de nuevo» sigue desde ahí. */
    fallo: null as PasoDelCanje | null,
    /** Por qué no salió, si se sabe: la falla lo dice con su texto. */
    motivo: null as MotivoTrasCanje | null,
    /**
     * El último cupón que el servidor dijo que no sirve (no existe, venció, ya no vale, ya se usó): con ese mismo en el
     * campo la principal queda apagada, porque otro toque solo sumaba un intento fallido. Cambiarlo la prende.
     */
    codigoMalo: null as string | null,
    /**
     * La orden abierta que trajo el estado al volver, y lo que dijo de ella el pago (`retomarLaOrden`): con la compra en
     * el build, la orden ya no se tira. La pantalla del pago la retoma desde acá.
     */
    orden: null as OrdenAbierta | null,
    cobro: null as PagoDeOrden | null,
    /** El regalo, como lo dijo el último estado: solo si el acceso sabe pedirlo (`acceso.reclamar`). */
    bienvenida: null as Bienvenida | null,
    /** Los sorteos que dejó el regalo recibido en este paso, para la línea del final. */
    sorteosDelRegalo: null as SorteosDeAlta | null,
    /** Los sorteos de la cuenta como los dijo el último estado, con acceso: para el final de una cuenta ya activada. */
    cupo: null as SorteosDeAlta | null,
    /** El servidor activó la cuenta pero el regalo no pasó (`regalo: "lleno"`): el final lo dice. */
    regaloLleno: false,
    /**
     * El acceso de este paso lo trajo el regalo: lo que sigue no nombra ningún cupón. Lo marca el pedido del regalo, nunca
     * el nombre del acceso que conteste el servidor (que para un alta del regalo es `admin`).
     */
    delRegalo: false,
  };
  let lecturasDeAcceso = 0;
  /**
   * La compra del primer paquete, solo con la compra en el build (el acceso trae `oferta`, `orden` y `pago`). Lo que se
   * vende sale del servidor (`oferta`), y la cuenta, el monto y la nota, de la orden que devolvió: acá no se arma ninguno.
   */
  const compraEnElBuild = !!(acceso?.oferta && acceso.orden && acceso.pago);
  const compra = {
    alta: null as ProductoALaVenta | null,
    fase: "ofrecer" as FaseDelPago,
    orden: null as OrdenDePago | null,
    falta: null as { recibido: string; total: string } | null,
    buscando: false,
    noVisto: false,
    tarda: false,
    noLlego: false,
    error: null as Texto | null,
    arreglo: "probar" as AccesoEnLaVista["arreglo"],
    // Pagar con el saldo de la cuenta, solo si el acceso lo trae (`acceso.saldo`).
    medios: MEDIOS_DE_PAGO as readonly MedioDePago[],
    medio: "app",
    saldo: null as string | null,
    corto: null as SaldoCorto | null,
    saldoFase: "confirmar" as FaseDelSaldo,
    incierto: false,
    motivo: null as MotivoDelPago | null,
  };
  /** «Ya pagué» mirando solo cada 10 segundos (`pago-sondeo.ts`), o `null`. */
  let sondeoDelPago: Sondeo | null = null;
  /** Lo que se pidió de la orden: la respuesta de un pedido viejo no pisa la de uno nuevo. */
  let pedidosDeOrden = 0;
  /**
   * Una orden pagada cuyo acceso el estado todavía no confirmó: Probar de nuevo vuelve a leer el acceso por
   * `alLlegarElPago`, que con el acceso sigue el camino del pago recibido.
   */
  let pagoPorConfirmar = false;
  /** Cuántas veces llegó un pago por confirmar: un canje que lo ve cambiar mientras estaba en camino calla lo que no salió. */
  let pagosLlegados = 0;
  /** Sube cada vez que se aplica un acceso: una lectura de fondo que vuelve después de otra más nueva no la pisa. */
  let versionDelAcceso = 0;
  /** El panel con los datos de la orden, armado una vez por orden y por idioma: así no se pierde «Copiado» al repintar. */
  let panelArmado: PanelArmado | null = null;
  /** El repintado del momento en que vence la nota que se está mostrando. */
  let relojDelVencimiento: ReturnType<typeof setTimeout> | null = null;
  /** Cada pliegue recuerda por su resumen si está abierto, así uno no abre los demás al repintar. */
  const detallesAbiertos = new Set<string>();
  /** El cupón guardado en la pestaña, como se muestra, o `null`. */
  const cuponEnMano = (): string | null => {
    try {
      const c = acceso?.cuponGuardado() ?? null;
      return c ? mostrar(c) : null;
    } catch {
      return null;
    }
  };
  // Abierto para usar un cupón: el campo, salvo que ya haya uno guardado (entonces, ese).
  if (acc.pideCupon && !cuponEnMano()) acc.escribiendo = true;
  // Lo que ya se sabe alcanza para pintar: si falta activar, la parte 1 dice «Revisando…» hasta leer el pedido.
  let cerrado = false;
  let abiertoEn = Date.now();
  let accionPrincipal = "";
  let cambioEn = abiertoEn;
  let lecturas = 0;
  /** Lecturas que todavía no volvieron, y si llegó un aviso mientras tanto. */
  let enVuelo = 0;
  let releerAlTerminar = false;
  const relojes = new Set<ReturnType<typeof setTimeout>>();
  /** La relectura de solo lectura mientras dura un voto guardado antes de recargar (`releerCuandoVenzaElVoto`). */
  let relojDelVotoGuardado: ReturnType<typeof setTimeout> | null = null;
  /** La última lectura no contestó (falló o se pasó del tope). Lo mira la relectura del voto guardado para esperar más. */
  let lecturaSinRespuesta = false;
  /** Cuántas relecturas seguidas del voto guardado no contestaron. */
  let fallasDeLaRelectura = 0;
  /** Cuántas lecturas seguidas sin respuesta hubo ya vencido el voto guardado. */
  let relecturasTrasVencer = 0;
  const despues = (f: () => void, ms: number): ReturnType<typeof setTimeout> => {
    const r = setTimeout(() => {
      relojes.delete(r);
      if (!cerrado) f();
    }, ms);
    relojes.add(r);
    return r;
  };
  let relojLento: ReturnType<typeof setTimeout> | null = null;
  let tic: ReturnType<typeof setInterval> | null = null;
  /** Los segundos del código que tenía la última pintada: el tic repinta al cruzar los 20 y los 30, aunque se atrase. */
  let segundosPintados: number | null = null;
  let sondeoHasta = 0;
  let sondeo: ReturnType<typeof setTimeout> | null = null;
  /** El sondeo sin pedido ya terminó sin encontrarlo: no vuelve a empezar solo, sino con «Probar de nuevo». */
  let sondeoAgotado = false;
  /** El sondeo que empezó un toque (la activación dijo que no hay pedido) no pasa de la hora de ese toque. Si no, `Infinity`. */
  let sondeoTope = Infinity;
  /**
   * El sondeo dura sus 20 segundos completos. Si lo cortó la hora del toque, al terminar dice que no hay pedido pero no
   * cuenta como una vez sin pedido: el aviso de salir y entrar sigue llegando recién después de dos sondeos completos.
   */
  let sondeoCompleto = true;
  /**
   * Cuándo la activación de un toque dijo pendiente, con el reloj que solo avanza, o `null`: el voto salió (o lo tiene
   * otra pestaña) y la cuenta todavía no aparece. Durante `VOTO_EN_VUELO_MS` desde ahí (`votoSalio`), la cuenta que se ve
   * preparando es ese voto, no que falte el pedido: no arranca el sondeo sin pedido, y una lectura que dice preparando
   * deja la falla en tarda. Después de recargar pregunta a la billetera por la marca guardada, con la misma hora que usa
   * el motor. Pasado ese tiempo, la pantalla vuelve a buscar el pedido como siempre: si la cuenta no aparece nunca,
   * llega igual al aviso de salir y entrar. Un salto de la hora de pared no vence antes la ventana en memoria. Se limpia
   * cuando la cuenta aparece, con un toque nuevo que activa y al cerrar el paso.
   */
  let votoSalioEn: number | null = null;
  /** Si la billetera tiene un voto guardado antes de recargar que todavía puede estar en camino. */
  const votoGuardadoEnCurso = (): boolean => {
    try {
      return cuenta.hayVotoDeActivacionEnCurso?.() === true;
    } catch {
      /* sin poder leer la marca vale la ventana en memoria, como antes */
      return false;
    }
  };
  /** `guardado`: lo que ya contestó `votoGuardadoEnCurso`, para decidir con una sola pregunta a la billetera. */
  const votoSalio = (guardado = votoGuardadoEnCurso()): boolean =>
    guardado || (votoSalioEn !== null && performance.now() - votoSalioEn < VOTO_EN_VUELO_MS);
  /** Desde cuándo gira una espera con salida (hora de verdad), o 0. Lo lleva `seguirLaEspera`. */
  let giraDesde = 0;
  /** El mismo comienzo con un reloj monótono: un salto de la hora de pared no adelanta la salida. */
  let giraDesdeMonotono = 0;
  /**
   * La página estuvo oculta durante esta espera, o ya lo estaba cuando empezó. Con el celular bloqueado, el reloj monótono
   * y los temporizadores pueden frenarse, así que al volver vale la hora de pared, como antes de sumar ese reloj. Queda un
   * límite aceptado: un equipo que se suspende con la página a la vista no avisa, y ahí la salida puede tardar hasta el
   * plazo entero después de despertar.
   */
  let estuvoOculta = false;
  /** Qué salida se anunció a quien usa lector de pantalla, o null si no hay ninguna anunciada. */
  let salidaAnunciada: "recargar" | "dejar-el-pedido" | null = null;
  /** El temporizador de la espera ya cumplió: la salida queda a la vista aunque la hora de pared se corrija hacia atrás. */
  let esperaPasada = false;
  /**
   * Se tocó Volver a cargar y la página todavía no se descargó: la cadena del regalo y del cupón no vota por su cuenta. Cualquier
   * otro toque lo baja, porque cada voto sale de un toque.
   */
  let recargando = false;
  let relojDeLaEspera: ReturnType<typeof setTimeout> | null = null;
  /** Mientras corre `esperarPedido`: si ya se pidió dejarla (Probar de nuevo con la espera pasada de tiempo). Si no, `null`. */
  let esperaDelPedido: { dejada: boolean } | null = null;
  /** Lo que hace cada espera de un toque cuando la pestaña vuelve a la vista: mirar su hora en el acto. */
  const alVolverALaVista = new Set<() => void>();
  /** Desde cuándo está escondida la pestaña (hora de pared), o `null`; y la última vez que lo estuvo, de punta a punta. */
  let ocultaDesde: number | null = null;
  let ultimaOculta: { desde: number; hasta: number } | null = null;

  /**
   * El toque de la persona que activa, con su hora límite: cada espera que dispara (y la activación, con `hasta`) termina
   * antes de esa hora. Probar de nuevo es un toque nuevo, con su hora nueva.
   */
  interface Toque {
    readonly hasta: number;
  }
  const nuevoToque = (): Toque => ({ hasta: Date.now() + ESPERA_DEL_TOQUE_MS });
  /** El tope de una espera de `ms` dentro del toque: lo que llegue primero, la espera o la hora del toque. */
  const topeDe = (t: Toque, ms: number): number => Math.min(Date.now() + ms, t.hasta);
  /**
   * La última hora en que el voto del toque todavía puede salir: el motor no vota pasada la hora del toque menos
   * `TRAS_EL_VOTO_MS`. Lo previo al voto (la espera del pedido y la pregunta del acceso) termina ahí.
   */
  const votarAntesDe = (t: Toque): number => t.hasta - TRAS_EL_VOTO_MS;
  const sinConexion = (): boolean => typeof navigator !== "undefined" && navigator.onLine === false;

  /**
   * `p` con una hora tope (de pared): si no terminó a esa hora, rechaza con `tarda`. La hora se mira con el temporizador y
   * también al volver la pestaña, porque el celular congela los temporizadores de una pestaña escondida. Con el paso
   * cerrado no termina (nadie la espera). Lo que `p` haga después no cambia nada.
   */
  function conTopeDelPaso<T>(p: Promise<T>, hasta: number): Promise<T> {
    if (Date.now() >= hasta) {
      p.catch(() => undefined);
      return Promise.reject(new Error("tarda"));
    }
    return new Promise<T>((si, no) => {
      let listo = false;
      const terminar = (f: () => void): void => {
        if (listo) return;
        listo = true;
        clearTimeout(reloj);
        relojes.delete(reloj);
        alVolverALaVista.delete(mirar);
        f();
      };
      const vencer = (): void => terminar(() => no(new Error("tarda")));
      const mirar = (): void => {
        if (Date.now() >= hasta) vencer();
      };
      const reloj = despues(vencer, hasta - Date.now());
      alVolverALaVista.add(mirar);
      p.then(
        (v) => terminar(() => si(v)),
        (e: unknown) => terminar(() => no(e)),
      );
    });
  }

  /**
   * Una pausa de `ms` que no pasa de `hasta` y termina antes si la pestaña vuelve a la vista (`vuelta`): ahí se mira en el
   * acto. Con el paso cerrado no termina (nadie la espera).
   */
  function pausaDelPaso(ms: number, hasta: number): Promise<"hora" | "vuelta"> {
    return new Promise((r) => {
      const terminar = (como: "hora" | "vuelta"): void => {
        clearTimeout(reloj);
        relojes.delete(reloj);
        alVolverALaVista.delete(volvio);
        r(como);
      };
      const volvio = (): void => terminar("vuelta");
      const reloj = despues(() => terminar("hora"), Math.max(0, Math.min(ms, hasta - Date.now())));
      alVolverALaVista.add(volvio);
    });
  }

  /**
   * La hora de una espera pasó con la pestaña escondida: el celular congeló las esperas y nadie las vio terminar. Ahí,
   * antes de decir que tardó, se lee una vez más con su tope de siempre. Nunca se vota.
   */
  const vencioEscondida = (hasta: number): boolean =>
    (ocultaDesde !== null && ocultaDesde <= hasta) || (ultimaOculta !== null && ultimaOculta.desde <= hasta && hasta <= ultimaOculta.hasta);

  /* ------------------------------------------------ el armado */

  const raiz = document.createElement("div");
  raiz.className = "cuenta-lista";
  raiz.setAttribute("role", "dialog");
  raiz.setAttribute("aria-modal", "true");
  raiz.setAttribute("aria-labelledby", "cl-titulo");
  raiz.setAttribute("aria-describedby", "cl-bajada");
  raiz.innerHTML =
    `<div class="cl-barra"><span class="cl-marca">${LLAMA}<span class="cl-nombre">TINKAZO</span></span>` +
    `<span class="netbadge main cl-modo"></span>` +
    `<span class="cl-idiomas"><button type="button" class="cl-idioma" data-lang="es" lang="es">ES</button><button type="button" class="cl-idioma" data-lang="en" lang="en">EN</button></span></div>` +
    `<div class="cl-cuerpo"><div class="cl-contenido"><div class="cl-cabeza">` +
    `<h2 id="cl-titulo" class="cl-titulo" tabindex="-1"></h2><p id="cl-bajada" class="cl-bajada"></p></div>` +
    `<div class="cl-pasos"></div><div class="cl-notas"></div></div></div>` +
    `<div class="cl-pie"><div class="cl-pie-dentro"><div class="cl-salidas"><div class="cl-salida-prueba">` +
    `<button type="button" class="cl-texto cl-salida" data-salida="pasar-a-prueba"></button></div>` +
    `<button type="button" class="cl-texto cl-salida" data-salida="cerrar-sesion"></button></div>` +
    `<div class="cl-accion"><p class="cl-estado" role="status" aria-live="polite"></p>` +
    `<span class="cl-aviso-salida sr-only" role="status" aria-live="polite" aria-atomic="true"></span>` +
    `<button type="button" class="cl-principal"></button><button type="button" class="cl-texto cl-volver"></button>` +
    `<button type="button" class="cl-texto cl-practicar" hidden></button></div></div></div>`;
  const $ = <T extends HTMLElement>(sel: string): T => raiz.querySelector(sel) as T;
  const titulo = $<HTMLHeadingElement>(".cl-titulo");
  const bajada = $<HTMLParagraphElement>(".cl-bajada");
  const pasos = $<HTMLDivElement>(".cl-pasos");
  const notas = $<HTMLDivElement>(".cl-notas");
  const contenido = $<HTMLDivElement>(".cl-contenido");
  const pie = $<HTMLDivElement>(".cl-pie-dentro");
  const salidasFila = $<HTMLDivElement>(".cl-salidas");
  const aPrueba = $<HTMLButtonElement>('[data-salida="pasar-a-prueba"]');
  const cerrarSes = $<HTMLButtonElement>('[data-salida="cerrar-sesion"]');
  const estado = $<HTMLParagraphElement>(".cl-estado");
  // Si desaparece el botón de la salida que tenía el foco y no hay otro en su lugar, el pie lo recibe cuando dice algo.
  estado.tabIndex = -1;
  const avisoSalida = $<HTMLSpanElement>(".cl-aviso-salida");
  const principal = $<HTMLButtonElement>(".cl-principal");
  const volver = $<HTMLButtonElement>(".cl-volver");
  const practicar = $<HTMLButtonElement>(".cl-practicar");
  const accionDelPie = $<HTMLDivElement>(".cl-accion");

  // Los campos viven fuera del repintado: así no pierden lo escrito ni el foco.
  const campoCorreo = document.createElement("input");
  campoCorreo.type = "email";
  campoCorreo.id = "cl-correo";
  campoCorreo.inputMode = "email";
  campoCorreo.autocomplete = "email";
  campoCorreo.spellcheck = false;
  // El código que llega por correo en este paso es de 9 letras mayúsculas y números mezclados, no de seis cifras: teclado de
  // texto, mayúsculas solas y sin corrector. Si se pega con espacios de más, el tope deja lugar (`limpio` los saca).
  const campoCodigo = document.createElement("input");
  campoCodigo.type = "text";
  campoCodigo.id = "cl-codigo";
  campoCodigo.inputMode = "text";
  campoCodigo.setAttribute("inputmode", "text");
  campoCodigo.setAttribute("autocapitalize", "characters");
  campoCodigo.setAttribute("autocorrect", "off");
  campoCodigo.setAttribute("spellcheck", "false");
  campoCodigo.autocomplete = "one-time-code";
  campoCodigo.maxLength = 24;
  campoCodigo.className = "cl-codigo";
  campoCodigo.placeholder = "•••••••••";
  const limpio = (): string => campoCodigo.value.replace(/\s+/g, "");

  /** El enlace del premio, solo para leerlo y copiarlo con la mano cuando el navegador no deja hacerlo solo. */
  const campoEnlace = document.createElement("input");
  campoEnlace.type = "text";
  campoEnlace.id = "cl-enlace";
  campoEnlace.readOnly = true;
  campoEnlace.spellcheck = false;
  campoEnlace.className = "cl-enlace";
  campoEnlace.setAttribute("autocapitalize", "none");
  campoEnlace.setAttribute("autocorrect", "off");
  // El cupón: letras y números en mayúsculas, sin autocompletar ni corrector, y los guiones se ponen solos.
  const campoCupon = document.createElement("input");
  campoCupon.type = "text";
  campoCupon.id = "cl-cupon";
  campoCupon.inputMode = "text";
  campoCupon.setAttribute("inputmode", "text");
  campoCupon.setAttribute("autocapitalize", "characters");
  campoCupon.autocomplete = "off";
  campoCupon.spellcheck = false;
  campoCupon.setAttribute("autocorrect", "off");
  // Lo pegado se recorta al tope antes de llegar al campo: con 14, un enlace entero o un código con un espacio de más
  // perdían el cupón. `formatoDelCupon` ya deja solo los 12 caracteres, con sus guiones.
  campoCupon.maxLength = 200;
  campoCupon.className = "cl-cupon";
  campoCupon.placeholder = "••••-••••-••••";
  campoCupon.setAttribute("aria-describedby", "cl-cupon-ayuda");

  /** Lo escrito tiene forma de cupón y no es el que el servidor acaba de decir que no sirve. */
  const cuponDelCampoSirve = (): boolean => {
    const c = normalizar(campoCupon.value);
    return c !== null && c !== acc.codigoMalo;
  };

  /* ------------------------------------------------ la vista */

  let vistaActual: Vista | null = null;
  let codigoAMano = false;

  /**
   * La salida de una espera larga. La hora de pared y el reloj monótono tienen que llegar al plazo, salvo que ya lo haya
   * dado por cumplido el temporizador o que la página haya estado oculta, donde vale la hora de pared sola. Esperando el
   * pedido de crear la cuenta, Probar de nuevo. Al dejar esa espera, Volver a cargar sigue a la vista hasta que termine
   * la lectura. Sin conexión no se ofrece recargar.
   */
  function demoraDeAhora(): "recargar" | "pedido" | null {
    if (giraDesde === 0) return null;
    const faltaPared = Date.now() - giraDesde < ESPERA_SIN_SALIDA_MS;
    const faltaMonotono = !estuvoOculta && performance.now() - giraDesdeMonotono < ESPERA_SIN_SALIDA_MS;
    if (!esperaPasada && (faltaPared || faltaMonotono)) return null;
    if (esperaDelPedido && !esperaDelPedido.dejada) return "pedido";
    if (typeof navigator !== "undefined" && navigator.onLine === false) return null;
    return "recargar";
  }

  /**
   * Lo que la entrada dice de la espera: la salida de ahora, o que no hay conexión, o nada. Sin conexión no hay salida
   * (así lo acepta el diseño), pero el pie lo dice para que el paso no quede girando en silencio. La vista lo usa solo si
   * algo gira de verdad en este cuadro: no depende del reloj de la espera, que se actualiza después de armarla.
   */
  const demoraEnLaEntrada = (): { demora?: "recargar" | "pedido"; sinConexion?: boolean } => {
    const d = demoraDeAhora();
    if (d) return { demora: d };
    return sinConexion() ? { sinConexion: true } : {};
  };

  /** La cuenta no existía en alguna lectura desde que se abrió el paso: si ahora existe, la creó este mismo paso. */
  let estrenaCuenta = false;

  const entrada = (): EntradaVista => ({
    ...st.est,
    corre: st.corre,
    lento: st.lento,
    falla: st.falla,
    aviso: st.aviso,
    para: op.para,
    celular,
    hayDesbloqueo: st.hayDesbloqueo,
    desbloqueoFallo: st.desbloqueoFallo,
    eligioCorreo: st.eligioCorreo,
    correoSesion: ocultarCorreo(correoDeLaSesion()),
    correoCuenta: ocultarCorreo(st.est.correoDeLaCuenta ?? ""),
    entroConCorreo: !!op.viaCorreo,
    codigo: st.codigo ? { a: st.codigo.a, segundos: Math.floor((Date.now() - st.codigo.desde) / 1000) } : null,
    codigoRecargado: st.codigoRecargado,
    campoOk: st.codigo ? limpio().length >= 4 : mailOk(campoCorreo.value),
    sinPedidoVeces: st.sinPedidoVeces,
    enlace: { puedeCompartir: !st.noComparte && puedeCompartirElEnlace(), aMano: st.enlaceAMano },
    puedePasarAPrueba: salidas.puedePasarAPrueba(),
    primerOficialPendiente: op.primerOficial?.pendiente() ?? false,
    acceso: {
      modo,
      estado: acc.estado,
      por: acc.por,
      pideCupon: acc.pideCupon,
      cuponEnMano: cuponEnMano(),
      escribiendo: acc.escribiendo,
      campoOk: cuponDelCampoSirve(),
      error: acc.error,
      arreglo: acc.arreglo,
      canjeado: acc.canjeado,
      cadena: acc.cadena,
      fallaTrasCanje: acc.fallo !== null,
      ...(acc.fallo !== null && acc.motivo ? { motivoTrasCanje: acc.motivo } : {}),
      ...(acc.delRegalo ? { delRegalo: true } : {}),
      ...(compraEnElBuild ? { pago: pagoEnLaVista() } : {}),
      ...(acc.bienvenida ? { bienvenida: { ...acc.bienvenida } } : {}),
      ...(acc.sorteosDelRegalo ? { sorteosDelRegalo: sorteosParaLaVista(acc.sorteosDelRegalo) } : {}),
      ...(acc.cupo ? { cupo: sorteosParaLaVista(acc.cupo) } : {}),
    },
    ...demoraEnLaEntrada(),
    ...(op.aPedido ? { aPedido: op.aPedido, estrenaCuenta: (estrenaCuenta ||= NO_EXISTE.has(st.est.activacion)) } : {}),
  });

  /** Los sorteos del regalo como los dice la línea del final: la fecha, ya en el idioma de la persona. */
  function sorteosParaLaVista(s: SorteosDeAlta): NonNullable<AccesoEnLaVista["sorteosDelRegalo"]> {
    const v = s.proximoVence;
    const fecha = v ? fechaDeAlta(v.fecha, getLang()) : "";
    return { quedan: s.quedan, vence: v && fecha ? { fecha, cuantos: v.cuantos } : null, ...(acc.regaloLleno ? { lleno: true } : {}) };
  }

  function pagoEnLaVista(): PagoEnLaVista {
    return {
      idioma: getLang(),
      alta: compra.alta,
      medios: compra.medios,
      fase: compra.fase,
      orden: compra.orden,
      falta: compra.falta,
      buscando: compra.buscando,
      noVisto: compra.noVisto,
      tarda: compra.tarda,
      noLlego: compra.noLlego,
      vencida: compra.orden !== null && Date.now() >= compra.orden.vence,
      error: compra.error,
      arreglo: compra.arreglo,
      medio: compra.medio,
      cambio: !!opciones.alQr,
      conSaldo: acceso?.saldo ? { saldo: compra.saldo, corto: compra.corto, fase: compra.saldoFase, incierto: compra.incierto, motivo: compra.motivo } : null,
    };
  }

  /**
   * El panel de esta orden, en este idioma y con lo que dice Más detalles: el mismo elemento mientras no cambie nada.
   * `abrirPrincipal`: la principal del pie es Ya pagué, y Abrir en mi app de pagos puede ser la principal del panel.
   */
  function panelDePago(p: PanelDePago, abrirPrincipal: boolean): HTMLElement {
    panelArmado = panelDeLaOrden(panelArmado, p, getLang(), {
      abrirPrincipal,
      alSinForma: pintar,
      alCambiar: (ev) => {
        if (confiable(ev)) void hacer("estoy-en-bolivia");
      },
    });
    return panelArmado.el;
  }

  function boton(b: Secundario | Boton, clase: string): HTMLButtonElement {
    const el = document.createElement("button");
    el.type = "button";
    el.className = clase;
    el.dataset.accion = b.accion;
    el.textContent = texto(b);
    el.disabled = b.apagado;
    return el;
  }

  function parrafo(x: Texto, clase = "cl-texto-caja"): HTMLParagraphElement {
    const p = document.createElement("p");
    p.className = clase;
    if (x.clave === "protCodeLead" || x.clave === "altaCuponListo") {
      // En negrita lo que importa: a dónde fue el código, o el cupón que se va a usar.
      const hueco = x.clave === "protCodeLead" ? "mail" : "codigo";
      const [antes, despues] = t(x.clave).split(`{${hueco}}`);
      const b = document.createElement("b");
      b.textContent = x.vars?.[hueco] ?? "";
      if (hueco === "codigo") b.className = "cl-cupon-listo";
      p.append(antes ?? "", b, despues ?? "");
    } else p.textContent = texto(x);
    return p;
  }

  /**
   * Lo plegado de una caja, con su propio resumen. Se arma de nuevo con cada pintada, así que se recuerda por resumen
   * si la persona lo abrió: un repintado no se lo cierra en la cara ni abre otro pliegue de la misma pantalla.
   */
  function pliegue(xs: Texto[], resumen = "pagoMasDetalles"): HTMLDetailsElement {
    const d = document.createElement("details");
    d.className = "mas cl-detalles";
    d.open = detallesAbiertos.has(resumen);
    const s = document.createElement("summary");
    s.dataset.accion = "mas-detalles";
    // Cada pliegue se reconoce por su resumen: el foco vuelve a este y no al primero que se llame igual.
    s.dataset.pliegue = resumen;
    s.textContent = t(resumen);
    d.append(s);
    for (const x of xs) d.append(parrafo(x, "cl-texto-caja cl-ayuda"));
    d.addEventListener("toggle", () => {
      if (d.open) detallesAbiertos.add(resumen);
      else detallesAbiertos.delete(resumen);
    });
    return d;
  }

  function pintar(): void {
    if (cerrado) return;
    const antes = document.activeElement;
    const enfocado = antes instanceof HTMLElement && raiz.contains(antes) ? antes : null;
    const enfocadoPliegue = enfocado ? (enfocado.dataset.pliegue ?? null) : null;
    const enfocadoAccion = enfocado ? (enfocado.dataset.accion ?? enfocado.dataset.salida ?? null) : null;
    const deAhora = entrada();
    const v = vistaDe(deAhora);
    seguirLaEspera(esperaDelPaso(deAhora, v));
    segundosPintados = deAhora.codigo?.segundos ?? null;
    const portada = portadaDe(v);
    vistaActual = v;
    // El aviso tiene su propia región: la línea de siempre puede no cambiar cuando aparece la salida. Se escribe una vez,
    // cuando aparece una salida y con la página a la vista: lo que se escribe con la pestaña oculta no se oye. Pasar de
    // Probar de nuevo a Volver a cargar no es una salida nueva: no se anuncia otra vez, y el texto se vacía para que no
    // quede nombrando un botón que ya no está. Se borra cuando ya no hay ninguna salida.
    const salidaVisible = v.cajas
      .flatMap((c) => c.secundarios)
      .find((s) => s.accion === "recargar" || s.accion === "dejar-el-pedido")?.accion;
    if (salidaVisible !== "recargar" && salidaVisible !== "dejar-el-pedido") {
      salidaAnunciada = null;
      if (avisoSalida.textContent) avisoSalida.textContent = "";
    } else if (salidaAnunciada === null) {
      if (document.visibilityState !== "hidden") {
        salidaAnunciada = salidaVisible;
        avisoSalida.textContent = t(salidaVisible === "dejar-el-pedido" ? "clSalidaPedidoAviso" : "clSalidaRecargarAviso");
      }
    } else if (salidaAnunciada !== salidaVisible) {
      salidaAnunciada = salidaVisible;
      avisoSalida.textContent = "";
    }

    raiz.classList.toggle("cl-final", v.final);
    $<HTMLSpanElement>(".cl-modo").textContent = t("netMain");
    for (const b of raiz.querySelectorAll<HTMLButtonElement>(".cl-idioma")) b.setAttribute("aria-pressed", String(b.dataset.lang === getLang()));
    titulo.textContent = t(portada.titulo);
    bajada.replaceChildren();
    if (portada.linea) {
      // La línea conserva la negrita del correo o del cupón, sin anidar otro párrafo.
      const p = parrafo(portada.linea);
      bajada.append(...Array.from(p.childNodes));
    }
    bajada.hidden = !portada.linea;

    pasos.replaceChildren(
      ...portada.filas.map((c) => {
        const s = document.createElement("section");
        // El estado va en `data-estado`, no como clase: `.espera` y `.lista` ya son de otras piezas del sitio.
        s.className = portada.forma === "uno" ? "cl-paso cl-actual cl-sola" : c.abierta ? "cl-paso cl-actual" : "cl-paso";
        s.dataset.parte = c.parte;
        s.dataset.estado = c.estado;
        if (c.ocupada) s.setAttribute("aria-busy", "true");
        if (portada.forma === "dos") {
          // Con dos pendientes, cada fila lleva solo su número y su título. La línea larga queda afuera.
          const cab = document.createElement("div");
          cab.className = "cl-paso-cab";
          const circulo = document.createElement("span");
          circulo.className = "cl-circulo";
          circulo.setAttribute("aria-hidden", "true");
          circulo.textContent = String(c.numero);
          const h = document.createElement("h3");
          h.className = "cl-paso-titulo";
          const sr = document.createElement("span");
          sr.className = "sr-only";
          sr.textContent = `${t("clPasoSr").replace("{n}", String(c.numero))} `;
          h.append(sr, t(c.titulo));
          cab.append(circulo, h);
          s.append(cab);
        }
        if (portada.forma === "dos" && !c.abierta) return s;
        const cuerpo = document.createElement("div");
        cuerpo.className = "cl-paso-cuerpo";
        // La primera línea de la caja ya está debajo del título solo si la portada la usó. En la forma de dos no se repiten párrafos.
        const textosDeLaCaja = portada.forma === "uno" ? (portada.linea ? c.textos.slice(1) : c.textos) : [];
        for (const x of textosDeLaCaja) cuerpo.append(parrafo(x));
        if (c.nota) {
          const n = parrafo(c.nota, "cl-nota-caja");
          n.setAttribute("role", "status");
          cuerpo.append(n);
        }
        const armarError = (): HTMLDivElement | null => {
          if (!c.error) return null;
          const err = document.createElement("div");
          err.className = "cl-error";
          err.setAttribute("role", "alert");
          for (const x of c.error) {
            const p = parrafo(x, "cl-error-texto");
            err.append(p);
            // La clave dice si es nuestro o de la persona (un cupón usado no avisa). Repintar no repite el aviso.
            avisarError(x.clave, c.campo === "cupon" ? "cupon" : "cuenta", undefined, p);
          }
          return err;
        };
        // El error del cupón va debajo del campo, junto a lo que hay que corregir; los demás, antes.
        const errorAntes = c.campo === "cupon" ? null : armarError();
        if (errorAntes) cuerpo.append(errorAntes);
        // Los datos para pagar, debajo de la única línea de la caja (cómo pagar, lo que pasó con el pago o el error).
        if (c.pago) cuerpo.append(panelDePago(c.pago, abrirPuedeSerPrincipal(v.principal)));
        if (c.campo) {
          const form = document.createElement("form");
          form.className = "cl-form";
          form.noValidate = true;
          const etiqueta = document.createElement("label");
          const campo = c.campo === "codigo" ? campoCodigo : c.campo === "cupon" ? campoCupon : c.campo === "enlace" ? campoEnlace : campoCorreo;
          etiqueta.htmlFor = campo.id;
          etiqueta.className = "cl-etiqueta";
          // El enlace no lleva etiqueta a la vista: el título y la línea ya dicen qué es. Para quien lee la pantalla, su nombre.
          if (c.campo === "enlace") {
            etiqueta.classList.add("sr-only");
            campoEnlace.value = enlaceDelPremio();
          }
          etiqueta.textContent = t(c.campo === "codigo" ? "clCodigoLabel" : c.campo === "cupon" ? "altaCuponLabel" : c.campo === "enlace" ? "clCopiarEnlace" : "protMailLabel");
          if (c.campo === "correo") campoCorreo.placeholder = t("protMailLabel");
          campo.disabled = c.ocupada;
          form.append(etiqueta, campo);
          if (c.campo === "cupon") {
            const ayuda = document.createElement("p");
            ayuda.id = "cl-cupon-ayuda";
            ayuda.className = "cl-texto-caja cl-ayuda";
            ayuda.textContent = t("altaCuponAyuda");
            form.append(ayuda);
            const err = armarError();
            if (err) form.append(err);
            campoCupon.setAttribute("aria-invalid", String(!!c.error));
          }
          form.addEventListener("submit", (ev) => {
            ev.preventDefault();
            if (!confiable(ev)) return;
            // Lo escrito cambia qué está prendido: se mira de nuevo, no la vista de la última pintada.
            const ahora = vistaDe(entrada());
            const p = ahora.principal;
            if (p && !p.apagado && (p.accion === "confirmar-codigo" || p.accion === "mandar-a-mano" || p.accion === "usar-cupon")) void hacer(p.accion);
            else {
              const sec = ahora.cajas.flatMap((x) => x.secundarios).find((x) => x.accion === "mandar-a-mano" && !x.apagado);
              if (sec) void hacer("mandar-a-mano");
            }
          });
          cuerpo.append(form);
        }
        for (const sec of c.secundarios) {
          const b = boton(sec, sec.forma === "texto" ? "cl-texto" : "cl-secundario");
          b.addEventListener("click", (ev) => {
            if (!confiable(ev)) return;
            void hacer(sec.accion);
          });
          cuerpo.append(b);
          if (sec.ayuda) cuerpo.append(pliegue([sec.ayuda], v.resumenAyuda ?? "clQueEsDesbloqueo"));
        }
        if (c.ayuda) cuerpo.append(pliegue([c.ayuda], v.resumenAyuda ?? "clQueEsDesbloqueo"));
        if (c.cierre?.length) cuerpo.append(pliegue(c.cierre, "altaNoTengoResumen"));
        if (c.detalles?.length) cuerpo.append(pliegue(c.detalles));
        if (cuerpo.childNodes.length > 0) s.append(cuerpo);
        return s;
      }),
    );

    notas.replaceChildren(
      ...v.notas.map((k) => {
        const p = document.createElement("p");
        p.className = "cl-nota";
        p.textContent = t(k);
        return p;
      }),
    );
    notas.hidden = v.notas.length === 0;

    // El pie: la línea de estado, la principal, y las salidas. Si la línea dice lo mismo que la principal apagada
    // («Activando tu cuenta…»), se la oye pero no se la ve: una vez a la vista alcanza, y es el botón.
    estado.textContent = v.estado ? texto(v.estado) : "";
    const repitePrincipal = !!v.estado && !!v.principal && v.principal.apagado && v.estado.clave === v.principal.clave;
    const soloLectura = v.estado?.clave === "clActivada" || v.estado?.clave === "clProtegida";
    // Lo que ya se ve debajo del título tampoco se repite en el pie: queda solo para los lectores de pantalla.
    const yaEnLaLinea = !!v.estado && portada.linea?.clave === v.estado.clave;
    estado.classList.toggle("sr-only", repitePrincipal || soloLectura || yaEnLaLinea);
    const p = v.principal;
    principal.hidden = !p;
    if (p) {
      const firma = `${p.accion}|${p.clave}`;
      if (firma.split("|")[0] !== accionPrincipal.split("|")[0]) cambioEn = Date.now();
      accionPrincipal = firma;
      principal.dataset.accion = p.accion;
      principal.textContent = texto(p);
      principal.disabled = p.apagado;
      marcarOcupada(p);
    } else accionPrincipal = "";
    // Mientras Abrir en mi app de pagos es la principal del panel, la del pie se ve secundaria.
    marcarElPie(v.cajas.some((c) => c.pago) && panelArmado ? panelArmado.el : null, principal);
    volver.hidden = !v.volver;
    volver.textContent = t("clVolver");
    if (v.volver) volver.dataset.accion = "volver";
    practicar.hidden = !v.practicar;
    practicar.textContent = v.practicar ? texto(v.practicar) : "";
    practicar.disabled = !!v.practicar?.apagado;

    salidasFila.hidden = !v.salidas;
    aPrueba.textContent = t("modeSwitchToTest");
    cerrarSes.textContent = t("acctSignOut");
    aPrueba.hidden = !v.salidas?.prueba;
    aPrueba.disabled = !!v.salidas?.prueba?.apagado;
    cerrarSes.disabled = !!v.salidas?.cerrar.apagado;
    ubicarPiezas();

    // Se abrió con la principal apagada (revisando) y el foco en el título: cuando se prende, el foco pasa a ella.
    if (document.activeElement === titulo && !principal.disabled && !principal.hidden) principal.focus({ preventScroll: true });
    // El foco vuelve a donde estaba, si sigue ahí.
    if (enfocado && (!document.activeElement || !raiz.contains(document.activeElement))) {
      // Un elemento que se volvió a poner (los «Copiar» del panel del pago) recupera el foco tal cual.
      const reusado = !!panelArmado && panelArmado.el.contains(enfocado) && enfocado.isConnected;
      const porAccion = enfocadoAccion
        ? raiz.querySelector<HTMLElement>(`[data-accion="${enfocadoAccion}"]:not([disabled]), [data-salida="${enfocadoAccion}"]:not([disabled])`)
        : null;
      const de = reusado
        ? enfocado
        : enfocado === campoCodigo || enfocado === campoCorreo || enfocado === campoCupon || enfocado === campoEnlace
          ? enfocado.isConnected && !(enfocado as HTMLInputElement).disabled
            ? enfocado
            : null
          : enfocadoPliegue
            ? raiz.querySelector<HTMLElement>(`[data-pliegue="${enfocadoPliegue}"]`)
            : porAccion;
      // Se fue el botón de la salida que tenía el foco: va al que tomó su lugar (Volver a cargar después de Probar de
      // nuevo). Si no hay, al pie cuando dice algo, para no volver a leer el título. Con el pie vacío, que mide cero, al
      // respaldo de siempre.
      const deSiempre = principal.disabled || principal.hidden ? titulo : principal;
      const sucesor =
        enfocadoAccion === "dejar-el-pedido" ? raiz.querySelector<HTMLElement>('[data-accion="recargar"]:not([disabled])') : null;
      const respaldo =
        enfocadoAccion === "recargar" || enfocadoAccion === "dejar-el-pedido"
          ? (sucesor ?? (estado.textContent?.trim() ? estado : deSiempre))
          : deSiempre;
      (de ?? respaldo).focus({ preventScroll: true });
    }
    const corriendo = st.codigo && Date.now() - st.codigo.desde < (OTRO_CODIGO_S + 1) * 1000;
    if (corriendo && !tic) tic = setInterval(alTic, 1000);
    if (!corriendo && tic) {
      clearInterval(tic);
      tic = null;
    }
  }
  repintar = pintar;

  /** Cada segundo con un código mandado: la cuenta de «Otro código en…», y a los 20 y 30 segundos, la vista entera. */
  function alTic(): void {
    if (cerrado || !st.codigo) return;
    const s = Math.floor((Date.now() - st.codigo.desde) / 1000);
    // Si el intervalo se atrasa y salta de 19 a 21, también se cruzó el 20: se compara con lo que tenía la última pintada.
    const antes = segundosPintados ?? s;
    const cruzo = (marca: number): boolean => antes < marca && s >= marca;
    // Pasada la ventana (31 segundos) se pinta una vez más: ahí se apaga el intervalo.
    if (cruzo(SPAM_S) || cruzo(OTRO_CODIGO_S) || s > OTRO_CODIGO_S) return pintar();
    const b = raiz.querySelector<HTMLButtonElement>('[data-accion="otro-codigo"]');
    if (b && b.disabled) b.textContent = t("clOtroCodigoEn").replace("{s}", String(OTRO_CODIGO_S - s));
  }

  /**
   * Dónde va cada pieza según la pantalla. Con poca altura (celular acostado, laptop a 200 %), las salidas bajan al
   * final del cuerpo y en el pie queda la principal. Desde una tablet (`ANCHA`), las notas de las salidas pasan al pie:
   * debajo de las salidas, o a su izquierda con dos columnas. Así los pasos terminan en su botón, sin texto en el medio.
   */
  function ubicarPiezas(): void {
    const mira = (q: string): boolean => typeof matchMedia === "function" && matchMedia(q).matches;
    const bajo = mira("(max-height: 480px)");
    const donde = bajo ? contenido : pie;
    if (salidasFila.parentElement !== donde) {
      if (bajo) contenido.append(salidasFila);
      else pie.insertBefore(salidasFila, accionDelPie);
    }
    const ancha = mira(ANCHA);
    if (ancha && notas.parentElement !== pie) pie.prepend(notas);
    if (!ancha && notas.parentElement !== contenido) pasos.after(notas);
  }

  /** El campo recibe el foco y se lleva a la vista: en un celular chico la caja puede quedar abajo. */
  function enfocarCampo(campo: HTMLInputElement): void {
    campo.focus({ preventScroll: true });
    // En el celular, al medio: el campo no queda pegado al pie y se ve lo que dice arriba a dónde fue el código. Con el
    // pie pegado al contenido (`ANCHA`), solo lo justo: el título no se va de la vista.
    const ancha = typeof matchMedia === "function" && matchMedia(ANCHA).matches;
    campo.scrollIntoView?.({ block: ancha ? "nearest" : "center" });
    // Con un error debajo del campo (el del cupón), que se lea entero: los que dicen qué hacer son largos y, en un
    // celular chico, quedaban bajo el pie. Lo justo para verlo, sin sacar el campo de la vista.
    const error = campo.form?.querySelector(".cl-error");
    if (error) error.scrollIntoView?.({ block: "nearest" });
  }

  /* ------------------------------------------------ leer cómo está la cuenta */

  function aplicar(e: EstadoOficial): void {
    const antes = st.est;
    st.est = e;
    // Lo que sigue al canje lleva su propia cuenta de lo que corre: una lectura de fondo solo trae el estado.
    if (acc.cadena) return pintar();
    if (st.corre === "revisando") st.corre = null;
    if (e.activacion === "lista") votoSalioEn = null;
    const guardado = votoGuardadoEnCurso();
    const marca = votoSalio(guardado);
    // Con un voto en curso (activando o esperando que la cuenta aparezca) el sondeo sin pedido no arranca. Durante los
    // 65 segundos después de un voto que salió, tampoco: la cuenta se ve preparando hasta que existe. Sin nada corriendo,
    // eso es que tarda (también si decía sin conexión: esta lectura contestó), y la falla no se borra. La de un toque
    // posterior que no salió (la que ya dice lo que pasó) también se queda: borrarla, sin sondeo, dejaría la pantalla
    // girando. Pasado ese tiempo, lo de siempre: la falla se borra y el sondeo busca el pedido.
    const conUnVoto = st.corre === "activando" || st.corre === "esperando";
    const seCrea = marca && e.activacion === "preparando" && !conUnVoto;
    if (!cuentaSesionViva()) st.falla = "sesion";
    else if (seCrea) {
      if (st.falla === null || st.falla === "red") st.falla = "tarda";
    } else if (st.falla && ["red", "tarda", "fallo", "rara", "servicio", "prot-red"].includes(st.falla)) st.falla = null;
    else if (st.falla === "sin-pedido" && e.activacion !== "preparando") st.falla = null;
    if (antes.activacion !== "lista" && e.activacion === "lista") {
      if (st.corre === "activando" || st.corre === "esperando") {
        st.corre = null;
        // La activación que se esperaba entró: el servidor lo tiene que saber, y el cupo, también.
        if (acceso) void releerElAccesoTrasActivar();
      }
      st.aviso = e.proteccion === "lista" ? null : "clActivada";
    }
    if (antes.proteccion !== "lista" && e.proteccion === "lista") {
      marcarCodigo(false);
      st.codigo = null;
      st.codigoRecargado = false;
      if (antes.proteccion === "aparato-nuevo") st.aviso = `clAparatoListo${celular ? "Cel" : "Compu"}`;
      else st.aviso = "clProtegida";
    }
    if (e.proteccion !== "lista" && leerMarca() && !st.codigo) st.codigoRecargado = true;
    // Sin pedido todavía: se mira cada 4 segundos durante 20 (o hasta la hora del toque), y si no aparece, se dice.
    if (e.activacion !== "preparando") {
      // Sin preparar, el sondeo queda limpio: el próximo empieza de cero, con sus 20 segundos completos, y la vuelta que
      // estaba programada no abre otro.
      if (sondeo) {
        clearTimeout(sondeo);
        relojes.delete(sondeo);
        sondeo = null;
      }
      sondeoTope = Infinity;
      sondeoHasta = 0;
      sondeoCompleto = true;
    }
    if (e.activacion === "preparando" && !conUnVoto && !marca && e.proteccion !== "aparato-nuevo" && e.proteccion !== "sin-forma") sondear();
    if (e.activacion === "preparando" && !conUnVoto && marca) releerCuandoVenzaElVoto(guardado);
    else if (relojDelVotoGuardado) {
      clearTimeout(relojDelVotoGuardado);
      relojes.delete(relojDelVotoGuardado);
      relojDelVotoGuardado = null;
    }
    pintar();
  }

  /** Cuánto falta para que venza el voto guardado, o 0 si no hay o no se pudo saber. */
  function faltaDelVotoGuardado(): number {
    try {
      return cuenta.votoDeActivacionFalta?.() ?? 0;
    } catch {
      return 0;
    }
  }

  /**
   * Con un voto guardado antes de recargar la pantalla no sondea el pedido (el voto ya salió), pero sí lee la cuenta, solo
   * lectura: cada 4 segundos y medio mientras el voto siga en su ventana, y una vez más justo después de que venza. Así la
   * cuenta que aparece se ve enseguida y, vencido el voto, la pantalla ofrece la activación sin ningún aviso. Leer nunca
   * vota. Una lectura que no contesta (un error, un 429, un tope, o un «no se sabe») no cambia la pantalla, como con
   * «activando», y la siguiente espera más (9 segundos, el doble después, hasta 30) para no cargar al proveedor cuando muchas
   * personas comparten el wifi. Si la última lectura al vencer el voto no contesta, se lee una vez más con ese retroceso, y si
   * sigue sin saberse, se lee de la forma normal: la pantalla dice lo que pasa y vuelve a tener su botón. Nunca queda sin una
   * lectura pendiente ni sin botón. Termina cuando ya no hay voto, la cuenta aparece o se cierra el paso.
   *
   * `vioElVoto`: quien llama acaba de ver el voto guardado en curso (`aplicar`, que por eso no arrancó el sondeo). Si venció
   * entre esa pregunta y la de cuánto falta, la lectura de justo después del vencimiento se arma igual: sin ella la pantalla
   * quedaba en preparando sin ninguna lectura pendiente. Vencido el voto, esa lectura ya no vuelve a armar otra.
   */
  function releerCuandoVenzaElVoto(vioElVoto = false): void {
    if (relojDelVotoGuardado || cerrado || !cuenta.votoDeActivacionFalta) return;
    if (st.est.activacion !== "preparando" || st.corre === "activando" || st.corre === "esperando") return;
    const falta = faltaDelVotoGuardado();
    if (!(falta > 0)) {
      if (vioElVoto) armarLecturaDelVoto(500);
      return;
    }
    const espera = fallasDeLaRelectura > 0 ? Math.min(30_000, 9_000 * 2 ** (fallasDeLaRelectura - 1)) : CADA_LECTURA_MS + 500;
    armarLecturaDelVoto(Math.min(espera, falta + 500));
  }

  function armarLecturaDelVoto(ms: number): void {
    relojDelVotoGuardado = despues(() => {
      relojDelVotoGuardado = null;
      void leer(true, undefined, false, true).finally(() => {
        if (cerrado) return;
        const sinRespuesta = lecturaSinRespuesta;
        fallasDeLaRelectura = sinRespuesta ? fallasDeLaRelectura + 1 : 0;
        if (!sinRespuesta) relecturasTrasVencer = 0;
        else if (!(faltaDelVotoGuardado() > 0)) {
          // El voto ya venció y la última lectura no contestó: una más con retroceso, y si sigue igual, la lectura normal.
          if (relecturasTrasVencer++ === 0) armarLecturaDelVoto(Math.min(30_000, 9_000 * 2 ** (fallasDeLaRelectura - 1)));
          else {
            relecturasTrasVencer = 0;
            void leer(true);
          }
          return;
        }
        releerCuandoVenzaElVoto();
      });
    }, ms);
  }

  function cuentaSesionViva(): boolean {
    try {
      return cuenta.sesionViva();
    } catch {
      return false;
    }
  }

  /**
   * Lee cómo está la cuenta, con su tope. Con `hasta` (la hora de un toque, o la de una última lectura), tampoco pasa de
   * esa hora. Con `soloSiLista`, no cambia la pantalla salvo que la cuenta esté lista: así una lectura de fondo no borra
   * la falla que se acaba de mostrar.
   */
  async function leer(fresco = true, hasta?: number, soloSiLista = false, silenciosa = false): Promise<void> {
    const n = ++lecturas;
    let e: EstadoOficial | null = null;
    /** La lectura no contestó a tiempo: con conexión, tarda. Sin ella, o si falló, de red. */
    let noContesto = false;
    enVuelo++;
    try {
      const lectura = cuenta.estadoOficial(fresco);
      e = await (hasta === undefined ? conTopeSimple(lectura, TOPE_LECTURA_MS) : conTopeDelPaso(lectura, Math.min(Date.now() + TOPE_LECTURA_MS, hasta)));
    } catch (x) {
      e = null;
      noContesto = mensaje(x) === "tope" || mensaje(x) === "tarda";
    } finally {
      enVuelo--;
    }
    lecturaSinRespuesta = e === null || (silenciosa && e.activacion === "no-se-sabe");
    // Un aviso que llegó mientras se leía se atiende una vez, al terminar: nunca dos lecturas por un mismo aviso.
    if (enVuelo === 0 && releerAlTerminar) {
      releerAlTerminar = false;
      alAviso();
    }
    if (cerrado || n !== lecturas) return;
    if (soloSiLista && e?.activacion !== "lista") return;
    if (!e && acc.cadena) return;
    // La relectura del voto guardado es de fondo: si no contesta o no sabe, la pantalla queda como está (salvo sin sesión).
    if (silenciosa && lecturaSinRespuesta && cuentaSesionViva()) return;
    if (!e) {
      // Con el voto en vuelo o esperando el pedido, una lectura de fondo que no contestó no dice que algo no salió: lo que
      // corre sigue girando y termina solo, a la hora de su toque. Tampoco sin conexión: mostrar ahí la falla de red cambia
      // la acción principal con el voto todavía sin resolver.
      if (cuentaSesionViva() && (st.corre === "activando" || st.corre === "esperando")) return pintar();
      if (st.corre === "revisando") st.corre = null;
      st.falla = !cuentaSesionViva() ? "sesion" : noContesto && !sinConexion() ? "tarda" : "red";
      pintar();
      return;
    }
    aplicar(e);
  }

  function sondear(): void {
    if (sondeo || sondeoAgotado) return;
    const ahora = Date.now();
    if (sondeoHasta === 0) sondeoHasta = ahora + SONDEO_SIN_PEDIDO_MS;
    if (ahora >= sondeoHasta) {
      sondeoHasta = 0;
      sondeoTope = Infinity;
      sondeoAgotado = true;
      if (sondeoCompleto) st.sinPedidoVeces += 1;
      sondeoCompleto = true;
      st.falla = st.sinPedidoVeces >= 2 ? "sin-pedido-fin" : "sin-pedido";
      return;
    }
    // El sondeo de un toque no pasa de su hora: la última vuelta llega a esa hora y lo dice sin leer otra vez.
    const tope = sondeoTope;
    const deUnToque = tope !== Infinity;
    sondeo = despues(
      () => {
        sondeo = null;
        if (deUnToque && Date.now() >= sondeoHasta) {
          // Si su hora pasó con la pestaña escondida, una lectura más, con su tope, antes de decir que no hay pedido.
          if (vencioEscondida(sondeoHasta)) {
            void leer(true, Date.now() + TOPE_LECTURA_MS);
            return;
          }
          sondear();
          pintar();
          return;
        }
        void leer(true, deUnToque ? tope : undefined);
      },
      deUnToque ? Math.min(CADA_LECTURA_MS, sondeoHasta - ahora) : CADA_LECTURA_MS,
    );
  }

  /**
   * Avisos de la cuenta (otra pestaña, volver a la pestaña, el kit): se vuelve a leer, de a uno. Con una lectura en
   * vuelo, el aviso solo queda anotado y se lee una vez cuando termina.
   */
  let releer: ReturnType<typeof setTimeout> | null = null;
  function alAviso(): void {
    // Lo que sigue al canje ya mira la cuenta a su ritmo: un aviso no suma lecturas.
    if (releer || cerrado || acc.cadena) return;
    if (enVuelo > 0) {
      releerAlTerminar = true;
      return;
    }
    releer = despues(() => {
      releer = null;
      void leer(true);
    }, 300);
  }

  /* ------------------------------------------------ las acciones */

  /** El reloj de «está tardando»: a los 8 segundos de empezar lo que corre, `lento`. Lo reinicia `correr`. */
  function armarLento(): void {
    st.lento = false;
    if (relojLento) clearTimeout(relojLento);
    relojLento = despues(() => ((st.lento = true), pintar()), LENTO_MS);
  }

  /**
   * El reloj de la salida: empieza cuando aparece algo que gira y se borra cuando se va. Mide con la hora de verdad y con
   * el reloj monótono. Su temporizador da la espera por cumplida aunque la hora de pared vaya atrasada. Nunca corta, nunca
   * lee y nunca vota.
   */
  function seguirLaEspera(gira: boolean): void {
    if (!gira) {
      giraDesde = 0;
      giraDesdeMonotono = 0;
      estuvoOculta = false;
      esperaPasada = false;
      if (relojDeLaEspera) {
        clearTimeout(relojDeLaEspera);
        relojes.delete(relojDeLaEspera);
        relojDeLaEspera = null;
      }
      return;
    }
    if (giraDesde !== 0) return;
    giraDesde = Date.now();
    giraDesdeMonotono = performance.now();
    estuvoOculta = typeof document !== "undefined" && document.visibilityState === "hidden";
    relojDeLaEspera = despues(() => {
      relojDeLaEspera = null;
      esperaPasada = true;
      pintar();
    }, ESPERA_SIN_SALIDA_MS);
  }

  function pararLento(): void {
    st.lento = false;
    if (relojLento) clearTimeout(relojLento);
    relojLento = null;
  }

  function correr(c: Corre): void {
    st.corre = c;
    if (c && c !== "mandando" && c !== "cerrando") armarLento();
    else pararLento();
  }

  /**
   * El voto que activa la cuenta: el único lugar de la página que lo pide (una prueba lo fija). Lo llaman solo «Activar
   * mi cuenta», «Activar con mi cupón» y «Probar de nuevo» después de un canje, siempre desde un toque de la persona.
   * Cada llamada lleva la hora límite de su toque, y deja anotado si la activación dijo pendiente (`votoSalioEn`): lo
   * que contesta manda. Pendiente pone la hora nueva, y activada o no hay limpian la marca. Si el toque termina sin
   * contestar (rechaza, por ejemplo sin tiempo para votar), la marca del voto anterior queda, como queda en el motor.
   */
  function votarLaActivacion(t: Toque): Promise<ResultadoDeActivar> {
    return cuenta.activarCuenta({ hasta: t.hasta }).then((r) => {
      votoSalioEn = r === "pendiente" ? performance.now() : null;
      return r;
    });
  }

  async function activar(t: Toque): Promise<void> {
    // Falla cerrado: sin el acceso confirmado (o sin el build del plan B1), no hay voto, aunque el botón llegara a estar.
    if (!activarPermitido(entrada())) return;
    st.falla = null;
    st.aviso = null;
    sondeoTope = Infinity;
    correr("activando");
    pintar();
    try {
      const r = await votarLaActivacion(t);
      if (cerrado) return;
      if (r === "activada") {
        correr(null);
        st.est = { ...st.est, activacion: "lista" };
        st.aviso = st.est.proteccion === "lista" ? null : "clActivada";
        pintar();
        void leer(false);
        if (acceso) void releerElAccesoTrasActivar();
        return;
      }
      if (r === "no-hay") {
        correr(null);
        st.est = { ...st.est, activacion: "preparando" };
        // El sondeo sin pedido, sin pasar de la hora del toque: la última lectura empieza con tiempo para su tope entero.
        const completo = Date.now() + SONDEO_SIN_PEDIDO_MS;
        sondeoHasta = Math.min(completo, t.hasta - TOPE_LECTURA_MS);
        sondeoCompleto = sondeoHasta >= completo;
        sondeoTope = t.hasta;
        sondeoAgotado = false;
        sondear();
        pintar();
        return;
      }
      // Pendiente: el voto salió (o lo tiene otra pestaña) y la cuenta todavía no aparece. Se mira cada 4 segundos hasta la
      // hora del toque, sin votar otra vez. Sin tiempo, tarda en el acto, y una lectura de fondo por si ya quedó lista.
      if (Date.now() >= t.hasta) {
        correr(null);
        st.falla = sinConexion() ? "red" : "tarda";
        pintar();
        void leer(true, undefined, true);
        return;
      }
      correr("esperando");
      pintar();
      void esperarActivacion(t);
    } catch (e) {
      if (cerrado) return;
      correr(null);
      st.falla = fallaDeActivar(e, cuentaSesionViva());
      pintar();
    }
  }

  /**
   * El voto salió y la cuenta todavía no aparece: se lee cada 4 segundos hasta la hora del toque, sin votar otra vez. Si
   * aparece, `aplicar` la da por lista. Si no, tarda (o sin conexión). Si la hora pasó con la pestaña escondida, antes una
   * lectura más, con su tope, decide.
   */
  async function esperarActivacion(t: Toque): Promise<void> {
    while (Date.now() < t.hasta) {
      await pausaDelPaso(CADA_LECTURA_MS, t.hasta);
      if (cerrado || st.corre !== "esperando") return;
      if (Date.now() >= t.hasta) break;
      await leer(true, t.hasta);
      if (cerrado || st.corre !== "esperando") return;
    }
    if (vencioEscondida(t.hasta)) {
      await leer(true, Date.now() + TOPE_LECTURA_MS);
      if (cerrado || st.corre !== "esperando") return;
    }
    correr(null);
    st.falla = sinConexion() ? "red" : "tarda";
    pintar();
  }

  /* ------------------------------------------------ el acceso y el cupón (el cobro por uso) */

  /** Lo que dijo el servidor del acceso. */
  function aplicarAcceso(r: ResultadoDeAlta<EstadoDeAlta>): void {
    versionDelAcceso += 1;
    if (r.ok) {
      // Con el acceso dado, por el camino que sea, ya no queda un pago por confirmar.
      if (r.datos.acceso !== "ninguno") pagoPorConfirmar = false;
      acc.estado = r.datos.acceso === "ninguno" ? "ninguno" : "con";
      acc.por = r.datos.acceso === "ninguno" ? null : r.datos.acceso;
      acc.fondeo = r.datos.fondeo;
      acc.error = null;
      acc.arreglo = "probar";
      // El regalo solo se ofrece si hay cómo pedirlo. Sin el campo (el servicio de antes), nada cambia.
      acc.bienvenida = acceso?.reclamar ? (r.datos.bienvenida ?? null) : null;
      acc.cupo = r.datos.acceso === "ninguno" ? null : (r.datos.sorteos ?? null);
      return;
    }
    acc.estado = "error";
    acc.error = { clave: r.clave, vars: r.vars };
    acc.arreglo = arregloDe(r);
  }

  /** Qué acceso tiene la persona: al abrir y con «Probar de nuevo». Sin token no se pregunta (lo dice `acceso.estado`). */
  async function leerAcceso(): Promise<void> {
    if (!acceso || acc.cadena) return;
    const n = ++lecturasDeAcceso;
    acc.estado = "revisando";
    acc.error = null;
    // Esta lectura puede durar hasta 17 segundos: con nada más corriendo, el reloj de «está tardando» es suyo.
    if (st.corre === null) armarLento();
    pintar();
    // Lo que se vende, a la par del acceso: la caja no ofrece un paquete que el servidor no vende ahora.
    // Con las palabras de los precios (sorteos o eventos): una cuenta nueva todavía no tiene de dónde saberlo.
    const ofertaLeida = Promise.all([leerLaOferta(), conTopeSimple(contarSegunPrecios(() => !cerrado), TOPE_LECTURA_MS).catch(() => false)]);
    let r: ResultadoDeAlta<EstadoDeAlta>;
    try {
      r = await conTopeSimple(acceso.estado(), TOPE_LECTURA_SERVIDOR_MS);
    } catch {
      r = { ok: false, clave: "altaErrServicio", vars: {}, motivo: "sin-red", estado: 0 };
    }
    await ofertaLeida;
    if (cerrado || n !== lecturasDeAcceso) return;
    // Sin la compra en el build, o sin orden abierta, ni una espera de más: el paso de siempre.
    if (r.ok && acceso.pago && r.datos.orden && r.datos.acceso === "ninguno") {
      r = await retomarLaOrden(r);
      if (cerrado || n !== lecturasDeAcceso) return;
    } else {
      acc.orden = null;
      acc.cobro = null;
    }
    aplicarAcceso(r);
    if (st.corre === null) pararLento();
    pintar();
    // Se abrió para escribir el cupón y nadie tocó nada todavía: el foco va al campo.
    if (acc.escribiendo && campoCupon.isConnected && !campoCupon.disabled && document.activeElement === titulo) enfocarCampo(campoCupon);
  }

  /**
   * Al volver con una orden abierta (y con la compra en el build): antes de pintar, una sola pregunta por su pago, en vez
   * de tirarla. Si ya está pagada, el acceso lo vuelve a decir el servidor (`/v1/alta/estado`, que ya la cuenta como
   * pago): el sitio no lo da por su cuenta, y antes del voto se pregunta otra vez como siempre (`accesoParaVotar`). Si el
   * estado no lo confirma, queda su motivo con Probar de nuevo, que lo vuelve a leer por el camino del pago recibido, como
   * después de Ya pagué. Si no está pagada, la orden y lo que llegó quedan guardados (`acc.orden`, `acc.cobro`). Si el
   * pago no contesta, el acceso que ya se leyó vale igual: la orden no traba nada.
   */
  async function retomarLaOrden(r: Extract<ResultadoDeAlta<EstadoDeAlta>, { ok: true }>): Promise<ResultadoDeAlta<EstadoDeAlta>> {
    const o = r.datos.orden;
    if (!acceso?.pago || !o || r.datos.acceso !== "ninguno") return r;
    acc.orden = o;
    acc.cobro = null;
    let p: ResultadoDeAlta<PagoDeOrden> | null;
    try {
      p = await conTopeSimple(acceso.pago(o.id), TOPE_LECTURA_SERVIDOR_MS);
    } catch {
      p = null;
    }
    if (cerrado) return r;
    if (p?.ok) acc.cobro = p.datos;
    // Sin pagar, o sin saberlo: la orden entera, para volver a mostrar a dónde pagar y lo que ya llegó.
    if (!p?.ok || !p.datos.pagada) {
      await retomarLosDatos(o, p?.ok && !p.datos.pagada ? p.datos : null);
      return r;
    }
    let otra: ResultadoDeAlta<EstadoDeAlta>;
    try {
      otra = await conTopeSimple(acceso.estado(), TOPE_LECTURA_SERVIDOR_MS);
    } catch {
      otra = { ok: false, clave: "altaErrServicio", vars: {}, motivo: "sin-red", estado: 0 };
    }
    if (cerrado) return r;
    acc.orden = null;
    if (otra.ok && otra.datos.acceso !== "ninguno") {
      st.aviso = "pagoListo";
      return otra;
    }
    if (!otra.ok && otra.clave === "altaErrCuentaDeOtro") return otra;
    // Pagada y sin el acceso confirmado: su motivo, con Probar de nuevo, aunque no haya paquete a la venta.
    pagoPorConfirmar = true;
    const motivo = otra.ok ? { clave: "pagoErrRed" } : textoDelErrorDelPago(otra);
    return { ok: false, clave: motivo.clave, vars: motivo.vars ?? {}, motivo: otra.ok ? "sin-red" : otra.motivo, estado: otra.ok ? 0 : otra.estado };
  }

  /* ------------------------------------------------ la compra del primer paquete */

  /** Lo que se vende ahora. Si no contesta, nada: ante la duda no se ofrece comprar. */
  async function leerLaOferta(): Promise<void> {
    if (!compraEnElBuild || !acceso?.oferta) return;
    try {
      compra.alta = (await conTopeSimple(acceso.oferta(), TOPE_LECTURA_MS)).alta;
    } catch {
      compra.alta = null;
    }
  }

  /**
   * Al volver con la orden del primer paquete sin pagar: se pide la orden entera (el servidor devuelve la misma mientras
   * siga abierta), para mostrar otra vez a dónde pagar, y lo que ya llegó. Nadie mira solo hasta que la persona toque Ya
   * pagué. Si no se puede pedir, o no se sabe cuánto le llegó, la caja sigue como estaba: no se inventa ningún dato.
   * `cobro`: lo que contestó la pregunta por su pago al volver, o `null` si no contestó. Sin respuesta, en esta apertura
   * no se pregunta el pago otra vez (el servicio acaba de fallar). Si el estado trae lo recibido (el servicio lo manda
   * siempre), se pide la orden y, si es la misma, se muestra con lo que falta según el estado: dos pedidos, el pago y la
   * orden. Si el estado no lo trae, no se pide nada. Si la orden que vuelve es otra, no se muestra nada.
   */
  async function retomarLosDatos(o: OrdenAbierta, cobro: Extract<PagoDeOrden, { pagada: false }> | null): Promise<void> {
    if (!compraEnElBuild || !acceso?.orden || o.producto !== "alta") return;
    // Sin respuesta y sin lo que trae el estado, no hay cómo saber cuánto le llegó: ni se pide la orden.
    if (!cobro && o.recibido === undefined) return;
    const n = ++pedidosDeOrden;
    let r: ResultadoDeAlta<OrdenDePago> | null;
    try {
      r = await conTopeSimple(acceso.orden(o.producto), TOPE_LECTURA_SERVIDOR_MS);
    } catch {
      r = null;
    }
    if (cerrado || n !== pedidosDeOrden || !r?.ok) return;
    const orden = r.datos;
    // Lo que ya llegó a esa orden: lo leído al volver, o lo que trae el estado. Si es otra orden, o de esta no se sabe
    // cuánto le llegó, se pregunta antes de mostrarla. Sin saberlo, la caja sigue como estaba: con una parte ya llegada,
    // el total pagaría de más.
    if (orden.id === o.id && cobro) return ponerLaOrden(orden, faltaDe(cobro.recibido, cobro.total));
    if (orden.id === o.id && o.recibido !== undefined) return ponerLaOrden(orden, faltaDe(o.recibido, o.usdc));
    // Otra orden: se pregunta por su pago antes de mostrarla. Si la pregunta de recién no contestó, no se muestra nada.
    if (!cobro) return;
    const p = await leerElPagoDe(orden.id);
    if (cerrado || n !== pedidosDeOrden || !p?.ok || p.datos.pagada) return;
    ponerLaOrden(orden, faltaDe(p.datos.recibido, p.datos.total));
  }

  /** La orden en mano, para pagarla: de ahí salen la cuenta, el monto y la nota. */
  function ponerLaOrden(o: OrdenDePago, falta: { recibido: string; total: string } | null): void {
    pararLaMirada();
    compra.orden = o;
    compra.fase = "pagando";
    compra.falta = falta;
    compra.noVisto = false;
    compra.tarda = false;
    compra.noLlego = false;
    compra.error = null;
    compra.arreglo = "probar";
    compra.saldoFase = "confirmar";
    compra.incierto = false;
    compra.motivo = null;
    // Cuando vence, la nota deja de mostrarse para pagar aunque nadie toque nada.
    if (relojDelVencimiento) clearTimeout(relojDelVencimiento);
    relojDelVencimiento = null;
    const resta = o.vence - Date.now();
    if (resta > 0 && resta < 7 * 24 * 3_600_000) {
      relojDelVencimiento = despues(() => {
        relojDelVencimiento = null;
        pintar();
      }, resta + 50);
    }
  }

  function pararLaMirada(): void {
    sondeoDelPago?.parar();
    sondeoDelPago = null;
    compra.buscando = false;
  }

  /** De vuelta a la caja del acceso: sin orden a la vista y sin mirar nada. */
  function volverDeLaCompra(): void {
    pararLaMirada();
    if (relojDelVencimiento) clearTimeout(relojDelVencimiento);
    relojDelVencimiento = null;
    compra.fase = "ofrecer";
    compra.orden = null;
    compra.falta = null;
    compra.noVisto = false;
    compra.tarda = false;
    compra.noLlego = false;
    compra.error = null;
    compra.arreglo = "probar";
    // El saldo se vuelve a leer la próxima vez: puede haber cambiado. Un pago que quizás salió lo frena la billetera.
    compra.medios = MEDIOS_DE_PAGO;
    compra.medio = "app";
    compra.saldo = null;
    compra.corto = null;
    compra.saldoFase = "confirmar";
    compra.incierto = false;
    compra.motivo = null;
  }

  /**
   * «3 sorteos oficiales por 3 dólares» con el saldo en el paso: primero se mira en la red si alcanza para el precio que
   * dio el servidor. Si alcanza, se pregunta cómo pagar (el saldo de principal); si no, o si no se pudo mirar, directo a
   * los datos para pagar, como siempre (y si hay algo que no alcanza, el panel lo dice).
   */
  async function elegirComoPagar(): Promise<void> {
    const alta = compra.alta;
    const saldo = acceso?.saldo;
    if (!alta || !saldo || compra.fase === "pidiendo") return;
    const n = ++pedidosDeOrden;
    compra.fase = "pidiendo";
    compra.error = null;
    pintar();
    let s: SaldoDeDolares | null;
    try {
      s = await conTopeSimple(saldo.leer(), TOPE_LECTURA_MS);
    } catch {
      s = null;
    }
    if (cerrado || n !== pedidosDeOrden) return;
    const m = mediosConSaldo(s, alta.usdc);
    compra.medios = m.medios;
    compra.saldo = m.saldo;
    compra.corto = m.corto;
    compra.fase = "ofrecer";
    if (m.medios.length > 1) {
      compra.fase = "elegir";
      return pintar();
    }
    compra.medio = "app";
    return pedirLaOrden();
  }

  /** Cómo está el pago de una orden, una sola pregunta con el tope de siempre. `null` sin respuesta o sin cómo preguntar. */
  async function leerElPagoDe(id: string): Promise<ResultadoDeAlta<PagoDeOrden> | null> {
    try {
      return acceso?.pago ? await conTopeSimple(acceso.pago(id), TOPE_LECTURA_SERVIDOR_MS) : null;
    } catch {
      return null;
    }
  }

  /** Pagar con el saldo, desde la confirmación propia. Después, el acceso lo dice el servidor (`mirarElPago`). */
  async function pagarConSaldo(): Promise<void> {
    const o = compra.orden;
    const saldo = acceso?.saldo;
    if (!acceso || !saldo || !o || compra.medio !== "saldo" || compra.saldoFase !== "confirmar" || compra.incierto) return;
    compra.saldoFase = "pagando";
    compra.motivo = null;
    compra.error = null;
    pintar();
    // Siempre, antes de pagar, cómo está la orden en el servidor: se paga solo sin pagar y sin nada recibido. Pagada, se
    // mira. Con algo recibido (pagaron una parte desde otra app), lo que falta va por la otra app: el saldo pagaría el
    // total y lo ya llegado se pagaría dos veces. Sin respuesta, o sin cómo preguntar, no se manda nada.
    const antes = await leerElPagoDe(o.id);
    if (cerrado || compra.orden !== o) return;
    if (!antes || !antes.ok) {
      compra.saldoFase = "confirmar";
      compra.motivo = "red";
      return pintar();
    }
    if (antes.datos.pagada) {
      compra.saldoFase = "mirando";
      return mirarElPago();
    }
    if (/[1-9]/.test(antes.datos.recibido)) {
      compra.saldoFase = "confirmar";
      compra.medio = "app";
      // Lo recién leído ya dice lo que falta: el primer pintado no sale con el total y la consulta que sigue puede fallar.
      compra.falta = faltaDe(antes.datos.recibido, antes.datos.total);
      compra.noVisto = compra.falta === null;
      return mirarElPago();
    }
    let r: Awaited<ReturnType<PagoConSaldo["pagar"]>>;
    try {
      r = await saldo.pagar(o);
    } catch {
      // No debería lanzar. Si lanza, no se sabe si salió: no se ofrece de nuevo y se mira.
      r = { estado: "incierto", vence: Math.floor(Date.now() / 1000) };
    }
    if (cerrado || compra.orden !== o) return;
    const t2 = trasPagar(r);
    compra.saldoFase = t2.fase;
    compra.incierto = t2.incierto;
    compra.motivo = t2.motivo;
    if (t2.mirar) return mirarElPago();
    // La red dijo que no alcanza: el saldo cambió desde que se leyó. Se lee de nuevo para decir cuánto hay.
    if (t2.motivo === "sin-saldo") {
      try {
        const s = await conTopeSimple(saldo.leer(), TOPE_LECTURA_MS);
        if (s.tipo === "saldo") compra.saldo = s.saldo;
      } catch {
        /* queda lo leído antes */
      }
      if (cerrado || compra.orden !== o) return;
    }
    pintar();
  }

  /**
   * Pide la orden del primer paquete y, antes de mostrarla, cómo está su pago. Sin pagar: los datos para pagar, con lo
   * que falta si ya llegó una parte. Pagada: la orden no queda a la vista y el acceso lo dice el servidor. Sin saber cómo
   * está, como sin red. Si el paquete dejó de venderse, se dice por qué y no se ofrece más. Con el acceso ya dado, se
   * vuelve a preguntar el acceso. Lo demás, con su texto y Probar de nuevo.
   */
  async function pedirLaOrden(producto = compra.alta?.id): Promise<void> {
    if (!acceso?.orden || !producto || compra.fase === "pidiendo") return;
    const n = ++pedidosDeOrden;
    pararLaMirada();
    compra.fase = "pidiendo";
    compra.error = null;
    pintar();
    let r: ResultadoDeAlta<OrdenDePago>;
    try {
      r = await conTopeSimple(acceso.orden(producto), TOPE_LECTURA_SERVIDOR_MS);
    } catch {
      r = SIN_RED_DE_LA_ORDEN;
    }
    if (cerrado || n !== pedidosDeOrden) return;
    if (r.ok) {
      const o = r.datos;
      // Mientras siga abierta, el servidor devuelve la misma orden, y la orden no dice cuánto le llegó: antes de guardarla
      // y de mostrar sus datos, cómo está su pago. Sin saberlo no se muestra nada para pagar (con una parte ya llegada, el
      // total pagaría de más): como si la orden no se hubiera podido pedir por la red. La sesión vencida, como siempre.
      const p = await leerElPagoDe(o.id);
      if (cerrado || n !== pedidosDeOrden) return;
      if (p?.ok) {
        // Pagada: la orden no se guarda para pagar y el acceso lo dice el servidor (`alLlegarElPago`, que suelta la orden
        // antes de esperar el estado). Si todavía no lo da, queda su motivo y Probar de nuevo vuelve a leer el acceso.
        if (p.datos.pagada) return alLlegarElPago();
        ponerLaOrden(o, faltaDe(p.datos.recibido, p.datos.total));
        // Con una parte ya llegada, el saldo pagaría el total: lo que falta va por los datos para pagar.
        if (compra.falta !== null && compra.medio === "saldo") compra.medio = "app";
        pintar();
        return;
      }
      r = p && !p.ok && p.clave === "clErrSesion" ? p : SIN_RED_DE_LA_ORDEN;
    }
    volverDeLaCompra();
    if (r.motivo === "ya-tiene-acceso") return leerAcceso();
    // Si el paquete dejó de venderse (`NO_SE_VENDE`), se dice con una frase corta y no se ofrece más.
    compra.error = textoDelErrorDeLaOrden(r);
    compra.arreglo = arregloDe(r);
    if (NO_SE_VENDE.has(r.motivo)) compra.alta = null;
    pintar();
  }

  /**
   * «Ya pagué»: se pregunta enseguida y después solo, cada 10 segundos durante 5 minutos (`pago-sondeo.ts`). Apenas
   * llega, el acceso lo vuelve a decir el servidor. Llegó de menos: cuánto, y se sigue mirando. La nota venció sin nada
   * pagado: se deja de mirar y se ofrece pedir otra. Sin poder mirar: el motivo y «Probar de nuevo».
   */
  function mirarElPago(): void {
    const o = compra.orden;
    if (!acceso?.pago || !o || compra.buscando) return;
    pararLaMirada();
    compra.buscando = true;
    compra.tarda = false;
    compra.noLlego = false;
    compra.error = null;
    compra.arreglo = "probar";
    pintar();
    const preguntar = acceso.pago.bind(acceso);
    const yo: Sondeo = vigilarPago({
      preguntar: () => conTopeSimple(preguntar(o.id), TOPE_LECTURA_SERVIDOR_MS),
      alResultado: (r) => {
        if (cerrado || sondeoDelPago !== yo || compra.orden !== o) return "parar";
        if (!r.ok) {
          compra.buscando = false;
          compra.error = textoDelErrorDelPago(r);
          compra.arreglo = arregloDe(r);
          pintar();
          return "parar";
        }
        if (r.datos.pagada) {
          compra.buscando = false;
          void alLlegarElPago();
          return "parar";
        }
        compra.falta = faltaDe(r.datos.recibido, r.datos.total);
        compra.noVisto = compra.falta === null;
        if (compra.falta === null && Date.now() >= o.vence) {
          compra.buscando = false;
          pintar();
          return "parar";
        }
        pintar();
        return "seguir";
      },
      alTardar: () => {
        if (cerrado || sondeoDelPago !== yo) return;
        compra.buscando = false;
        compra.tarda = true;
        pintar();
      },
    });
    sondeoDelPago = yo;
  }

  /**
   * Llegó el pago: el acceso lo dice el servidor (`/v1/alta/estado`), nunca el sitio. Con el acceso, «Recibimos tu pago.»
   * y «Activar mi cuenta», que espera el toque de la persona. La orden pagada se suelta antes de esperar el estado, como
   * en Sumar sorteos: si el estado todavía no lo ve, queda su motivo sin ningún dato para pagar, y Probar de nuevo vuelve
   * a leer el acceso por acá. No depende de que el paquete se siga vendiendo: con la orden pagada no se pide otra.
   */
  async function alLlegarElPago(): Promise<void> {
    if (!acceso) return;
    // Pagada, por el sondeo o por la pregunta de antes de mostrarla: la orden ya no se paga y se suelta.
    volverDeLaCompra();
    // Con el acceso ya dado por otro camino (un cupón canjeado mientras se miraba el pago), no hay nada que confirmar.
    if (accesoYaDado()) return conElAccesoYaDado();
    // La persona ya pagó: si estaba escribiendo un cupón o se lo pidieron, sale de ahí (lo escrito queda en el campo, sin
    // canjear). Mientras se lee el estado, la caja queda ocupada con Buscando tu pago, como mientras se mira el pago, y sin
    // datos para pagar.
    pagoPorConfirmar = true;
    pagosLlegados += 1;
    acc.escribiendo = false;
    acc.pideCupon = false;
    acc.estado = "ninguno";
    acc.error = null;
    acc.arreglo = "probar";
    compra.fase = "pidiendo";
    compra.buscando = true;
    pintar();
    let e: ResultadoDeAlta<EstadoDeAlta>;
    try {
      e = await conTopeSimple(acceso.estado(), TOPE_LECTURA_SERVIDOR_MS);
    } catch {
      e = { ok: false, clave: "altaErrServicio", vars: {}, motivo: "sin-red", estado: 0 };
    }
    if (cerrado) return;
    volverDeLaCompra();
    // Un acceso dado mientras se leía (el canje de un cupón) no se pisa.
    if (accesoYaDado()) return conElAccesoYaDado();
    if (e.ok && e.datos.acceso !== "ninguno") {
      acc.orden = null;
      acc.cobro = null;
      aplicarAcceso(e);
      st.aviso = "pagoListo";
      acceso.refrescarCupo();
      pintar();
      return;
    }
    if (!e.ok && e.clave === "altaErrCuentaDeOtro") {
      pagoPorConfirmar = false;
      aplicarAcceso(e);
      pintar();
      return;
    }
    // Sin el acceso: su motivo, con Probar de nuevo, el mismo camino que el error del acceso (`pagoPorConfirmar`).
    acc.estado = "error";
    acc.error = e.ok ? { clave: "pagoErrRed" } : textoDelErrorDelPago(e);
    acc.arreglo = e.ok ? "probar" : arregloDe(e);
    pintar();
  }

  /** El acceso ya está dado. Se pregunta con una función: lo que pasa mientras se espera (un canje) lo cambia. */
  function accesoYaDado(): boolean {
    return acc.estado === "con";
  }

  /**
   * Una orden pagada cuando el acceso ya está dado: la caja sigue como estaba, sin la orden y sin pago por confirmar. El
   * servidor ya sumó lo pagado: el acceso y el cupo se leen otra vez de fondo.
   */
  function conElAccesoYaDado(): void {
    pagoPorConfirmar = false;
    pintar();
    void releerElAccesoDeFondo();
  }

  /**
   * El acceso y el cupo, leídos otra vez de fondo, como después de activar. Si la lectura falla o todavía no ve el acceso,
   * no cambia nada de lo que se ve: el acceso ya dado no se pisa. Tampoco si mientras tanto se aplicó otro acceso, más
   * nuevo, o corre la cadena o quedó su falla: lo de ellas manda.
   */
  async function releerElAccesoDeFondo(): Promise<void> {
    if (!acceso) return;
    const version = versionDelAcceso;
    try {
      const r = await conTopeSimple(acceso.estado(), TOPE_LECTURA_SERVIDOR_MS);
      if (r.ok && r.datos.acceso !== "ninguno" && !cerrado && !acc.cadena && !acc.fallo && version === versionDelAcceso) {
        aplicarAcceso(r);
        pintar();
      }
    } catch {
      /* de fondo: lo que no contestó no cambia lo que se ve */
    }
    acceso.refrescarCupo();
  }

  /**
   * Después de activar, se le vuelve a preguntar al servidor: así cuenta esa activación una sola vez en sus créditos.
   * Y el cupo de la línea de abajo se pregunta de nuevo. De fondo: si no contesta, no cambia nada de lo que se ve.
   */
  async function releerElAccesoTrasActivar(): Promise<void> {
    if (!acceso) return;
    try {
      const r = await conTopeSimple(acceso.estado(), TOPE_LECTURA_SERVIDOR_MS);
      if (r.ok && !cerrado && !acc.cadena) {
        aplicarAcceso(r);
        pintar();
      }
    } catch {
      /* de fondo: lo que no contestó no cambia lo que se ve */
    }
    acceso.refrescarCupo();
  }

  /**
   * Después del canje, con la cuenta que se abre en el momento: el pedido de crearla, cada 2 segundos hasta la última hora
   * en que el voto todavía puede salir (`votarAntesDe`, con la hora de pared, no por vueltas). Sin el pedido a esa hora:
   * `sin-pedido` si alguna lectura contestó, y si ninguna contestó, `tarda` (o `red`, sin conexión). Si la hora pasó con la
   * pestaña escondida, o si la cadena llegó acá ya sin tiempo (el canje o el regalo se la comieron), antes una lectura
   * más, con su tope, para quedar con lo que hay. Nunca vota.
   */
  async function esperarPedido(t: Toque): Promise<"hay" | "lista" | "sin-pedido" | "tarda" | "red"> {
    const espera = { dejada: false };
    esperaDelPedido = espera;
    // Si la espera ya venía pasada de tiempo (el regalo que ya estaba y una lectura lenta antes), la salida dice la de acá.
    if (demoraDeAhora() !== null) pintar();
    let contesto = false;
    /** Una lectura con su tope: `hay` o `lista`, o `null` si todavía no hay pedido (o no contestó). */
    const mirar = async (tope: number): Promise<"hay" | "lista" | null> => {
      let e: EstadoOficial;
      try {
        // Sin pedirle a Pollar que relea la billetera: el kit ya la mira solo, y acá alcanza con los pedidos pendientes.
        e = await conTopeDelPaso(cuenta.estadoOficial(false), tope);
      } catch {
        return null;
      }
      if (cerrado) return null;
      st.est = e;
      if (e.activacion === "lista") return "lista";
      if (e.activacion === "falta") return "hay";
      if (e.activacion !== "no-se-sabe") contesto = true;
      return null;
    };
    const limite = votarAntesDe(t);
    const sinTiempo = Date.now() >= limite;
    try {
      for (let primera = true; Date.now() < limite; primera = false) {
        if (!primera) {
          await pausaDelPaso(PEDIDO_CADA_MS, limite);
          if (cerrado || Date.now() >= limite) break;
        }
        const r = await mirar(Math.min(Date.now() + TOPE_LECTURA_MS, limite));
        if (r) return r;
        // Probar de nuevo con la espera pasada de tiempo: tras la lectura en curso, que no se corta, sigue la falla.
        if (cerrado || espera.dejada) break;
      }
      if (!cerrado && !espera.dejada && (sinTiempo || vencioEscondida(limite))) {
        const r = await mirar(Date.now() + TOPE_LECTURA_MS);
        if (r) return r;
      }
      return contesto ? "sin-pedido" : sinConexion() ? "red" : "tarda";
    } finally {
      if (esperaDelPedido === espera) esperaDelPedido = null;
    }
  }

  /**
   * El voto salió y la cuenta todavía no aparece: se mira cada 4 segundos hasta la hora del toque, sin votar otra vez. Si
   * la hora pasó con la pestaña escondida, o si el voto contestó ya sin tiempo, antes una lectura más, con su tope, decide.
   */
  async function esperarQueSeActive(t: Toque): Promise<boolean> {
    const sinTiempo = Date.now() >= t.hasta;
    const mirar = async (tope: number): Promise<boolean> => {
      try {
        const e = await conTopeDelPaso(cuenta.estadoOficial(true), tope);
        if (cerrado) return false;
        st.est = e;
        return e.activacion === "lista";
      } catch {
        return false;
      }
    };
    while (Date.now() < t.hasta) {
      await pausaDelPaso(CADA_LECTURA_MS, t.hasta);
      if (cerrado) return false;
      if (Date.now() >= t.hasta) break;
      if (await mirar(topeDe(t, TOPE_LECTURA_MS))) return true;
      if (cerrado) return false;
    }
    return !cerrado && (sinTiempo || vencioEscondida(t.hasta)) && (await mirar(Date.now() + TOPE_LECTURA_MS));
  }

  /**
   * «Activar con mi cupón»: canjea en el servidor y sigue con lo que diga el canje. Un doble toque, o cerrar y volver a
   * abrir mientras el servidor contesta, no canjean dos veces (`canjearUnaVez`). Un cupón escrito se guarda en la pestaña
   * antes de mandarlo, así no se pierde si se cierra el paso; se olvida cuando se canjea, o si no sirve.
   */
  async function usarCupon(t: Toque): Promise<void> {
    if (!acceso || st.corre === "canjeando" || acc.cadena || acc.fallo) return;
    const codigo = acc.escribiendo ? normalizar(campoCupon.value) : acceso.cuponGuardado();
    if (!codigo) {
      acc.escribiendo = true;
      acc.error = { clave: "altaErrForma" };
      acc.arreglo = "probar";
      pintar();
      enfocarCampo(campoCupon);
      return;
    }
    if (acc.escribiendo) acceso.guardarCupon(codigo);
    // Con un cupón, lo que siga lo dice su canje: un pago de antes sin confirmar ya no manda en Probar de nuevo.
    pagoPorConfirmar = false;
    acc.error = null;
    st.falla = null;
    st.aviso = null;
    correr("canjeando");
    pintar();
    const pagosAntes = pagosLlegados;
    const r = await canjearUnaVez(acceso, codigo);
    if (cerrado) return;
    correr(null);
    // Si mientras este canje estaba en camino llegó el pago, la persona ya pagó: lo que no salió del cupón se calla, no
    // vuelve a abrir el campo ni tapa la caja del pago, que sigue su camino. Sin eso (también mientras se mira un pago que
    // no llegó), como siempre.
    const llegoElPago = pagosLlegados !== pagosAntes;
    if (!r.ok && llegoElPago) {
      if (CUPON_QUE_NO_SIRVE.has(r.motivo)) olvidarElCupon(acceso, codigo);
      pintar();
      return;
    }
    if (!r.ok) {
      acc.error = { clave: r.clave, vars: r.vars };
      acc.arreglo = arregloDe(r);
      if (CUPON_QUE_NO_SIRVE.has(r.motivo)) {
        // Ese cupón no sirve: se olvida, y queda escrito en el campo para corregirlo (la principal, apagada hasta que cambie).
        olvidarElCupon(acceso, codigo);
        acc.escribiendo = true;
        acc.codigoMalo = codigo;
        campoCupon.value = mostrar(codigo);
      }
      pintar();
      if (acc.escribiendo) {
        enfocarCampo(campoCupon);
        campoCupon.select();
      }
      return;
    }
    // El mismo cupón otra vez, y ya gastado: el servidor no suma nada y no quedan sorteos. Seguir llevaba a «Listo» y la
    // compuerta volvía a «Se te acabaron» sin decir por qué: se dice que ese cupón ya se usó, como un cupón que no sirve.
    if (r.datos.repetido && r.datos.sorteosSumados === 0 && r.datos.sorteos.quedan === 0) {
      // Con el pago llegado mientras se canjeaba, como un cupón que no sirve: no vuelve a abrir el campo.
      if (llegoElPago) {
        olvidarElCupon(acceso, codigo);
        pintar();
        return;
      }
      acc.error = { clave: "altaErrUsado" };
      acc.arreglo = "probar";
      olvidarElCupon(acceso, codigo);
      acc.escribiendo = true;
      acc.codigoMalo = codigo;
      campoCupon.value = mostrar(codigo);
      pintar();
      enfocarCampo(campoCupon);
      campoCupon.select();
      return;
    }
    // El servidor ya lo tiene: desde acá, nada vuelve a canjear.
    acc.codigoMalo = null;
    versionDelAcceso += 1;
    acc.estado = "con";
    acc.por = "cupon";
    acc.delRegalo = false;
    acc.pideCupon = false;
    acc.canjeado = r.datos.sorteosSumados > 0 ? r.datos.sorteosSumados : r.datos.sorteos.quedan;
    acc.escribiendo = false;
    campoCupon.value = "";
    await seguirTrasElAcceso(r.datos.sigue, t);
  }

  /**
   * Lo que sigue cuando el servidor ya dio el acceso (el canje de un cupón o el regalo), según su `sigue`. Crear la
   * billetera y abrir la cuenta desde el servidor todavía no están: el acceso quedó, y se sigue al volver.
   */
  async function seguirTrasElAcceso(sigue: Sigue, t: Toque): Promise<void> {
    const desde: PasoDelCanje | null = sigue === "lista" ? "estado" : sigue === "activar" && acc.fondeo === "inmediato" ? "pedido" : null;
    if (!desde) {
      acc.fallo = "estado";
      acc.motivo = null;
      pintar();
      return;
    }
    await seguirCadena(desde, t);
  }

  /**
   * «Activar mi cuenta» con el regalo a la vista: lo pide al servidor y, con el acceso dado, sigue la misma cadena que el
   * canje de un cupón (`seguirTrasElAcceso`). Pedirlo otra vez no suma nada (el servidor lo da una vez por persona), así
   * que un doble toque o volver a abrir el paso no hacen daño; mientras corre, la principal está ocupada.
   * - `409 ya-tiene-acceso`: se vuelve a leer el estado y, con el acceso, se sigue solo.
   * - Lo demás: su texto en lugar de la línea y lo que lo arregla. El servicio sin margen o en pausa dice que la cuenta no
   *   se activó (`altaSinActivarAhora`), un tope de intentos dice cuántos minutos esperar, y sin red, que no se pudo.
   *   Con todos esos, «Activar mi cuenta» vuelve a probar.
   */
  async function usarBienvenida(t: Toque): Promise<void> {
    if (!acceso?.reclamar || st.corre !== null || acc.cadena || acc.fallo) return;
    const pedir = acceso.reclamar;
    acc.error = null;
    st.falla = null;
    st.aviso = null;
    correr("reclamando");
    pintar();
    let r: ResultadoDeAlta<ReclamoDelRegalo>;
    try {
      r = await conTopeDelPaso(pedir.call(acceso), topeDe(t, TOPE_LECTURA_SERVIDOR_MS));
    } catch (x) {
      // El servidor no contestó a tiempo: que tarda. Un pedido que lanzó es como sin red. Con los dos, Activar mi cuenta
      // vuelve a probar.
      r = { ok: false, clave: mensaje(x) === "tarda" ? "clErrTarda" : "altaErrServicio", vars: {}, motivo: "sin-red", estado: 0 };
    }
    if (cerrado) return;
    correr(null);
    if (!r.ok) {
      if (r.motivo === "ya-tiene-acceso") {
        // El acceso ya estaba (otra pestaña, un toque de antes): lo que sigue es del regalo, sea cual sea su nombre.
        acc.delRegalo = true;
        return seguirConElAccesoDeAhora(t);
      }
      // Un servicio que no conoce el regalo (volvió a una versión de antes): la caja del cupón, como antes del regalo.
      if (r.estado === 404) {
        acc.bienvenida = null;
        pintar();
        return;
      }
      // Los textos de sin servicio y del tope de intentos hablan de cupones y pagos: acá lo que no salió es activar la cuenta.
      acc.error = { clave: claveDelPedidoDelRegalo(r.clave), vars: r.vars };
      acc.arreglo = arregloDe(r);
      pintar();
      return;
    }
    // El servidor ya dio el acceso: desde acá, como después de un canje. Por qué lo tiene lo dirá el próximo estado (para
    // un alta del regalo, `admin`): lo que ve la persona sale de la marca del regalo y de los sorteos que contestó.
    acceso.refrescarCupo();
    acc.estado = "con";
    acc.delRegalo = true;
    acc.pideCupon = false;
    acc.bienvenida = null;
    acc.canjeado = r.datos.sorteosSumados > 0 ? r.datos.sorteosSumados : r.datos.sorteos.quedan;
    acc.sorteosDelRegalo = r.datos.sorteos;
    acc.regaloLleno = r.datos.regalo === "lleno";
    await seguirTrasElAcceso(r.datos.sigue, t);
  }

  /**
   * El servidor dijo que la persona ya tiene acceso: se le pregunta el estado de ahora y, si lo confirma, se sigue la
   * cadena desde donde está la cuenta (sin pedido de crearla todavía, a esperarlo). Si no lo confirma, la caja que toque.
   */
  async function seguirConElAccesoDeAhora(t: Toque): Promise<void> {
    if (!acceso) return;
    correr("revisando");
    pintar();
    let e: ResultadoDeAlta<EstadoDeAlta>;
    try {
      e = await conTopeDelPaso(acceso.estado(), topeDe(t, TOPE_LECTURA_SERVIDOR_MS));
    } catch (x) {
      // No contestó a tiempo: que tarda. Una pregunta que lanzó es como sin red. Con las dos, Probar de nuevo vuelve a
      // preguntar.
      e = { ok: false, clave: mensaje(x) === "tarda" ? "clErrTarda" : "altaErrServicio", vars: {}, motivo: "sin-red", estado: 0 };
    }
    if (cerrado) return;
    correr(null);
    aplicarAcceso(e);
    if (!e.ok || e.datos.acceso === "ninguno") {
      pintar();
      return;
    }
    await seguirTrasElAcceso(st.est.activacion === "lista" ? "lista" : "activar", t);
  }

  /**
   * Justo antes del voto que activa: el acceso de esta sesión, preguntado otra vez. «si» con el acceso confirmado para la
   * cuenta de la sesión. «no» cuando el servidor dice que no hay acceso o que es de otra cuenta: queda dicho en la caja y
   * la cadena termina. Sin respuesta, o sin la cuenta, lanza `sin-acceso`, y «Probar de nuevo» pregunta otra vez antes
   * de votar.
   */
  async function accesoParaVotar(t: Toque): Promise<"si" | "no"> {
    if (!acceso) throw new Error("sin-acceso");
    let e: ResultadoDeAlta<EstadoDeAlta>;
    try {
      e = await conTopeDelPaso(acceso.estado(), Math.min(Date.now() + TOPE_LECTURA_SERVIDOR_MS, votarAntesDe(t)));
    } catch (x) {
      // No contestó mientras el voto todavía podía salir: tarda, sin votar.
      throw new Error(mensaje(x) === "tarda" ? "tarda" : "sin-acceso");
    }
    if (cerrado) return "no";
    const mia = cuentaDelAcceso(acceso);
    if (e.ok && e.datos.acceso !== "ninguno" && e.datos.cuenta !== null && (mia === null || e.datos.cuenta === mia)) return "si";
    if (!e.ok && e.clave === "clErrSesion") {
      st.falla = "sesion";
      throw new Error("sin-acceso");
    }
    if ((e.ok && e.datos.acceso === "ninguno") || (!e.ok && e.clave === "altaErrCuentaDeOtro")) {
      aplicarAcceso(e);
      acc.canjeado = null;
      acc.cadena = false;
      correr(null);
      pintar();
      return "no";
    }
    if (e.ok && e.datos.cuenta !== null && mia !== null && e.datos.cuenta !== mia) {
      aplicarAcceso({ ok: false, clave: "altaErrCuentaDeOtro", vars: {}, motivo: "cuenta-de-otro", estado: 0 });
      acc.cadena = false;
      correr(null);
      pintar();
      return "no";
    }
    throw new Error("sin-acceso");
  }

  /**
   * Lo que sigue al canje, desde `desde`, dentro de la hora del toque `t`. Si algo no sale, la falla con su motivo, y
   * Probar de nuevo sigue desde ahí, con un toque nuevo. Con la cuenta ya activada, nunca una falla: se ve lista.
   */
  async function seguirCadena(desde: PasoDelCanje, t: Toque): Promise<void> {
    if (!acceso || acc.cadena) return;
    acc.cadena = true;
    acc.fallo = null;
    acc.motivo = null;
    st.falla = null;
    st.aviso = null;
    let paso: PasoDelCanje = desde;
    let activo = false;
    try {
      if (paso === "pedido") {
        correr("activando");
        pintar();
        const p = await esperarPedido(t);
        if (cerrado) return;
        if (p !== "hay" && p !== "lista") throw new Error(p);
        paso = p === "lista" ? "estado" : "activar";
      }
      if (paso === "activar") {
        correr("activando");
        pintar();
        // Falla cerrado: el voto le cuesta créditos a Tinkazo. Antes de pedirlo, el servidor confirma con la sesión de
        // ahora que esta misma cuenta tiene acceso. Si el acceso quedó en otra cuenta, o el servidor no lo ve, no se vota.
        if ((await accesoParaVotar(t)) === "no") return;
        if (cerrado) return;
        // La página se está yendo: sin votar, queda la falla de hoy y su Probar de nuevo, que sale de un toque.
        if (recargando) throw new Error("tarda");
        let r: ResultadoDeActivar | "esperada" = await votarLaActivacion(t);
        if (cerrado) return;
        if (r === "pendiente") r = (await esperarQueSeActive(t)) ? "esperada" : "pendiente";
        if (cerrado) return;
        if (r !== "activada" && r !== "esperada") throw new Error(r === "no-hay" ? "sin-pedido" : "tarda");
        st.est = { ...st.est, activacion: "lista" };
        activo = true;
        paso = "estado";
      }
      correr("revisando");
      pintar();
      let e: ResultadoDeAlta<EstadoDeAlta> | null;
      try {
        e = await conTopeDelPaso(acceso.estado(), topeDe(t, TOPE_LECTURA_SERVIDOR_MS));
      } catch {
        e = null;
      }
      if (cerrado) return;
      if (e && !e.ok && e.clave === "clErrSesion") {
        st.falla = "sesion";
        throw new Error("estado");
      }
      // El acceso quedó en otra cuenta: probar de nuevo no lo arregla, se dice con su texto (escribirnos o Prueba).
      if (e && !e.ok && e.clave === "altaErrCuentaDeOtro") {
        aplicarAcceso(e);
        acc.cadena = false;
        correr(null);
        pintar();
        return;
      }
      if (!e || !e.ok) {
        // Con la cuenta ya activada no se muestra una falla: se ve lista, y el acceso y la cuenta se vuelven a leer de fondo.
        // Si el servidor después dice que no hay acceso, vuelve la caja del cupón.
        if (st.est.activacion === "lista") {
          acc.cadena = false;
          correr(null);
          st.aviso = activo && st.est.proteccion !== "lista" ? "clActivada" : null;
          pintar();
          void releerElAccesoTrasActivar();
          void leer(false);
          return;
        }
        throw new Error(e ? "estado" : "tarda");
      }
      aplicarAcceso(e);
      acceso.refrescarCupo();
      acc.cadena = false;
      correr(null);
      st.aviso = activo && st.est.proteccion !== "lista" ? "clActivada" : null;
      pintar();
      void leer(false);
    } catch (x) {
      if (cerrado) return;
      acc.cadena = false;
      correr(null);
      const m = mensaje(x);
      if (paso === "activar" && !["sin-pedido", "tarda", "red", "sin-acceso"].includes(m)) {
        // La activación falló con lo suyo: sin sesión, o sin arreglo desde acá, se dice como siempre.
        const f = fallaDeActivar(x, cuentaSesionViva());
        if (f === "sesion" || f === "tope") {
          st.falla = f;
          pintar();
          return;
        }
      }
      if (st.falla === "sesion" || !cuentaSesionViva()) {
        st.falla = "sesion";
        pintar();
        return;
      }
      acc.fallo = paso;
      acc.motivo = motivoTrasCanje(x, paso);
      pintar();
    }
  }

  /** Lo que devolvió una protección o una confirmación de este navegador. */
  function protegida(lista: boolean): void {
    if (cerrado) return;
    correr(null);
    if (!lista) {
      st.falla = "prot-no-quedo";
      pintar();
      return;
    }
    const antes = st.est;
    aplicar({ ...st.est, proteccion: "lista" });
    if (antes.proteccion === "aparato-nuevo" && antes.activacion !== "lista") void leer(true);
    else void leer(false);
  }

  const aparato = (): boolean => st.est.proteccion === "aparato-nuevo";

  async function desbloquear(): Promise<void> {
    st.falla = null;
    st.aviso = null;
    correr("desbloqueo");
    pintar();
    const llamada = aparato() ? cuenta.confirmarAparatoConDesbloqueo() : cuenta.protegerConPasskey();
    try {
      protegida(await conTope(llamada, (tarde) => tarde && protegida(true)));
    } catch (e) {
      if (cerrado) return;
      correr(null);
      if (e === SIN_RESPUESTA) st.falla = "prot-tarda";
      else if (noPermitido(e)) {
        // El navegador no lo dejó abrir (o se cerró el cuadro: para el navegador es lo mismo): una nota, y el correo primero.
        st.falla = "desbloqueo-bloqueado";
        st.desbloqueoFallo = true;
      } else if (cancelo(e)) st.falla = null;
      else if (esDeRed(e)) st.falla = "prot-red";
      else {
        st.falla = "desbloqueo";
        st.desbloqueoFallo = true;
      }
      pintar();
    }
  }

  async function mandar(destino: string | null, mostrar: string, otraVez = false): Promise<void> {
    st.falla = null;
    st.aviso = null;
    correr("mandando");
    pintar();
    try {
      if (aparato()) await cuenta.mandarCodigoParaEsteAparato();
      else await cuenta.mandarCodigoDeProteccion(destino ?? "");
      if (cerrado) return;
      correr(null);
      st.codigo = { a: mostrar, destino, desde: Date.now() };
      st.codigoRecargado = false;
      if (otraVez) st.aviso = "protReenviado";
      marcarCodigo(true);
      campoCodigo.value = "";
      pintar();
      enfocarCampo(campoCodigo);
    } catch (e) {
      if (cerrado) return;
      correr(null);
      st.falla = esDeRed(e) ? "prot-red" : "correo-fallo";
      pintar();
    }
  }

  async function confirmarCodigo(): Promise<void> {
    const c = limpio();
    if (c.length < 4) return;
    st.falla = null;
    st.aviso = null;
    correr("confirmando");
    pintar();
    const llamada = aparato() ? cuenta.confirmarCodigoParaEsteAparato(c) : cuenta.confirmarCodigoDeProteccion(c);
    try {
      protegida(await conTope(llamada, (tarde) => tarde && protegida(true)));
    } catch (e) {
      if (cerrado) return;
      correr(null);
      st.falla = fallaDelCodigo(e);
      pintar();
      if (st.falla === "codigo-malo") campoCodigo.select();
    }
  }

  async function salir(y: "nada" | "entrar"): Promise<void> {
    // Contesta en el toque: la pregunta puede tardar en bajar, y otro toque no abre dos.
    if (st.corre === "cerrando") return;
    correr("cerrando");
    pintar();
    // Con el mismo tope que el cierre. Si la red quedó colgada el botón vuelve: salir sin preguntar borraría la lista.
    let sinRed = false;
    const preguntar = y === "nada" && salidas.preguntaAlSalir ? await conTopeSimple(salidas.preguntaAlSalir(), TOPE_CERRAR_MS).catch((e: unknown) => ((sinRed = mensaje(e) === "tope"), null)) : null;
    if (cerrado) return;
    if (sinRed) {
      correr(null);
      st.falla = "red";
      return pintar();
    }
    if (preguntar) {
      cerrar(false, true);
      return preguntar();
    }
    let vencio = false;
    try {
      // Con tope: una red colgada (un portal del wifi) no deja a nadie encerrado en el paso. Si vence, el paso se cierra
      // igual y el cierre de sesión sigue de fondo.
      // Entrar con otra cuenta no es Salir: lo demás que el proveedor guardó en el navegador queda.
      await conTopeSimple(Promise.resolve().then(() => salidas.cerrarSesion(y === "entrar" ? { paraCambiar: true } : undefined)), TOPE_CERRAR_MS);
    } catch (e) {
      vencio = mensaje(e) === "tope";
    }
    cerrar(false, true);
    // Con el cierre todavía en curso no se vuelve a entrar: al terminar borraría la sesión nueva.
    if (y === "entrar" && !vencio) await Promise.resolve(salidas.entrarDeNuevo()).catch(() => undefined);
  }

  /** El enlace entero de Recibir mi premio, para abrirlo en el otro navegador. */
  const enlaceDelPremio = (): string => enlaceParaMandar(network.name, op.enlace?.origen ?? (typeof location === "undefined" ? "" : location.origin));

  /** El navegador tiene el menú de compartir. Donde no, queda Copiar el enlace. */
  function puedeCompartirElEnlace(): boolean {
    if (op.enlace && "compartir" in op.enlace) return op.enlace.compartir != null;
    return typeof navigator !== "undefined" && typeof navigator.share === "function";
  }

  /** Abre el menú de compartir con el enlace. Si la persona lo cierra, no pasa nada. Si el navegador no deja, queda copiar. */
  async function mandarElEnlace(): Promise<void> {
    const compartir = op.enlace && "compartir" in op.enlace ? op.enlace.compartir : (url: string) => navigator.share({ url });
    if (!compartir) return copiarElEnlace();
    try {
      await compartir(enlaceDelPremio());
    } catch (e) {
      if ((e as { name?: unknown } | null)?.name === "AbortError") return;
      st.noComparte = true;
      return copiarElEnlace();
    }
  }

  /** Copia el enlace. Sin portapapeles o sin permiso, lo deja a la vista en un campo ya elegido, para copiarlo con la mano. */
  async function copiarElEnlace(): Promise<void> {
    const copiar = op.enlace && "copiar" in op.enlace ? op.enlace.copiar : typeof navigator !== "undefined" && navigator.clipboard ? (url: string) => navigator.clipboard.writeText(url) : null;
    st.aviso = null;
    st.enlaceAMano = false;
    try {
      if (!copiar) throw new Error("sin-portapapeles");
      await copiar(enlaceDelPremio());
      st.aviso = "clEnlaceCopiado";
    } catch {
      st.enlaceAMano = true;
    }
    pintar();
    if (st.enlaceAMano) {
      campoEnlace.focus({ preventScroll: true });
      campoEnlace.select();
    }
  }

  async function hacer(a: Accion): Promise<void> {
    if (cerrado) return;
    if (a !== "recargar") recargando = false;
    switch (a) {
      case "activar":
        return activar(nuevoToque());
      case "leer":
        st.falla = st.falla === "sin-pedido" ? null : st.falla;
        correr("revisando");
        sondeoHasta = 0;
        sondeoTope = Infinity;
        sondeoCompleto = true;
        sondeoAgotado = false;
        pintar();
        return leer(true);
      case "desbloqueo":
        return desbloquear();
      case "mandar-codigo":
        {
          const correoSesion = correoDeLaSesion();
          // Sin el correo que verificó el proveedor no se manda nada a ninguna dirección: queda el campo para escribir el tuyo.
          if (!aparato() && correoSesion === "") return pintar();
          return mandar(aparato() ? null : correoSesion, aparato() ? ocultarCorreo(st.est.correoDeLaCuenta ?? "") || ocultarCorreo(correoSesion) : ocultarCorreo(correoSesion));
        }
      case "mandar-enlace":
        return mandarElEnlace();
      case "copiar-enlace":
        return copiarElEnlace();
      case "mandar-a-mano": {
        const dir = campoCorreo.value.trim();
        if (!mailOk(dir)) {
          st.falla = "correo-malo";
          return pintar();
        }
        codigoAMano = true;
        // Escrito a mano, se muestra entero: la persona ve a quién le dio el poder de recuperar su cuenta.
        return mandar(dir, dir);
      }
      case "otro-codigo":
        return mandar(st.codigo?.destino ?? (codigoAMano ? campoCorreo.value.trim() : correoDeLaSesion()), st.codigo?.a ?? ocultarCorreo(correoDeLaSesion()), true);
      case "otro-correo":
        st.eligioCorreo = true;
        st.codigo = null;
        st.falla = null;
        st.codigoRecargado = false;
        pintar();
        enfocarCampo(campoCorreo);
        return;
      case "confirmar-codigo":
        return confirmarCodigo();
      // La etapa de salir a Prueba se cuenta cuando el cambio de modo se pidió y salió. La recarga empieza después de este
      // toque, así que el conteo todavía sale de esta página.
      case "pasar-a-prueba":
        if (salidas.puedePasarAPrueba() && salidas.pasarAPrueba()) {
          borrarCanjesSinRespuesta();
          contarPasoOficial("prueba", network.name);
        }
        return;
      case "practicar": {
        if (!salidas.puedePasarAPrueba()) return;
        const salio = salidas.practicarEnPrueba ? salidas.practicarEnPrueba() : salidas.pasarAPrueba();
        if (salio) {
          borrarCanjesSinRespuesta();
          contarPasoOficial("prueba", network.name);
        }
        return;
      }
      case "salir-y-entrar":
      case "entrar-de-nuevo":
        return salir("entrar");
      case "seguir":
        // El primer sello es de quien organiza y se confirma al sellar: ni el paso del premio ni el del pago lo dan por visto.
        if (op.para !== "premio" && op.para !== "pago") op.primerOficial?.marcar();
        cerrar(true);
        op.alSeguir?.();
        return;
      case "sortear":
        cerrar(true);
        op.alSeguir?.();
        return;
      case "sellar":
        op.primerOficial?.marcar();
        cerrar(true);
        op.alSeguir?.();
        return;
      case "volver":
        cerrar(false);
        return;
      case "tengo-cupon":
      case "otro-cupon":
        acc.escribiendo = true;
        acc.error = null;
        if (a === "otro-cupon") campoCupon.value = "";
        pintar();
        enfocarCampo(campoCupon);
        return;
      case "volver-cupon":
        acc.escribiendo = false;
        acc.error = null;
        pintar();
        return;
      case "usar-cupon":
        return usarCupon(nuevoToque());
      case "reclamar":
        return usarBienvenida(nuevoToque());
      case "leer-acceso":
        // Con una orden pagada sin el acceso confirmado, leerlo otra vez sigue el camino del pago recibido.
        return pagoPorConfirmar ? alLlegarElPago() : leerAcceso();
      case "seguir-cupon":
        if (acc.fallo) return seguirCadena(acc.fallo, nuevoToque());
        return;
      case "comprar":
        if (!compra.alta) return;
        // Con el saldo en el paso, primero se mira si alcanza (`elegirComoPagar`).
        if (acceso?.saldo) return elegirComoPagar();
        // Con un solo medio de pago no se pregunta cómo pagar: directo a los datos.
        if (MEDIOS_DE_PAGO.length > 1) {
          compra.fase = "elegir";
          compra.error = null;
          return pintar();
        }
        return pedirLaOrden();
      case "pago-medio":
        compra.medio = "app";
        return pedirLaOrden();
      case "pago-saldo":
        if (!acceso?.saldo || !compra.saldo) return;
        compra.medio = "saldo";
        return pedirLaOrden();
      case "saldo-pagar":
        return pagarConSaldo();
      case "saldo-otro-medio":
        // La misma orden, con los datos para pagar desde otra app. Si el saldo no alcanzaba, el panel lo dice.
        if (compra.saldoFase === "pagando" || compra.incierto) return;
        compra.medio = "app";
        compra.motivo = null;
        compra.error = null;
        if (compra.saldo && compra.orden && !alcanza(compra.saldo, compra.orden.usdc)) compra.corto = { tiene: compra.saldo, falta: faltaPara(compra.saldo, compra.orden.usdc) };
        return pintar();
      case "otra-nota":
        return pedirLaOrden(compra.orden?.producto ?? compra.alta?.id);
      case "ya-pague":
        return mirarElPago();
      case "no-llego":
        compra.noLlego = true;
        return pintar();
      case "volver-pago":
        volverDeLaCompra();
        return pintar();
      case "estoy-en-bolivia":
        // La persona eligió el QR: queda recordado en este navegador, y quien abrió el paso lleva al camino del QR.
        recordarMedio("qr");
        opciones.alQr?.();
        return;
      case "recargar":
        // Sin conexión, recargar lleva a la página de error del navegador: la salida se va y vuelve con la conexión.
        if (typeof navigator !== "undefined" && navigator.onLine === false) return pintar();
        recargando = true;
        if (salidas.recargar) salidas.recargar();
        else recargarPagina();
        return;
      case "dejar-el-pedido":
        if (!esperaDelPedido || esperaDelPedido.dejada) return;
        // No recarga ni vota: la lectura en curso termina y, si el pedido no aparece, sigue la falla de hoy con su Probar de nuevo.
        esperaDelPedido.dejada = true;
        return pintar();
    }
  }

  /** Un toque de verdad: no uno simulado, ni el Enter del código de entrada que cae al abrirse, ni uno de más. */
  function confiable(ev: Event): boolean {
    return ev.isTrusted || confiarEnClicsDePrueba;
  }

  principal.addEventListener("click", (ev) => {
    if (!confiable(ev) || principal.disabled) return;
    if (Date.now() - cambioEn < GUARDA_DE_TOQUE_MS || Date.now() - abiertoEn < GUARDA_DE_TOQUE_MS) return;
    const a = principal.dataset.accion as Accion | undefined;
    if (a) void hacer(a);
  });
  volver.addEventListener("click", (ev) => {
    if (confiable(ev)) cerrar(false);
  });
  aPrueba.addEventListener("click", (ev) => {
    if (confiable(ev)) void hacer("pasar-a-prueba");
  });
  practicar.addEventListener("click", (ev) => {
    if (confiable(ev) && !practicar.disabled) void hacer("practicar");
  });
  cerrarSes.addEventListener("click", (ev) => {
    if (confiable(ev)) void salir("nada");
  });
  for (const b of raiz.querySelectorAll<HTMLButtonElement>(".cl-idioma")) {
    b.addEventListener("click", () => {
      const l = b.dataset.lang;
      if (l === "es" || l === "en") chooseLang(l);
      pintar();
    });
  }
  campoCorreo.addEventListener("input", () => {
    if (st.falla === "correo-malo") st.falla = null;
    actualizarPrincipalDelCampo();
  });
  campoCodigo.addEventListener("input", () => {
    if (st.falla === "codigo-malo") st.falla = null;
    actualizarPrincipalDelCampo();
  });
  campoCupon.addEventListener("input", () => {
    // Los guiones se ponen solos, y el cursor queda después de lo mismo que se había escrito.
    const crudo = campoCupon.value;
    const cursor = campoCupon.selectionStart ?? crudo.length;
    const antes = formatoDelCupon(crudo.slice(0, cursor)).replace(/-/g, "").length;
    const nuevo = formatoDelCupon(crudo);
    if (nuevo !== crudo) {
      campoCupon.value = nuevo;
      const pos = antes === 0 ? 0 : antes + Math.floor((antes - 1) / 4);
      try {
        campoCupon.setSelectionRange(Math.min(pos, nuevo.length), Math.min(pos, nuevo.length));
      } catch {
        /* sin selección (un campo que no está a la vista) */
      }
    }
    if (acc.error) {
      acc.error = null;
      acc.arreglo = "probar";
      campoCupon.setAttribute("aria-invalid", "false");
    }
    actualizarPrincipalDelCampo();
  });
  /**
   * Apagada porque corre lo suyo («Activando tu cuenta…») se ve entera y con la ruedita; apagada porque falta algo
   * («Confirmar» sin el código), con el rosa claro y el borde punteado. Así no se confunde esperar con escribir.
   */
  function marcarOcupada(p: Boton): void {
    if (p.ocupado) principal.setAttribute("aria-busy", "true");
    else principal.removeAttribute("aria-busy");
  }
  /** Lo escrito prende o apaga la principal sin repintar todo (el foco queda en el campo). */
  function actualizarPrincipalDelCampo(): void {
    const v = vistaDe(entrada());
    const p = v.principal;
    // Lo escrito cambió la acción (un error del cupón sin arreglo que se borra al corregir): se pinta todo.
    if ((p?.accion ?? "") !== (principal.hidden ? "" : (principal.dataset.accion ?? ""))) return pintar();
    if (p && principal.dataset.accion === p.accion) {
      principal.disabled = p.apagado;
      marcarOcupada(p);
    }
    for (const sec of v.cajas.flatMap((c) => c.secundarios)) {
      const b = raiz.querySelector<HTMLButtonElement>(`[data-accion="${sec.accion}"]:not(.cl-principal)`);
      if (b) b.disabled = sec.apagado;
    }
    const err = raiz.querySelector(".cl-error");
    if (err && !st.falla) err.remove();
  }

  // El teclado de un celular chico tapa medio paso: mientras se escribe, lo que sobra se esconde.
  const alEnfocar = (ev: FocusEvent): void => {
    const vv = (window as { visualViewport?: { height: number } }).visualViewport;
    const ese = ev.target;
    if ((ese === campoCodigo || ese === campoCorreo || ese === campoCupon) && vv && vv.height < 500) {
      raiz.classList.add("cl-tecleando");
      setTimeout(() => (ese as HTMLElement).scrollIntoView?.({ block: "center" }), 50);
    }
  };
  const alDesenfocar = (): void => raiz.classList.remove("cl-tecleando");
  raiz.addEventListener("focusin", alEnfocar);
  raiz.addEventListener("focusout", alDesenfocar);

  /* ------------------------------------------------ teclado, foco y cierre */

  const alTeclear = (ev: KeyboardEvent): void => {
    if (cerrado) return;
    if (ev.key === "Escape") {
      ev.preventDefault();
      ev.stopPropagation();
      if (vistaActual?.final || vistaActual?.volver) {
        // Al final, Escape es «Volver» (o «Seguir», si se abrió al entrar o para recibir un premio). Nunca sella ni sortea.
        // Antes del final, cuando el paso se abrió para usar un cupón con la cuenta ya lista o con `aPedido`: ahí es «Volver»
        // y nunca dice que la cuenta quedó lista.
        cerrar(vistaActual?.final === true && comoEntrada(op.para));
        return;
      }
      (aPrueba.hidden || aPrueba.disabled ? cerrarSes : aPrueba).focus({ preventScroll: true });
      return;
    }
    if (ev.key !== "Tab") return;
    const items = alTeclado(raiz, FOCO);
    const primero = items[0];
    const ultimo = items[items.length - 1];
    if (!primero || !ultimo) return;
    const en = document.activeElement;
    if (!(en instanceof Node) || !raiz.contains(en)) {
      ev.preventDefault();
      (ev.shiftKey ? ultimo : primero).focus();
    } else if (ev.shiftKey && en === primero) {
      ev.preventDefault();
      ultimo.focus();
    } else if (!ev.shiftKey && en === ultimo) {
      ev.preventDefault();
      primero.focus();
    }
  };

  const alCambiarSesion = (ev: Event): void => {
    const d = (ev as CustomEvent<string | null>).detail ?? null;
    if (op.direccion !== undefined && d !== op.direccion) cerrar(false, true);
  };
  const alRedimensionar = (): void => ubicarPiezas();

  const inertes: HTMLElement[] = [];
  let soltarAvisos: () => void = () => undefined;

  /**
   * Con una sesión retomada, el correo (parte del perfil) llega unos segundos después de abrirse el paso, hasta unos 15: se mira
   * cada tanto y, cuando llega, se vuelve a pintar para que ofrezca mandar el código a ese correo y no pida escribirlo.
   */
  let esperasDelCorreo = 0;
  function esperarElCorreo(): void {
    if (typeof op.correo !== "function" || correoDeLaSesion() !== "" || esperasDelCorreo >= ESPERAS_DEL_CORREO) return;
    esperasDelCorreo += 1;
    despues(() => {
      if (correoDeLaSesion() !== "") pintar();
      else esperarElCorreo();
    }, ESPERA_DEL_CORREO_MS);
  }

  function devolverFoco(vez = 0): void {
    const destino = op.volverA;
    if (destino instanceof HTMLElement && destino.isConnected && !(destino as HTMLButtonElement).disabled) return destino.focus({ preventScroll: true });
    if (vez < 15 && destino instanceof HTMLElement && destino.isConnected) {
      setTimeout(() => devolverFoco(vez + 1), 100);
      return;
    }
    const sellar = document.getElementById("btn-freeze") as HTMLButtonElement | null;
    if (sellar && !sellar.disabled && sellar.offsetParent !== null) return sellar.focus({ preventScroll: true });
    document.getElementById("btn-pegar")?.focus({ preventScroll: true });
  }

  function cerrar(valor: boolean, sinFoco = false): void {
    if (cerrado) return;
    cerrado = true;
    votoSalioEn = null;
    // Con `aPedido` el paso se vuelve a abrir sin recargar: la marca del código mandado diría que se recargó, y no sería cierto.
    if (op.aPedido) marcarCodigo(false);
    sondeoDelPago?.parar();
    sondeoDelPago = null;
    for (const r of relojes) clearTimeout(r);
    relojes.clear();
    if (tic) clearInterval(tic);
    soltarAvisos();
    document.removeEventListener("keydown", alTeclear, true);
    document.removeEventListener("tinkazo:sesion", alCambiarSesion);
    window.removeEventListener("resize", alRedimensionar);
    raiz.remove();
    for (const el of inertes) {
      el.inert = false;
      el.removeAttribute("inert");
    }
    document.documentElement.classList.remove("con-cuenta-lista");
    abierto = null;
    repintar = null;
    resolver(valor);
    if (!sinFoco) devolverFoco();
  }

  /* ------------------------------------------------ abrir */

  // Lo de atrás no existe mientras el paso está abierto. La línea que lleva de vuelta a un premio (`cobro.ts`) queda tapada, y sigue al cerrarlo.
  document.querySelectorAll(".wallet-notice:not([data-cobro])").forEach((n) => n.remove());
  for (const el of [...document.body.children]) {
    if (el instanceof HTMLElement && el !== raiz && !el.inert && !el.hasAttribute("inert")) {
      el.inert = true;
      el.setAttribute("inert", "");
      inertes.push(el);
    }
  }
  document.documentElement.classList.add("con-cuenta-lista");
  document.body.append(raiz);
  try {
    soltarPantallaCompleta();
  } catch {
    /* sin pantalla completa, nada que soltar */
  }
  op.alAbrir?.();
  document.addEventListener("keydown", alTeclear, true);
  document.addEventListener("tinkazo:sesion", alCambiarSesion);
  window.addEventListener("resize", alRedimensionar);
  try {
    soltarAvisos = cuenta.alCambiarLaCuenta(alAviso);
  } catch {
    soltarAvisos = () => undefined;
  }
  if (typeof window !== "undefined") {
    const alVolverLaRed = (): void => alAviso();
    window.addEventListener("online", alVolverLaRed);
    // Volver a la pestaña, o que cambie la conexión: la espera se mira en el acto. Sin una espera en curso, nada.
    const mirarLaEspera = (): void => {
      if (giraDesde === 0) return;
      if (document.visibilityState === "hidden") estuvoOculta = true;
      else pintar();
    };
    document.addEventListener("visibilitychange", mirarLaEspera);
    window.addEventListener("online", mirarLaEspera);
    window.addEventListener("offline", mirarLaEspera);
    const antes = soltarAvisos;
    soltarAvisos = () => {
      antes();
      window.removeEventListener("online", alVolverLaRed);
      document.removeEventListener("visibilitychange", mirarLaEspera);
      window.removeEventListener("online", mirarLaEspera);
      window.removeEventListener("offline", mirarLaEspera);
    };
  }
  if (typeof window !== "undefined") {
    // Las esperas de un toque se miden con la hora de pared: al volver a la pestaña (o al volver la página desde la caché
    // del navegador), cada una mira su hora en el acto, porque el celular congela los temporizadores de una pestaña
    // escondida. Se anota cuándo estuvo escondida, para leer una vez más si la hora del toque pasó ahí. Nunca vota.
    if (document.visibilityState === "hidden") ocultaDesde = Date.now();
    const alCambiarLaVista = (): void => {
      if (document.visibilityState === "hidden") {
        ocultaDesde ??= Date.now();
        return;
      }
      if (ocultaDesde !== null) ultimaOculta = { desde: ocultaDesde, hasta: Date.now() };
      ocultaDesde = null;
      for (const mirar of [...alVolverALaVista]) mirar();
    };
    document.addEventListener("visibilitychange", alCambiarLaVista);
    window.addEventListener("pageshow", alCambiarLaVista);
    const antes = soltarAvisos;
    soltarAvisos = () => {
      antes();
      document.removeEventListener("visibilitychange", alCambiarLaVista);
      window.removeEventListener("pageshow", alCambiarLaVista);
      alVolverALaVista.clear();
    };
  }
  st.codigoRecargado = st.est.proteccion !== "lista" && leerMarca();
  abiertoEn = Date.now();
  cambioEn = abiertoEn;
  pintar();
  esperarElCorreo();
  (principal.disabled || principal.hidden ? titulo : principal).focus({ preventScroll: true });
  void (op.puedeUsarDesbloqueo?.() ?? Promise.resolve(false)).then(
    (si) => {
      st.hayDesbloqueo = si;
      pintar();
    },
    () => undefined,
  );
  // El paso se abre revisando la cuenta (`st.corre`), y esa espera también cuenta para decir que tarda.
  armarLento();
  void leer(true);
  void leerAcceso();
  return promesa;
}

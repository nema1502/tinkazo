/**
 * Los motivos con que cada parte del sitio dice por qué algo no salió, traducidos a la clave de su código (issue 525), o
 * `null` si no se avisa. Cada tabla está atada al tipo de su módulo: un motivo nuevo sin decidir no compila.
 *
 * Solo importa tipos y ninguna página lo carga: lo miran el control de tipos y `tabla.test.ts`.
 */
import type { EstadoDeCarga } from "../campana/previa";
import type { FallaDeEntrada, MotivoDeAlta as MotivoDelCelular } from "../campana/celular";
import type { MotivoDeAltaPremio } from "../stellar/alta-api";
import type { MotivoDelPago } from "../stellar/pago-con-saldo";
import type { MotivoDeRechazo, MotivoSinPago } from "../stellar/pagos-envio";
import type { MotivoDelPortero } from "../stellar/patrocinador";
import type { FallaDeCarga } from "../stellar/wallet-pollar";
import type { Falla } from "../ui/cuenta-lista-estado";

type Claves<M extends string> = Readonly<Record<M, string | null>>;

export const DE_LA_CARGA_DEL_CELULAR = {
  cerrada: "cel-carga-cerrada",
  "no-esta": null,
  "sin-red": "cel-carga-sin-red",
  mal: "cel-carga-mal",
  "pase-vencido": null,
  "persona-apagada": "cel-carga-persona-apagada",
} satisfies Claves<EstadoDeCarga>;

export const DEL_ALTA_EN_EL_CELULAR = {
  llena: null,
  mucha: null,
  creando: null,
  wifi: "cel-wifi",
  "wifi-conexion": "cel-wifi-conexion",
  espera: null,
  cuentas: "cel-cuentas",
  proveedor: "cel-proveedor",
  limite: null,
  cerro: null,
  pase: null,
  sesion: null,
  "solo-google": null,
  red: "cel-red",
  quitada: null,
  apagada: "cel-apagada",
  otro: "cel-otro",
} satisfies Claves<MotivoDelCelular>;

export const DE_LA_ENTRADA_EN_EL_CELULAR = { ventana: null, cerrada: null, google: "cel-entrar-google", cuentas: "cel-entrar-cuentas", limite: null } satisfies Claves<FallaDeEntrada>;

export const DE_LA_CUENTA = {
  red: null,
  tarda: "clErrTarda",
  fallo: "clErrFallo",
  tope: "clErrTope",
  rara: "clErrRara",
  "sin-pedido": "clErrSinPedido",
  "sin-pedido-fin": "clErrSinPedidoFin",
  servicio: "clErrServicio",
  sesion: null,
  desbloqueo: "clDesbloqueoFalla",
  "desbloqueo-bloqueado": null,
  "codigo-malo": null,
  "codigo-vencido": null,
  "codigo-viejo": null,
  "correo-fallo": "protFalla",
  "correo-malo": null,
  "prot-tarda": "protTarda",
  "prot-no-quedo": "protNoQuedo",
  "prot-red": null,
} satisfies Claves<Falla>;

export const DEL_PAGO_CON_SALDO = {
  "sin-saldo": null,
  "sin-linea": null,
  cancelado: null,
  regla: "pagoSaldoRaro",
  "sin-patrocinio": "pagoSaldoSinPatrocinio",
  destino: "pagoSaldoDestino",
  rechazado: "pagoSaldoNoSalio",
  red: "pagoSaldoNoSalio",
  "sin-cuenta": "pagoSaldoNoSalio",
} satisfies Claves<MotivoDelPago>;

export const DEL_PREMIO_SIN_PAGO = {
  "datos-invalidos": null,
  "destino-sin-cuenta": null,
  "destino-sin-linea": null,
  "destino-lleno": null,
  "origen-sin-cuenta": null,
  "origen-sin-linea": null,
  "origen-sin-saldo": null,
  "sin-cobro": "pgGoogleAhoraNo",
  "sin-red": "pgSinRed",
} satisfies Claves<MotivoSinPago>;

export const DEL_RECHAZO_DEL_PREMIO = {
  "sin-saldo": null,
  "sin-linea": null,
  "sin-cuenta": null,
  lleno: null,
  secuencia: "pgRechazoSecuencia",
  vencido: "pgRechazoVencido",
  firma: "pgRechazoFirma",
  otro: "pgRechazoOtro",
} satisfies Claves<MotivoDeRechazo>;

/** Del portero del patrocinio. Lo demás lo dice `errorKey` con su propia clave. */
export const DEL_PORTERO = {
  "cupo-cuenta": null,
  "cupo-ip": "portero-cupo-ip",
  fondo: "porteroFondo",
  apagado: "porteroFondo",
  cerrado: "porteroFondo",
  "no-permitida": "porteroAjena",
  "cuenta-ajena": "porteroAjena",
  origen: "portero-origen",
  fallaria: "unknown",
  "fee-alta": "busy",
  rechazada: "busy",
  recursos: "busy",
  "muchos-fallos": "porteroFondo",
  red: "rpcDown",
  interno: "rpcDown",
  "sin-sorteos": null,
  "sin-alta": null,
  // Lo que dice el portero si un sorteo de la llave le llega por el camino de siempre: lo graba el servicio.
  "solo-por-servicio": "llGrabarPorServicio",
  desconocido: "unknown",
} satisfies Claves<MotivoDelPortero>;

/** El alta de una cuenta ganadora: la usa el panel de la campaña, que reintenta solo. */
export const DEL_ALTA_DEL_PREMIO = {
  apagado: "cpoNoSePudo",
  forma: "cpoNoSePudo",
  sesion: null,
  "otra-app": "cpoNoSePudo",
  "cuenta-de-otro": "altaErrCuentaDeOtro",
  "sin-acceso": null,
  "puesto-usado": null,
  "sorteo-ajeno": null,
  "sin-sortear": null,
  puesto: null,
  "no-es-nuestro": null,
  cupo: null,
  "cupo-evento": null,
  "altas-pausadas": "clErrServicio",
  red: null,
  pollar: "cpoNoSePudo",
  intentos: null,
  "cupo-ip": null,
} satisfies Claves<MotivoDeAltaPremio>;

export const DE_LA_CARGA_DE_SALDO = {
  apagada: null,
  "sin-cuenta": null,
  "sin-creditos": "clErrServicio",
  "sin-red": null,
  "proteger-cuenta": null,
  "no-se-pudo": "compraFalloSinPago",
} satisfies Claves<FallaDeCarga["estado"]>;

/** Todas las tablas, para las pruebas. */
export const TABLAS = { DE_LA_CARGA_DEL_CELULAR, DEL_ALTA_EN_EL_CELULAR, DE_LA_ENTRADA_EN_EL_CELULAR, DE_LA_CUENTA, DEL_PAGO_CON_SALDO, DEL_PREMIO_SIN_PAGO, DEL_RECHAZO_DEL_PREMIO, DEL_PORTERO, DEL_ALTA_DEL_PREMIO, DE_LA_CARGA_DE_SALDO };

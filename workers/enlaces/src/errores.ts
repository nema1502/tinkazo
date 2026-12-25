/**
 * Los avisos de error (issue 525): la lista cerrada de lo que sale de la página cuando algo falla.
 *
 * La comparten el servicio, que valida cada aviso con esto antes de sumarlo, el sitio (`src/errores/`), el vigilante, que
 * manda los correos, y el guion que los lista (`scripts/errores.mjs`). Qué quiere decir cada código, qué ve la persona y
 * qué hacer está en `errores-catalogo.ts`, y de ahí sale `docs/errores.md`.
 *
 * La regla es una: un aviso no lleva ningún dato de una persona. Cada campo toma su valor de una lista escrita acá, y los
 * dos que no pueden (la versión y el lugar del código) tienen una forma estricta y el servicio los compara además con lo
 * publicado. Nunca el mensaje del error, ni nombres, listas, correos, cuentas, enlaces o direcciones de red.
 *
 * No importa nada: sus pruebas corren en Node y el sitio lo baja solo cuando algo falló.
 */

/**
 * Qué clase de error es:
 * - `grave`: rompe el producto o la promesa. Avisa siempre.
 * - `nuestro`: lo tenemos que arreglar.
 * - `pasajero`: la red o un servicio de otro, que se arregla solo.
 * - `prueba`: el aviso de prueba, que pide la clave.
 */
export type Clase = "grave" | "nuestro" | "pasajero" | "prueba";

interface Regla {
  readonly clase: Clase;
  /** Toca dinero: avisa con un solo caso, como los graves. */
  readonly plata?: true;
  /**
   * Las claves del código que llevan a este error: la del texto que se lee, o la de la causa cuando un mismo texto tiene
   * varias. Cada clave está en un solo código, y con ella el sitio encuentra el suyo.
   */
  readonly claves: readonly string[];
}

/**
 * Los códigos. Uno por causa, no por pantalla. Nunca se renumeran ni se vuelven a usar: uno que sobra queda con sus claves
 * vacías y su renglón en la tabla.
 */
export const CODIGOS = {
  "SELLO-01": { clase: "grave", claves: ["grabNoCoincide"] },
  "SELLO-02": { clase: "grave", claves: ["invalidSignature", "badSig"] },
  "SELLO-03": { clase: "nuestro", claves: ["notFound"] },
  "SELLO-04": { clase: "nuestro", claves: ["roundTooSoon", "roundTooSoonHora", "roundTooFar", "selloTarde"] },
  "SELLO-05": { clase: "pasajero", claves: ["unconfirmed", "drawSinConfirmar", "llF3InciertoTitulo", "llAjenoTitulo"] },
  "SELLO-06": { clase: "pasajero", claves: ["roundNotReady", "drandDown"] },
  "SELLO-07": { clase: "nuestro", claves: ["metaTooLong", "tooFewEntries", "badWinnerCount", "badWinnerCountViejo"] },
  "SELLO-08": { clase: "nuestro", claves: ["costo-alto", "porteroCaro"] },
  "SELLO-99": { clase: "nuestro", claves: ["unknown"] },
  "RED-01": { clase: "pasajero", claves: ["rpcDown", "redSinRpcFin"] },
  "RED-02": { clase: "pasajero", claves: ["busy"] },
  "RED-03": { clase: "pasajero", claves: ["offline"] },
  "RED-04": { clase: "grave", claves: ["redProtocolo"] },
  "CUENTA-01": { clase: "grave", claves: ["sponsorEmpty", "clErrServicio", "redSinSaldoPatrocinio"] },
  "CUENTA-02": { clase: "grave", claves: ["porteroFondo", "porteroFondoSorteo"] },
  "CUENTA-03": { clase: "nuestro", claves: ["portero-cupo-ip"] },
  "CUENTA-04": { clase: "nuestro", claves: ["porteroAjena", "porteroAjenaSorteo", "altaErrCuentaDeOtro"] },
  "CUENTA-05": { clase: "grave", claves: ["portero-origen"] },
  "CUENTA-06": { clase: "nuestro", claves: ["cofirmaDistinta", "cofirmaDistintaSorteo", "cosignRejected", "confirmation", "clErrRara", "clErrTope"] },
  "CUENTA-07": { clase: "pasajero", claves: ["accountNotReady", "clErrTarda", "clErrSinPedido"] },
  "CUENTA-08": { clase: "nuestro", claves: ["clErrFallo", "clErrSinPedidoFin", "saldoActivarNoSalio", "saldoActivarNoCoincide"] },
  "CUENTA-09": { clase: "nuestro", claves: ["protFalla", "clDesbloqueoFalla", "protTarda", "protNoQuedo"] },
  "CUENTA-10": { clase: "nuestro", claves: ["premioSinSaber", "premioSinSaberSorteo"] },
  "CUENTA-11": { clase: "pasajero", claves: ["wallet"] },
  "CUENTA-12": { clase: "pasajero", claves: ["clNoCargo"] },
  "ENTRAR-01": { clase: "nuestro", claves: ["cuentaSinSesion", "cuentaSinSesionSoloGoogle"] },
  "ENTRAR-02": { clase: "pasajero", claves: ["cuentaBloqueada", "cuentaBloqueadaSoloGoogle"] },
  "ENTRAR-03": { clase: "pasajero", claves: ["loginConexion", "llErrGoogle"] },
  "ENTRAR-04": { clase: "nuestro", claves: ["loginSendFailed", "loginFailed"] },
  "ENTRAR-05": { clase: "pasajero", claves: ["loginAbrirFallo"] },
  "ENTRAR-06": { clase: "pasajero", claves: ["friendbotFailed"] },
  "ENTRAR-99": { clase: "nuestro", claves: ["walletUnknown"] },
  "CUPON-01": { clase: "nuestro", claves: ["altaErrServicio"] },
  "PAGO-01": { clase: "nuestro", plata: true, claves: ["pagoSaldoIncierto", "compraFalloSinVerPago"] },
  "PAGO-02": { clase: "grave", plata: true, claves: ["compraFalloConPago"] },
  "PAGO-03": { clase: "nuestro", plata: true, claves: ["pagoSaldoNoSalio", "pagoSaldoRaro", "pagoSaldoSinPatrocinio", "pagoSaldoDestino", "pagoErrRed", "pagoErrOrden", "compraPagoNoSalio", "compraAprobarNoSalio", "compraFalloSinPago"] },
  "PAGO-04": { clase: "pasajero", claves: ["saldoError", "saldoNoSeSabe", "planError"] },
  "PREMIO-01": { clase: "nuestro", plata: true, claves: ["pgDuda", "pgGoogleDuda"] },
  "PREMIO-02": { clase: "grave", plata: true, claves: ["pgGoogleNoCoincide", "saldoMandarNoCoincide"] },
  "PREMIO-03": { clase: "nuestro", plata: true, claves: ["pgGoogleAhoraNo", "pgGoogleNoSalio", "saldoMandarNoSalio", "saldoMandarServicio"] },
  "PREMIO-04": { clase: "nuestro", plata: true, claves: ["pgRechazoFirma", "pgRechazoSecuencia", "pgRechazoVencido", "pgRechazoOtro"] },
  "PREMIO-05": { clase: "pasajero", claves: ["pgSinRed", "pgSinConsultaPrevia", "prErrRed", "prErrRaro", "prLineaNoSalio", "prLineaSinRed"] },
  "SALA-01": { clase: "nuestro", claves: ["standSalaErrOtro", "eqErrCrear", "eqErrConfigurar"] },
  "SALA-02": { clase: "nuestro", claves: ["standSalaErrCupoIp", "standSalaErrCupoDia", "eqErrCupoIp", "eqErrCupoDia"] },
  "SALA-03": { clase: "nuestro", claves: ["standSalaErrCerrar", "standSalaErrQuitar", "eqErrCerrar", "eqErrQuitar", "eqErrAceptar"] },
  "SALA-04": { clase: "nuestro", claves: ["cpoNoLeyo", "cpoSeguirNoL", "cpoTusFalloL", "cpoNoSeMarco", "cpoAvisoRoto", "cpoNoSePudo"] },
  "CEL-01": { clase: "nuestro", claves: ["cel-inesperado"] },
  "CEL-02": { clase: "nuestro", claves: ["cel-carga-mal"] },
  "CEL-03": { clase: "grave", claves: ["cel-carga-persona-apagada", "cel-carga-cerrada", "cel-apagada"] },
  "CEL-04": { clase: "nuestro", claves: ["cel-otro"] },
  "CEL-05": { clase: "nuestro", claves: ["cel-wifi", "cel-wifi-conexion"] },
  "CEL-06": { clase: "nuestro", claves: ["cel-proveedor", "cel-cuentas", "cel-entrar-google", "cel-entrar-cuentas"] },
  "CEL-07": { clase: "pasajero", claves: ["cel-carga-sin-red", "cel-red"] },
  "EQUIPO-01": { clase: "nuestro", claves: ["eqErrInesperado", "eqErrRechazada", "eqErrSecuencia", "eqErrTarde", "eqpErrOtro", "eqpErrCupoConexion"] },
  "CREAR-01": { clase: "nuestro", claves: ["ccNoSalio", "ccFalla"] },
  "ENLACE-01": { clase: "nuestro", claves: ["corto-no-salio"] },
  "ENLACE-02": { clase: "nuestro", claves: ["corto-no-abrio"] },
  "LLAVE-01": { clase: "nuestro", claves: ["llF2cTituloCelular", "llF2cTituloCompu"] },
  "LLAVE-02": { clase: "pasajero", claves: ["llF3Titulo", "llErrServicio"] },
  "LLAVE-03": { clase: "nuestro", claves: ["llNoSePudoTitulo"] },
  "LLAVE-04": { clase: "nuestro", claves: ["llGrabarArchivado", "llGrabarPorServicio", "llGrabarMasTarde"] },
  "LLAVE-05": { clase: "nuestro", claves: ["llApagadaTitulo", "llErrApagado", "llF4bTitulo"] },
  "LLAVE-06": { clase: "grave", claves: ["llF5TituloCelular", "llF5TituloCompu"] },
  "LLAVE-07": { clase: "nuestro", claves: ["llAyudaTitulo", "llErrCuenta"] },
  "LLAVE-08": { clase: "nuestro", claves: ["llRegaloError"] },
  "VER-01": { clase: "pasajero", claves: ["vChainNotConfirmed", "evTituloSinRed", "sinLeer"] },
  "SITIO-01": { clase: "nuestro", claves: [] },
  "SITIO-02": { clase: "nuestro", claves: [] },
  "SITIO-03": { clase: "nuestro", claves: [] },
  "SITIO-04": { clase: "pasajero", claves: [] },
  "SITIO-05": { clase: "nuestro", claves: ["impNotText"] },
  "SITIO-06": { clase: "grave", claves: [] },
  "SITIO-07": { clase: "nuestro", claves: [] },
  "SITIO-99": { clase: "prueba", claves: [] },
} as const satisfies Readonly<Record<string, Regla>>;

export type Codigo = keyof typeof CODIGOS;
export const FORMA_DEL_CODIGO = /^(?:RED|SELLO|CUENTA|ENTRAR|CUPON|PAGO|PREMIO|SALA|CEL|EQUIPO|CREAR|ENLACE|LLAVE|VER|SITIO)-\d{2}$/;
export const PRUEBA: Codigo = "SITIO-99";

const reglaDe = (c: Codigo): Regla => CODIGOS[c];
export const claseDe = (c: Codigo): Clase => reglaDe(c).clase;

export const esCodigo = (x: unknown): x is Codigo => typeof x === "string" && Object.prototype.hasOwnProperty.call(CODIGOS, x);

/** El código de una clave (la del texto o la de la causa), o `null` si esa clave no es de un error que se avisa. */
export function codigoDeLaClave(clave: string): Codigo | null {
  if (esCodigo(clave)) return clave;
  for (const [codigo, regla] of Object.entries(CODIGOS) as [Codigo, Regla][]) if (regla.claves.includes(clave)) return codigo;
  return null;
}

/** Las páginas del sitio: las entradas de `vite.config.ts`. La escribe el armado en el HTML, nunca sale de la dirección. */
export const PAGINAS = [
  "index", "verificar", "precios", "juegos", "historia", "marca", "seguridad", "como-funciona", "sorteo-para-meetup", "sorteo-en-clase",
  "sorteo-verificable", "ruleta-de-nombres", "sorteo-para-eventos", "lista", "equipos", "participar", "crear-campana", "evento", "confirmar",
  "c", "vivo", "terminos", "escucha", "costos", "n", "otra",
] as const;
export const PASOS = [
  "abrir", "entrar", "cuenta", "cupon", "lista", "sellar", "esperar", "sortear", "show", "resultado", "compartir", "pagar", "premio", "sala",
  "anotarse", "verificar", "otro",
] as const;
export const IDIOMAS = ["es", "en"] as const;
export const MODOS = ["oficial", "prueba", "practica"] as const;
export const CONEXIONES = ["1", "0"] as const;
export const TIPOS = ["TypeError", "RangeError", "ReferenceError", "SyntaxError", "DOMException", "Error", "otro"] as const;

/**
 * La pista: una palabra de esta lista, nunca el texto del error. `otra` es que había algo y no está acá.
 * Los estados de un servicio, los resultados de la red de Stellar, los códigos del kit de cuentas, los errores del contrato
 * y las palabras con que el sitio nombra sus propios errores.
 */
export const PISTAS = [
  ...[400, 401, 403, 404, 405, 408, 409, 410, 411, 413, 415, 422, 425, 429, 500, 501, 502, 503, 504, 520, 521, 522, 523, 524, 525, 530].map((n) => `http-${n}` as const),
  ...["tx_bad_seq", "tx_too_late", "tx_too_early", "tx_insufficient_fee", "tx_insufficient_balance", "tx_bad_auth", "tx_bad_auth_extra", "tx_no_source_account", "tx_failed", "tx_internal_error", "tx_soroban_invalid", "tx_malformed", "tx_bad_sponsorship", "tx_fee_bump_inner_failed", "op_no_destination", "op_no_trust", "op_src_no_trust", "op_underfunded", "op_low_reserve", "op_line_full", "op_not_authorized", "op_bad_auth", "op_no_issuer"],
  ...["SDK_CREDITS_INSUFFICIENT", "SDK_BILLING_OVERDUE", "SDK_NETWORK_TIMEOUT", "SDK_COSIGN_REQUEST_NOT_FOUND", "SDK_RATE_LIMITED", "SDK_UNAUTHORIZED", "SDK_SESSION_EXPIRED", "AUTH_RATE_LIMITED"],
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map((n) => `contrato-${n}` as const),
  // Los motivos del portero del patrocinio.
  ...["cupo-cuenta", "cupo-ip", "cupo-dia", "fondo", "apagado", "cerrado", "no-permitida", "cuenta-ajena", "origen", "fallaria", "fee-alta", "rechazada", "red", "interno", "sin-sorteos", "recursos", "muchos-fallos", "config"],
  // Los motivos de un alta, de un pago y de un premio.
  ...["sesion", "otra-app", "cuenta-de-otro", "sin-acceso", "sin-sortear", "altas-pausadas", "pollar", "intentos", "regla", "sin-patrocinio", "destino", "rechazado", "sin-cuenta", "sin-linea", "sin-cobro", "sin-recibir", "sin-retiro", "secuencia", "vencido", "firma", "otro", "proveedor", "google", "cuentas", "wifi", "wifi-conexion", "ocupado", "forma", "tiempo"],
  // Los errores propios del sitio, por su palabra (`new Error("palabra")`): una prueba compara esta lista con el código.
  ...["account-check-network", "account-not-ready", "account-wait-cancelled", "amigo-malformed", "bad-signature", "bls-worker-timeout", "clave", "corto-espera", "corto-formato", "costo-alto", "creacion-sin-confirmar", "cuenta-espera", "cupon-forma", "entrada-ajena", "entrada-sin-direccion", "estado", "evento-malformed", "evento-version", "grande", "historial-espera", "limite", "llave-apagada", "llave-creacion-mal-formada", "llave-cuenta-mal-formada", "no-contract-on-network", "pagador-sin-cuenta", "pago-sin-firma-aca", "pagos-espera", "passkey-cancelada", "plazo-vencido", "pollar-activacion-fallo", "pollar-activacion-rara", "pollar-activacion-tarda", "pollar-activacion-tope", "pollar-not-configured", "pollar-patrocino-no-se-quito", "pollar-pending", "pollar-sin-cuenta", "pollar-sin-pago-propio", "pollar-submits-itself", "pollar-timeout", "portero-base", "preview-malformed", "proof-empty", "proof-malformed", "proof-no-decompression", "proof-too-big", "proof-unknown-format", "proteccion-sin-respuesta", "registro-sin-respuesta", "rpc-sin-direcciones", "rpc-sin-respuesta", "sal-de-largo-malo", "sello-cantidad", "sello-cuenta", "sello-de-la-llave", "sello-ganadores", "sello-huella", "sello-meta", "sello-nonce", "sello-ronda", "sin-almacen", "sin-conexion", "sin-confirmar", "sin-correo", "sin-entradas", "sin-ganadores", "sin-invocacion", "sin-modulo", "sin-payload-de-creacion", "sin-pedido", "sin-portapapeles", "sin-registro", "sin-saldo", "sin-show", "tarda", "tinkazo-cofirma-distinta", "tinkazo-pago-sin-voto", "tope", "tx-sin-firma", "ultimo-id-invalido", "popup-blocked", "popup-nosession"],
  "otra",
] as readonly string[];

const CONJUNTO_DE_PISTAS: ReadonlySet<string> = new Set(PISTAS);
export const esPista = (x: string): boolean => CONJUNTO_DE_PISTAS.has(x);

/**
 * La versión publicada: los siete primeros del commit, o `local`. El servicio guarda `otra` si no es una publicación que
 * conoce, y `varias` en el renglón general de un código, que junta avisos de publicaciones que sí conoce.
 */
export const FORMA_DE_LA_VERSION = /^(?:[0-9a-f]{7}|local|otra|varias)$/;
/** El nombre de un guion del sitio publicado: la base, un guion y ocho caracteres de huella. Sin puntos ni barras. */
export const FORMA_DEL_GUION = /^[A-Za-z][A-Za-z0-9_-]{0,39}-[A-Za-z0-9_-]{8}\.js$/;
/** Un lugar: guion, línea y columna, con topes chicos para que ahí no entre un número de teléfono. */
const FORMA_DEL_LUGAR = /^([A-Za-z][A-Za-z0-9_-]{0,39}-[A-Za-z0-9_-]{8}\.js):\d{1,4}:\d{1,7}$/;
export const MAX_LUGARES = 3;

/** Los guiones de un lugar (hasta tres, separados por espacio), o `null` si algo no tiene la forma. */
export function guionesDelLugar(u: string): string[] | null {
  if (u === "") return [];
  const partes = u.split(" ");
  if (partes.length > MAX_LUGARES) return null;
  const guiones: string[] = [];
  for (const p of partes) {
    const m = FORMA_DEL_LUGAR.exec(p);
    if (!m?.[1]) return null;
    guiones.push(m[1]);
  }
  return guiones;
}

/** El guion sin su huella, que cambia con cada publicación: `freeze-Ab12Cd34.js` es `freeze`. */
export const baseDelGuion = (guion: string): string => guion.replace(/-[A-Za-z0-9_-]{8}\.js$/, "");

/** Lo que sale de la página. `k` y `u` pueden faltar. */
export interface Aviso {
  c: Codigo;
  p: string;
  s: string;
  v: string;
  l: string;
  m: string;
  o: string;
  t: string;
  k: string;
  u: string;
}

/** Lo más que mide un aviso, en bytes. */
export const MAX_AVISO = 700;

const LISTAS: Readonly<Record<"p" | "s" | "l" | "m" | "o" | "t", readonly string[]>> = { p: PAGINAS, s: PASOS, l: IDIOMAS, m: MODOS, o: CONEXIONES, t: TIPOS };

export type ValidacionDeAviso = { ok: true; aviso: Aviso } | { ok: false; motivo: string };

/** Valida un aviso ya leído como JSON. Un campo de más, uno que falta o un valor fuera de su lista y se rechaza entero. */
export function validarAviso(x: unknown): ValidacionDeAviso {
  const no = (motivo: string): ValidacionDeAviso => ({ ok: false, motivo });
  if (typeof x !== "object" || x === null || Array.isArray(x)) return no("cuerpo");
  const o = x as Record<string, unknown>;
  for (const k of Object.keys(o)) if (!"cpsvlmotku".includes(k) || k.length !== 1) return no("campo");
  if (!esCodigo(o.c)) return no("codigo");
  for (const [k, lista] of Object.entries(LISTAS)) {
    const v = o[k];
    if (typeof v !== "string" || !lista.includes(v)) return no("valor");
  }
  if (typeof o.v !== "string" || !FORMA_DE_LA_VERSION.test(o.v)) return no("version");
  const k = o.k === undefined ? "" : o.k;
  if (typeof k !== "string" || (k !== "" && !esPista(k))) return no("pista");
  const u = o.u === undefined ? "" : o.u;
  if (typeof u !== "string" || guionesDelLugar(u) === null) return no("lugar");
  return { ok: true, aviso: { c: o.c, p: o.p as string, s: o.s as string, v: o.v, l: o.l as string, m: o.m as string, o: o.o as string, t: o.t as string, k, u } };
}

/** Los pasos en los que hay una sala mirando: un fallo ahí, en Oficial, avisa con un solo caso. */
const PASOS_EN_VIVO: ReadonlySet<string> = new Set(["sellar", "esperar", "sortear", "show", "resultado"]);

/** Lo que avisa con un solo caso: lo grave, lo que toca dinero y lo que pasa en pleno sorteo oficial. */
export function esUrgente(a: Pick<Aviso, "c" | "s" | "m">): boolean {
  const r = reglaDe(a.c);
  return r.clase === "grave" || r.plata === true || (a.m === "oficial" && PASOS_EN_VIVO.has(a.s) && r.clase !== "prueba");
}

/** Con qué navegador y sistema, de una lista cerrada. Lo lee el servicio de la cabecera que ya llega: la página no lo manda. */
export const NAVEGADORES = ["app", "edge", "opera", "samsung", "firefox", "chrome", "safari", "otro"] as const;
export const SISTEMAS = ["android", "iphone", "ipad", "windows", "mac", "linux", "otro"] as const;

/** `chrome 143 android`: familia, número mayor y sistema. `app` es el navegador de adentro de una red social. */
export function aparatoDe(agente: string | null): string {
  const ua = (agente ?? "").slice(0, 400);
  const sistema = /iPhone|iPod/.test(ua) ? "iphone" : /iPad/.test(ua) ? "ipad" : /Android/.test(ua) ? "android" : /Windows/.test(ua) ? "windows" : /Macintosh|Mac OS X/.test(ua) ? "mac" : /Linux|CrOS/.test(ua) ? "linux" : "otro";
  const familias: ReadonlyArray<readonly [(typeof NAVEGADORES)[number], RegExp]> = [
    ["app", /FBAN|FBAV|Instagram|WhatsApp|musical_ly|BytedanceWebview|TikTok/],
    ["edge", /\bEdg(?:A|iOS)?\/(\d{1,3})\b/],
    ["opera", /\bOPR\/(\d{1,3})\b/],
    ["samsung", /\bSamsungBrowser\/(\d{1,3})\b/],
    ["firefox", /\b(?:Firefox|FxiOS)\/(\d{1,3})\b/],
    ["chrome", /\b(?:Chrome|CriOS)\/(\d{1,3})\b/],
    ["safari", /\bVersion\/(\d{1,3})\b.*\bSafari\//],
  ];
  for (const [familia, patron] of familias) {
    const m = patron.exec(ua);
    if (m) return `${familia} ${m[1] ?? "0"} ${sistema}`;
  }
  return `otro 0 ${sistema}`;
}
const FORMA_DEL_APARATO = new RegExp(`^(?:${NAVEGADORES.join("|")}) \\d{1,3} (?:${SISTEMAS.join("|")})$`);

/** Con qué y cuántos: `chrome 143 android es 1` es el aparato, el idioma y si había conexión. `mas` junta lo que no entró. */
export type Con = Record<string, number>;
const FORMA_DEL_CON = /^(.+) (?:es|en) [01]$/;
export function esCon(clave: string): boolean {
  if (clave === "mas") return true;
  const m = FORMA_DEL_CON.exec(clave);
  return !!m?.[1] && FORMA_DEL_APARATO.test(m[1]);
}

/** Un renglón de lo guardado: los iguales de un día, con cuántos y con qué. */
export interface FilaDeError extends Omit<Aviso, "l" | "o"> {
  dia: string;
  n: number;
  con: Con;
}
/** Cuántos avisos de un código hubo en una hora (UTC), sin nada más: dice si pasó durante el evento o antes. */
export interface HoraDeError {
  dia: string;
  h: number;
  c: Codigo;
  n: number;
}
/** Lo que contesta `GET /v1/errores`. `cortes`: cuántos avisos no entraron y por qué tope. */
export interface Listado {
  filas: FilaDeError[];
  horas: HoraDeError[];
  cortes: { dia: string; motivo: string; n: number }[];
}

const DIA = /^\d{4}-\d{2}-\d{2}$/;
const entero = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x) && x >= 0;
export const MOTIVOS_DE_CORTE = ["conexion", "grupo", "codigo", "total"] as const;

/**
 * Lo leído del servicio, vuelto a validar campo por campo. Lo usan el vigilante y el guion antes de escribir nada en un
 * correo o en una pantalla: lo que no está en las listas no pasa, aunque venga del servicio.
 */
export function leerListado(x: unknown): Listado | null {
  if (typeof x !== "object" || x === null) return null;
  const o = x as Record<string, unknown>;
  if (!Array.isArray(o.filas) || !Array.isArray(o.horas) || !Array.isArray(o.cortes)) return null;
  const filas: FilaDeError[] = [];
  for (const f of o.filas as Record<string, unknown>[]) {
    if (typeof f !== "object" || f === null) continue;
    const v = validarAviso({ c: f.c, p: f.p, s: f.s, v: f.v, l: "es", m: f.m, o: "1", t: f.t, k: f.k, u: f.u });
    if (!v.ok || typeof f.dia !== "string" || !DIA.test(f.dia) || !entero(f.n)) continue;
    const con: Con = {};
    if (typeof f.con === "object" && f.con !== null) for (const [k, n] of Object.entries(f.con)) if (esCon(k) && entero(n)) con[k] = n;
    const { c, p, s, v: version, m, t, k, u } = v.aviso;
    filas.push({ dia: f.dia, c, p, s, v: version, m, t, k, u, n: f.n, con });
  }
  const horas = (o.horas as Record<string, unknown>[]).flatMap((h): HoraDeError[] =>
    h && typeof h.dia === "string" && DIA.test(h.dia) && entero(h.h) && h.h < 24 && esCodigo(h.c) && entero(h.n) ? [{ dia: h.dia, h: h.h, c: h.c, n: h.n }] : [],
  );
  const cortes = (o.cortes as Record<string, unknown>[]).flatMap((c) =>
    c && typeof c.dia === "string" && DIA.test(c.dia) && typeof c.motivo === "string" && (MOTIVOS_DE_CORTE as readonly string[]).includes(c.motivo) && entero(c.n) ? [{ dia: c.dia, motivo: c.motivo, n: c.n }] : [],
  );
  return { filas, horas, cortes };
}

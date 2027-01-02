/**
 * El contrato entre el sitio y el portero para las rutas de la llave (`/v1/llave/*`): los tipos de cada ruta, los
 * validadores escritos a mano y la tabla ERRORES. Es la fuente única: lo importan el sitio, el portero
 * (`workers/patrocinio/src/llave/`) y el portero de mentira de las pruebas (`scripts/lib/portero-falso.mjs`).
 *
 * Solo funciones puras: sin red, sin DOM y sin estado. Los validadores son estrictos a propósito: un campo de más, un
 * tipo distinto o un formato mal escrito no pasa. Un error nunca devuelve lo que se recibió, solo un texto fijo.
 *
 * Formatos (los del contrato): base64url sin relleno para la credencial, la llave y los datos de WebAuthn; base64
 * estándar para el XDR; los hashes en hex minúscula; las horas en milisegundos desde 1970; el nonce como texto decimal
 * del entero de 64 bits con signo; el número de un sorteo como texto decimal.
 */
import { StrKey } from "@stellar/stellar-sdk/base";

/** Todas las rutas de la llave cuelgan de acá. */
export const PREFIJO_RUTAS = "/v1/llave/";
/** Lo más que se acepta de cuerpo, en bytes (400 `cuerpo`). */
export const MAX_CUERPO = 8 * 1024;
/** La sesión propia del portero empieza así. Lo que no empiece así se rechaza sin parsear. */
export const PREFIJO_SESION = "tk1.";
/** El largo más grande de una credencial que acepta crear (más largo: 400 `no-permitida` `credencial-larga`). */
export const MAX_CREDENCIAL_BYTES = 191;
/** La llave pública de la passkey: P-256 sin comprimir, 65 bytes que empiezan con 04. */
export const LARGO_LLAVE = 65;
/** El desafío que emite el portero: 32 bytes al azar. */
export const LARGO_DESAFIO = 32;

// ---------- formatos ----------

const ALFABETO_B64URL = /^[A-Za-z0-9_-]*$/;
const B64_ESTANDAR = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

/** Bytes a base64url sin relleno. */
export function aBase64url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * Base64url sin relleno a bytes, o null. Estricto: solo el alfabeto de base64url, sin relleno y en su única forma
 * canónica (los bits que sobran del último carácter en cero), así un mismo dato no viaja escrito de dos maneras.
 */
export function deBase64url(s: unknown): Uint8Array | null {
  if (typeof s !== "string" || !ALFABETO_B64URL.test(s) || s.length % 4 === 1) return null;
  let bin: string;
  try {
    bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4));
  } catch {
    return null;
  }
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return aBase64url(bytes) === s ? bytes : null;
}

/** Texto en base64url canónico que decodifica a entre `min` y `max` bytes. */
export function esBase64url(s: unknown, min = 1, max = MAX_CUERPO): s is string {
  const b = deBase64url(s);
  return b !== null && b.length >= min && b.length <= max;
}

/** Texto en base64 estándar, con relleno y canónico, de entre `min` y `max` bytes decodificados. Es como viaja el XDR. */
export function esBase64(s: unknown, min = 1, max = MAX_CUERPO): s is string {
  if (typeof s !== "string" || s.length === 0 || !B64_ESTANDAR.test(s)) return false;
  let bin: string;
  try {
    bin = atob(s);
  } catch {
    return false;
  }
  // Canónico: escrito de nuevo da el mismo texto (sin bits de sobra en el último carácter).
  return bin.length >= min && bin.length <= max && btoa(bin) === s;
}

/** Un hash de 32 bytes en hex minúscula. */
export const esHash = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f]{64}$/.test(s);

const MIN_I64 = -(2n ** 63n);
const MAX_I64 = 2n ** 63n - 1n;
/** El nonce de una entrada: texto decimal de un entero de 64 bits con signo, sin ceros a la izquierda ni `-0`. */
export function esNonce(s: unknown): s is string {
  if (typeof s !== "string" || !/^(0|-?[1-9]\d{0,18})$/.test(s)) return false;
  const n = BigInt(s);
  return n >= MIN_I64 && n <= MAX_I64;
}

/** El número de un sorteo del contrato (u64): texto decimal sin ceros a la izquierda. */
export function esNumeroDeSorteo(s: unknown): s is string {
  return typeof s === "string" && /^(0|[1-9]\d{0,19})$/.test(s) && BigInt(s) < 2n ** 64n;
}

/** Un entero entre `min` y `max`. */
export const esEntero = (n: unknown, min: number, max: number): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= min && n <= max;

/** Un instante en milisegundos desde 1970 (o una cantidad de milisegundos): entero y no negativo. */
export const esInstante = (n: unknown): n is number => esEntero(n, 0, Number.MAX_SAFE_INTEGER);

/** Una cuenta de contrato (C…) con su suma de control. */
export const esCuentaC = (s: unknown): s is string => typeof s === "string" && StrKey.isValidContract(s);

const SESION = /^tk1\.[A-Za-z0-9_-]{1,2048}\.[A-Za-z0-9_-]{43}$/;
/** Una sesión propia del portero, `tk1.{carga}.{mac}`, por su forma. Si es buena la decide el portero con su secreto. */
export function esSesion(s: unknown): s is string {
  return typeof s === "string" && s.startsWith(PREFIJO_SESION) && SESION.test(s);
}

/**
 * La sesión de una cabecera `Authorization`, o null si no tiene la forma. Lo que no empiece con `Bearer tk1.` se rechaza
 * sin mirar más: un token del proveedor nunca se parsea acá.
 */
export function sesionDeCabecera(cabecera: string | null | undefined): string | null {
  if (typeof cabecera !== "string" || !cabecera.startsWith(`Bearer ${PREFIJO_SESION}`)) return null;
  const sesion = cabecera.slice("Bearer ".length);
  return esSesion(sesion) ? sesion : null;
}

/**
 * Un token del proveedor de cuentas por su forma (la de `formaDeToken` del portero): de 20 a 4.096 letras, números, `-`, `_` y
 * `.`. Nunca una sesión propia: esa no sale hacia el proveedor.
 */
const esTokenDelProveedor = (s: unknown): s is string => typeof s === "string" && s.length >= 20 && s.length <= 4096 && /^[A-Za-z0-9\-_.]+$/.test(s) && !s.startsWith(PREFIJO_SESION);

/** Una dirección G de Stellar. */
const esCuentaG = (s: unknown): s is string => typeof s === "string" && StrKey.isValidEd25519PublicKey(s);

/** Un token de Google por su forma: un JWS compacto (tres partes en base64url). Lo que vale lo decide el verificador. */
export const esToken = (s: unknown): s is string => typeof s === "string" && s.length <= 4096 && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(s);

// ---------- tipos ----------

export type Proposito = "entrar" | "crear" | "perdida";
export const PROPOSITOS: readonly Proposito[] = ["entrar", "crear", "perdida"];
export type Etiqueta = "celular" | "compu";
export const ETIQUETAS: readonly Etiqueta[] = ["celular", "compu"];
/** En qué está una llave (una fila de `cuentas_llave`). */
export type EstadoLlave = "creando" | "activa" | "perdida" | "alterada" | "rechazada";
export const ESTADOS_LLAVE: readonly EstadoLlave[] = ["creando", "activa", "perdida", "alterada", "rechazada"];
/** `cerrado` (8-dic): el regalo de bienvenida cerrado a propósito, con la misma regla que el del proveedor. */
export type EstadoRegalo = "disponible" | "dado" | "otro-camino" | "freno" | "cerrado";
export const ESTADOS_REGALO: readonly EstadoRegalo[] = ["disponible", "dado", "otro-camino", "freno", "cerrado"];
/** En qué está un sello pedido con la llave, como lo ve el sitio (ruta 9). `ajeno-por-ver` se ve como `ajeno`. */
export type EstadoSello = "no-recibido" | "reservado" | "enviado" | "ok" | "fallo" | "devuelto" | "ajeno";
export const ESTADOS_SELLO: readonly EstadoSello[] = ["no-recibido", "reservado", "enviado", "ok", "fallo", "devuelto", "ajeno"];
/** Lo que puede contestar un pedido de sellar repetido (ruta 8): el estado que tenga, salvo `no-recibido`. */
export type EstadoSelloRepetido = Exclude<EstadoSello, "no-recibido">;
/** Una intención viva: la de un sello que no se puede pedir otra vez (409 `en-curso`). */
export type EstadoVivo = "reservado" | "enviado" | "ok" | "ajeno";
export const ESTADOS_VIVOS: readonly EstadoVivo[] = ["reservado", "enviado", "ok", "ajeno"];

export type RutaLlave = "desafio" | "entrar" | "estado" | "regalo" | "crear" | "perdida" | "cerrar-sesiones" | "sellar" | "sello" | "unir" | "cupon" | "orden" | "pago" | "comprado" | "permiso";

export interface PedidoDesafio {
  proposito: Proposito;
}
export interface PedidoEntrar {
  token: string;
}
/** El cuerpo `{}` de regalo y de cerrar sesiones. */
export type PedidoVacio = Record<string, never>;
/**
 * Crear (ruta 5). Es idempotente por el par `credentialId` y `publicKey` de la misma persona: si ya hay fila, contesta su
 * estado con una sesión nueva, sin gastar desafío, cupo ni bolsa. Esa mirada verifica el token entero (firma, emisor,
 * audiencia, iat de hasta 300 s y que el nonce sea un desafío de propósito `crear` emitido por el portero) y lo único que no
 * exige es que el desafío esté sin usar. Otra persona con el mismo par: 409 `de-otra-persona`. La misma credencial con otra
 * llave es otra fila y otra cuenta (la sal de la creación lleva las dos), así que conocer la credencial de alguien no le
 * ocupa su cuenta.
 */
export interface PedidoCrear {
  /**
   * El token de Google con su desafío de `crear`. Puede faltar si en la cabecera va la sesión propia emitida hace menos de 180 s
   * (18-dic): la ventana se cuenta desde la última confirmación con Google. El portero lo mira; la forma no.
   */
  token?: string;
  credentialId: string;
  publicKey: string;
  clientDataJSON: string;
  authenticatorData: string;
  etiqueta: Etiqueta;
}
export interface PedidoPerdida {
  token: string;
  cuenta: string;
}
export interface PedidoSellar {
  cuenta: string;
  /** XDR en base64 de la HostFunction `seal`. */
  func: string;
  /** XDR en base64 de la SorobanAuthorizationEntry ya firmada. */
  auth: string;
  /** El evento de empresa de esa lista: se paga con el permiso de ese evento y no gasta nada de la persona. */
  evento?: string;
}
/**
 * Abrir o renovar el permiso por horas (issue 850, ruta 15): la llamada a la cuenta (`llamadaDelPermiso` de `permiso.ts`) y su
 * entrada firmada con la passkey. Un sello firmado con ese permiso va por la ruta de siempre (8), con la sesión en la cabecera.
 */
export interface PedidoPermiso {
  cuenta: string;
  func: string;
  auth: string;
}
/**
 * Unir (18-dic): la cuenta de antes, la del proveedor de cuentas, con la persona de la sesión propia (en la cabecera). `pollar` es
 * el token del proveedor, que el portero le pregunta a él. La sesión propia nunca va en este campo.
 */
export interface PedidoUnir {
  pollar: string;
}
/**
 * Lo comprado y el cupón con la llave (rutas 11 a 13, con la sesión): lo que dan es de la persona de la sesión, nunca de una
 * cuenta que diga el navegador. El cupón va como lo escribió la persona (el portero lo normaliza), el producto con su cantidad
 * si es el de por unidad, y la orden por su id.
 */
export interface PedidoCupon {
  cupon: string;
}
export interface PedidoOrden {
  producto: string;
  cantidad?: number;
}
export interface PedidoPago {
  orden: string;
}
/** La consulta de `GET /v1/llave/sello?cuenta=C&nonce=N`. */
export interface ConsultaSello {
  cuenta: string;
  nonce: string;
}

/** Lo que trae cada ruta, ya validado. `estado` no trae nada: es un GET con sesión. */
export interface PedidosDe {
  desafio: PedidoDesafio;
  entrar: PedidoEntrar;
  estado: null;
  regalo: PedidoVacio;
  crear: PedidoCrear;
  perdida: PedidoPerdida;
  "cerrar-sesiones": PedidoVacio;
  sellar: PedidoSellar;
  sello: ConsultaSello;
  unir: PedidoUnir;
  cupon: PedidoCupon;
  orden: PedidoOrden;
  pago: PedidoPago;
  comprado: null;
  permiso: PedidoPermiso;
}

/** El nacimiento de una cuenta: el hash del sobre que entró (el de fuera), el de la interna, el ledger y ese sobre en base64. */
export interface Nacimiento {
  hash: string;
  hashInterno: string;
  ledger: number;
  sobre: string;
}
export interface LlaveDeEstado {
  credentialId: string;
  cuenta: string;
  publicKey: string;
  rpId: string;
  estado: EstadoLlave;
  etiqueta: Etiqueta | null;
  creada: number;
  /** `null` mientras se crea (y en una rechazada); con la cuenta activa, siempre. */
  nacimiento: Nacimiento | null;
}
export interface RespuestaDesafio {
  desafio: string;
  vence: number;
}
export interface RespuestaSesion {
  sesion: string;
  vence: number;
  /**
   * De quién es la cuenta (32 bytes en hex), solo si ese Google se unió a la cuenta de un correo (`contrato-correo.ts`): no es el que
   * sale del token de Google, y sin él el aparato la tomaría por otra persona.
   */
  sujeto?: string;
}
export interface RespuestaEstado {
  llaves: LlaveDeEstado[];
  sorteos: { quedan: number; venceProximo: number | null };
  cupoMes: { sellos: number; max: number; liberaEn: number };
  /** `renovacion`, solo con el gratis por mes: lo que le toca a la persona es el de un mes siguiente al primero. */
  regalo: { estado: EstadoRegalo; renovacion?: true };
  topes: { activas: number; maxActivas: number; puedeCrear: boolean; proximaEn: number | null };
  /** Solo con el gratis por mes: el mes del portero (`AAAA-MM`) y cuántos ms faltan para que cambie, como `/v1/alta/estado`. */
  gratisMes?: { mes: string; faltaMs: number };
  /**
   * Las cuentas de antes (18-dic): las direcciones G de las cuentas del proveedor unidas a la persona, sin repetir, y si el libro
   * tiene alguna más de su correo sin unir. Opcional: el portero lo manda solo si hay algo que decir.
   */
  antes?: { cuentas: string[]; porUnir: boolean };
  /**
   * El evento entero cuenta como uno: el de hoy y lo que gasta el sello que sigue. Solo a quien lo pide con `?evento=1` en la
   * dirección, porque un sitio de antes no acepta un campo que no conoce. Lo lee `leerEvento` (`src/evento-cuenta.ts`).
   */
  evento?: unknown;
}
export type RespuestaRegalo = { dado: true; sorteos: number; vence: number } | { dado: false; motivo: "ya" | "otro-camino" | "cerrado" };
/**
 * Crear contesta también con una sesión nueva (`sesion`, `vence`): así la primera creación sigue un 202 con la ruta 3 sin
 * pedir otra entrada con Google. La mirada idempotente (el par ya tiene fila) la da solo al mismo pedido repetido (el desafío
 * de esa creación y ningún corte de sesiones desde entonces). A cualquier otro le contesta el estado sin sesión: las dos claves
 * van juntas o no va ninguna. Con la sesión, `sujeto` si ese Google se unió a la cuenta de un correo, como en `RespuestaSesion`.
 */
export type RespuestaCrear =
  | { estado: "activa"; credentialId: string; cuenta: string; publicKey: string; nacimiento: Nacimiento; sesion?: string; vence?: number; sujeto?: string }
  | { estado: "creando"; credentialId: string; cuenta: string; reintentarEn: number; sesion?: string; vence?: number; sujeto?: string };
export interface RespuestaPerdida {
  estado: "perdida";
  sesion: string;
  vence: number;
  /** Como en `RespuestaSesion`. */
  sujeto?: string;
}
export type RespuestaVacia = Record<string, never>;
/** Unir: las cuentas de antes de la persona después de unir, como `antes.cuentas` del estado. */
export interface RespuestaUnir {
  cuentas: string[];
}
export interface RespuestaSellar {
  estado: EstadoSelloRepetido;
  /** El hash de la interna: el que el sitio sigue en el RPC. */
  hash: string;
  nonce: string;
  sorteo?: string;
}
export interface RespuestaSello {
  estado: EstadoSello;
  hash?: string;
  sorteo?: string;
  venceLedger?: number;
}
/** Los sorteos oficiales de la persona después de un cupón o un pago: cuántos quedan y el próximo vencimiento (en ms). */
export interface SorteosDeLaPersona {
  quedan: number;
  proximoVence: { fecha: number; cuantos: number } | null;
}
export interface RespuestaCupon {
  /** El mismo cupón otra vez, por la misma persona: no gastó otro uso. */
  repetido: boolean;
  sorteosSumados: number;
  sorteos: SorteosDeLaPersona;
}
/** La orden de pago, como la de `/v1/alta/orden`: a qué cuenta pagar, cuánto, con qué nota y hasta cuándo vale. */
export interface OrdenDeLaPersona {
  id: string;
  producto: string;
  usdc: string;
  sorteos: number;
  destino: string;
  nota: string;
  memoId: string;
  enlace: string;
  vence: number;
}
export interface RespuestaOrden {
  orden: OrdenDeLaPersona;
}
export type RespuestaPago = { pagada: true; sorteos: SorteosDeLaPersona } | { pagada: false; recibido: string; total: string; minimo: string; sorteosDados?: number };
/**
 * Lo que este portero atiende hoy con la llave (ruta 14, sin sesión ni nada de nadie): `cupon`, si canjea un cupón, y `venta`, si
 * crea una orden nueva y lee su pago. Los dos en `false` con lo que falta en la configuración, con la llave o las altas en pausa,
 * y `venta` también con la venta pausada o fuera del piloto. El sitio ofrece solo lo que dice `true`.
 */
export interface RespuestaComprado {
  cupon: boolean;
  venta: boolean;
  /**
   * 18-dic (#570), opcional: el portero junta en una sola bolsa los sorteos de la persona y los de sus cuentas de antes unidas, y
   * los usa desde los dos caminos. Solo con `true` el sitio ofrece la llave también a quien ya usa su cuenta del proveedor. Un
   * portero de antes no lo manda.
   */
  bolsa?: boolean;
  /** Este portero atiende el permiso por horas. Solo a quien lo pregunta con `?permiso=1`: un sitio de antes no acepta un campo que no conoce. */
  permiso?: true;
  /** Con `permiso`: hoy no queda lugar en su bolsa para abrir ni renovar otro. Los que ya están siguen sellando. */
  permisoSinLugar?: true;
}
/** El permiso: ya está en la cuenta (`abierto`) o la red lo tomó y todavía no entró (`enviado`). El sitio lo lee en la cuenta. */
export interface RespuestaPermiso {
  estado: "abierto" | "enviado";
  /** El hash de la interna, si hizo falta mandar una. */
  hash?: string;
}

/** Lo que contesta cada ruta cuando sale bien (200, y 202 en crear). */
export interface RespuestasDe {
  desafio: RespuestaDesafio;
  entrar: RespuestaSesion;
  estado: RespuestaEstado;
  regalo: RespuestaRegalo;
  crear: RespuestaCrear;
  perdida: RespuestaPerdida;
  "cerrar-sesiones": RespuestaVacia;
  sellar: RespuestaSellar;
  sello: RespuestaSello;
  unir: RespuestaUnir;
  cupon: RespuestaCupon;
  orden: RespuestaOrden;
  pago: RespuestaPago;
  comprado: RespuestaComprado;
  permiso: RespuestaPermiso;
}

// ---------- la tabla de errores ----------

/** Qué se le ofrece a la persona después del error. */
export type Salida = "reintentar" | "otra-forma" | "esperar" | "entrar" | "preparar" | "ayuda";
export const SALIDAS: readonly Salida[] = ["reintentar", "otra-forma", "esperar", "entrar", "preparar", "ayuda"];

export interface FilaDeError {
  /** El estado HTTP con que sale este motivo, en toda ruta. */
  estado: number;
  /** Si el MISMO pedido (el mismo cuerpo) se puede repetir solo, sin otro toque de la persona. */
  reintentable: boolean;
  /**
   * Si la transacción pudo haber salido: el sitio trata el pedido como incierto y pregunta antes de ofrecer nada. En `red`
   * lo decide el detalle (`sin-saber`), ver `pudoSalir`.
   */
  pudoSalir: boolean;
  salida: Salida;
}

/**
 * Por motivo: estado HTTP, si se repite solo, si la transacción pudo haber salido y qué se ofrece. Un motivo sale siempre
 * con el mismo estado, en cualquier ruta. `interno` no lo nombra el contrato de rutas: es lo que contesta el portero ante una
 * falla que no esperaba, como hace en las demás rutas, y el despacho convierte en él cualquier excepción, también una que
 * llegue después de mandar. Por eso en crear y en sellar cuenta como que la transacción PUDO haber salido (`pudoSalir`): el
 * sitio pregunta el estado (ruta 3 o ruta 9) antes de repetir nada. En las rutas que no mandan nada a la red, repetirlo no
 * duplica nada.
 */
export const ERRORES = {
  // Comunes a todas las rutas.
  cuerpo: { estado: 400, reintentable: false, pudoSalir: false, salida: "ayuda" },
  forma: { estado: 400, reintentable: false, pudoSalir: false, salida: "ayuda" },
  /** Ruta que no existe o llave apagada: lo mismo que contesta hoy el portero. */
  "no-existe": { estado: 404, reintentable: false, pudoSalir: false, salida: "otra-forma" },
  metodo: { estado: 405, reintentable: false, pudoSalir: false, salida: "ayuda" },
  origen: { estado: 403, reintentable: false, pudoSalir: false, salida: "ayuda" },
  ip: { estado: 429, reintentable: true, pudoSalir: false, salida: "esperar" },
  apagado: { estado: 503, reintentable: false, pudoSalir: false, salida: "otra-forma" },
  interno: { estado: 500, reintentable: true, pudoSalir: true, salida: "reintentar" },
  // Identidad y sesión.
  token: { estado: 401, reintentable: false, pudoSalir: false, salida: "entrar" },
  bloqueada: { estado: 403, reintentable: false, pudoSalir: false, salida: "ayuda" },
  google: { estado: 503, reintentable: true, pudoSalir: false, salida: "reintentar" },
  sesion: { estado: 401, reintentable: false, pudoSalir: false, salida: "entrar" },
  freno: { estado: 429, reintentable: false, pudoSalir: false, salida: "esperar" },
  ajena: { estado: 403, reintentable: false, pudoSalir: false, salida: "ayuda" },
  "sin-llave": { estado: 404, reintentable: false, pudoSalir: false, salida: "ayuda" },
  /** Marcar perdida una cuenta que todavía se está creando (9-dic): la fila queda como está, se marca cuando termine. */
  creando: { estado: 409, reintentable: false, pudoSalir: false, salida: "esperar" },
  /** Ese correo ya tiene una cuenta que entra con un código: no se abre otra con Google. Se entra por `correo/entrar`, con las dos pruebas, y un aparato perdido se marca por `correo/perdida`. */
  "falta-codigo": { estado: 409, reintentable: false, pudoSalir: false, salida: "entrar" },
  // Crear.
  "no-permitida": { estado: 400, reintentable: false, pudoSalir: false, salida: "otra-forma" },
  "de-otra-persona": { estado: 409, reintentable: false, pudoSalir: false, salida: "ayuda" },
  "tope-persona": { estado: 429, reintentable: false, pudoSalir: false, salida: "otra-forma" },
  "tope-crear": { estado: 429, reintentable: false, pudoSalir: false, salida: "otra-forma" },
  bolsa: { estado: 503, reintentable: false, pudoSalir: false, salida: "otra-forma" },
  archivado: { estado: 503, reintentable: false, pudoSalir: false, salida: "otra-forma" },
  ocupado: { estado: 503, reintentable: true, pudoSalir: false, salida: "reintentar" },
  red: { estado: 502, reintentable: true, pudoSalir: false, salida: "reintentar" },
  "fallo-en-red": { estado: 502, reintentable: false, pudoSalir: false, salida: "otra-forma" },
  // Sellar.
  vencimiento: { estado: 400, reintentable: false, pudoSalir: false, salida: "reintentar" },
  firma: { estado: 400, reintentable: false, pudoSalir: false, salida: "otra-forma" },
  fallaria: { estado: 400, reintentable: false, pudoSalir: false, salida: "ayuda" },
  "sin-sorteos": { estado: 402, reintentable: false, pudoSalir: false, salida: "otra-forma" },
  "llave-desconocida": { estado: 403, reintentable: false, pudoSalir: false, salida: "otra-forma" },
  "llave-perdida": { estado: 403, reintentable: false, pudoSalir: false, salida: "otra-forma" },
  "cuenta-alterada": { estado: 409, reintentable: false, pudoSalir: false, salida: "otra-forma" },
  "firma-vieja": { estado: 409, reintentable: false, pudoSalir: false, salida: "reintentar" },
  "ronda-cerca": { estado: 409, reintentable: false, pudoSalir: false, salida: "reintentar" },
  "nonce-repetido": { estado: 409, reintentable: false, pudoSalir: false, salida: "reintentar" },
  "en-curso": { estado: 409, reintentable: false, pudoSalir: true, salida: "esperar" },
  "cupo-mes": { estado: 429, reintentable: false, pudoSalir: false, salida: "esperar" },
  /** La lista de un evento de empresa que no se paga (`RAZONES_EVENTO`). Solo si el pedido trae `evento`. */
  evento: { estado: 409, reintentable: false, pudoSalir: false, salida: "reintentar" },
  // Unir (18-dic).
  /** La cuenta del proveedor es de otro correo (o no tiene uno que leer): no se une nada. */
  "otra-cuenta": { estado: 409, reintentable: false, pudoSalir: false, salida: "ayuda" },
  /** Esa cuenta del proveedor ya está unida a otra persona. */
  "union-ocupada": { estado: 409, reintentable: false, pudoSalir: false, salida: "ayuda" },
  /** El proveedor no dio por buena la sesión (`sesion`, `otra-app`) o no contestó (`caido`). */
  pollar: { estado: 502, reintentable: false, pudoSalir: false, salida: "reintentar" },
  // El cupón, la orden y el pago (rutas 11 a 13), con los mismos estados que `/v1/alta/*`.
  "cupon-no-existe": { estado: 404, reintentable: false, pudoSalir: false, salida: "ayuda" },
  "cupon-vencido": { estado: 410, reintentable: false, pudoSalir: false, salida: "ayuda" },
  "cupon-anulado": { estado: 410, reintentable: false, pudoSalir: false, salida: "ayuda" },
  "cupon-usado": { estado: 409, reintentable: false, pudoSalir: false, salida: "ayuda" },
  "lote-usado": { estado: 409, reintentable: false, pudoSalir: false, salida: "ayuda" },
  intentos: { estado: 429, reintentable: false, pudoSalir: false, salida: "esperar" },
  producto: { estado: 400, reintentable: false, pudoSalir: false, salida: "otra-forma" },
  "venta-pausada": { estado: 503, reintentable: false, pudoSalir: false, salida: "otra-forma" },
  "fuera-del-piloto": { estado: 503, reintentable: false, pudoSalir: false, salida: "otra-forma" },
  orden: { estado: 404, reintentable: false, pudoSalir: false, salida: "ayuda" },
  "orden-cerrada": { estado: 410, reintentable: false, pudoSalir: false, salida: "otra-forma" },
} as const satisfies Record<string, FilaDeError>;

export type Motivo = keyof typeof ERRORES;
export const MOTIVOS = Object.keys(ERRORES) as Motivo[];
export const esMotivo = (s: unknown): s is Motivo => typeof s === "string" && Object.hasOwn(ERRORES, s);

/** Los errores comunes a todas las rutas. */
export const ERRORES_COMUNES = ["cuerpo", "forma", "no-existe", "metodo", "origen", "ip", "apagado", "interno"] as const satisfies readonly Motivo[];

export interface DefinicionDeRuta {
  metodo: "GET" | "POST";
  /**
   * Si pide la sesión propia del portero en `Authorization`. `opcional` (crear, 18-dic): si viene se mira su forma, y si no
   * viene, el pedido trae otra cosa que la reemplaza (el token de Google). `si-viene` (sellar, issue 850): se pasa si tiene la
   * forma y si no, como si no hubiera venido, sin rechazar nada. Solo la mira un sello firmado con el permiso por horas.
   */
  sesion: boolean | "opcional" | "si-viene";
  /** Los motivos que puede contestar, los comunes incluidos. */
  errores: readonly Motivo[];
}

/**
 * Las quince rutas, su método, si piden sesión y qué motivos contestan. Crear y marcar perdida verifican un token de Google
 * igual que entrar, así que también pueden contestar `google` (503) si no se pudieron leer las llaves de Google.
 */
export const RUTAS: Record<RutaLlave, DefinicionDeRuta> = {
  desafio: { metodo: "POST", sesion: false, errores: [...ERRORES_COMUNES] },
  entrar: { metodo: "POST", sesion: false, errores: [...ERRORES_COMUNES, "token", "bloqueada", "google", "falta-codigo"] },
  estado: { metodo: "GET", sesion: true, errores: [...ERRORES_COMUNES, "sesion"] },
  regalo: { metodo: "POST", sesion: true, errores: [...ERRORES_COMUNES, "sesion", "freno"] },
  // `sesion` (18-dic): la sesión recién hecha en lugar del token de Google, si no tiene la forma, venció, se cortó o tiene más de
  // 180 s (`vieja`).
  crear: {
    metodo: "POST",
    sesion: "opcional",
    errores: [...ERRORES_COMUNES, "sesion", "no-permitida", "token", "google", "bloqueada", "de-otra-persona", "tope-persona", "tope-crear", "bolsa", "archivado", "ocupado", "red", "fallo-en-red", "falta-codigo"],
  },
  // `bloqueada` (8-dic): una persona bloqueada no marca nada, igual que en entrar. `creando` (9-dic): solo se marca una cuenta
  // activa o alterada, y una que todavía se está creando contesta 409 sin tocar su fila.
  perdida: { metodo: "POST", sesion: false, errores: [...ERRORES_COMUNES, "token", "google", "ajena", "sin-llave", "bloqueada", "creando", "falta-codigo"] },
  "cerrar-sesiones": { metodo: "POST", sesion: true, errores: [...ERRORES_COMUNES, "sesion"] },
  sellar: {
    metodo: "POST",
    sesion: "si-viene",
    errores: [
      ...ERRORES_COMUNES,
      "no-permitida",
      "vencimiento",
      "firma",
      "fallaria",
      "sin-sorteos",
      "llave-desconocida",
      "llave-perdida",
      "cuenta-alterada",
      "firma-vieja",
      "ronda-cerca",
      "nonce-repetido",
      "en-curso",
      "cupo-mes",
      "evento",
      "bolsa",
      "ocupado",
      "archivado",
      "red",
      // 9-dic (paquete D): la persona dueña de la cuenta está bloqueada. Como en entrar, crear y perdida: no sella nada.
      "bloqueada",
      // Issue 850: un sello firmado con el permiso por horas pide además la sesión de la persona. Uno con la huella, no.
      "sesion",
    ],
  },
  sello: { metodo: "GET", sesion: false, errores: [...ERRORES_COMUNES] },
  // 18-dic: la cuenta de antes con las dos sesiones abiertas. `freno` con `que` `hora` (la persona) o `ip` (la conexión).
  unir: { metodo: "POST", sesion: true, errores: [...ERRORES_COMUNES, "sesion", "otra-cuenta", "union-ocupada", "pollar", "freno"] },
  // 18-dic (#552), rutas 11 a 13: lo comprado y el cupón con la llave, a nombre de la persona de la sesión. `apagado` con `config` si el portero
  // no tiene los cupones o los pagos, y con `pausa` si la llave o las altas están en pausa.
  cupon: { metodo: "POST", sesion: true, errores: [...ERRORES_COMUNES, "sesion", "intentos", "cupon-no-existe", "cupon-vencido", "cupon-anulado", "cupon-usado", "lote-usado"] },
  orden: { metodo: "POST", sesion: true, errores: [...ERRORES_COMUNES, "sesion", "producto", "venta-pausada", "fuera-del-piloto", "bolsa"] },
  pago: { metodo: "POST", sesion: true, errores: [...ERRORES_COMUNES, "sesion", "orden", "orden-cerrada", "red"] },
  // 18-dic (#552), ruta 14: si el cupón y la venta con la llave se atienden hoy. Sin sesión: no lee ni escribe nada de nadie.
  comprado: { metodo: "GET", sesion: false, errores: [...ERRORES_COMUNES] },
  // Issue 850, ruta 15: abrir o renovar el permiso por horas. Con el permiso apagado en el portero, 404 como una ruta que no existe.
  permiso: {
    metodo: "POST",
    sesion: true,
    errores: [
      ...ERRORES_COMUNES,
      "sesion",
      "ajena",
      "no-permitida",
      "vencimiento",
      "firma",
      "firma-vieja",
      "sin-sorteos",
      "llave-desconocida",
      "llave-perdida",
      "cuenta-alterada",
      "bloqueada",
      "tope-persona",
      "bolsa",
      "ocupado",
      "archivado",
      "red",
      "fallo-en-red",
    ],
  },
};

export const NOMBRES_DE_RUTAS = Object.keys(RUTAS) as RutaLlave[];

/** La ruta de un camino (`/v1/llave/crear`), o null si no es una de las quince. */
export function rutaDeCamino(camino: string): RutaLlave | null {
  if (!camino.startsWith(PREFIJO_RUTAS)) return null;
  const nombre = camino.slice(PREFIJO_RUTAS.length);
  return Object.hasOwn(RUTAS, nombre) ? (nombre as RutaLlave) : null;
}

// ---------- lo que acompaña a cada motivo ----------

export const RAZONES_TOKEN = ["firma", "emisor", "audiencia", "vencido", "correo-sin-verificar", "mal-formado", "viejo", "nonce"] as const;
/** `vieja` (18-dic): una sesión de más de 180 s, o ya usada, para crear: hace falta confirmar con Google otra vez. */
export const RAZONES_SESION = ["forma", "vencida", "cortada", "vieja"] as const;
/** `permiso` (issue 850): la llave con que se firmó no tiene un permiso que valga en la cuenta. */
export const RAZONES_FIRMA = ["forma", "firmante", "desafio", "origen", "rp", "banderas", "curva", "simulacion", "permiso"] as const;
/**
 * `pollar` (18-dic): unir sin el proveedor de cuentas en este portero. `config` (18-dic, #552): al portero le falta lo de los
 * cupones o de los pagos, en las rutas de lo comprado.
 */
export const DETALLES_APAGADO = ["pausa", "tablas-llave", "pollar", "config"] as const;
/** Por qué el proveedor no sirvió para unir. */
export const RAZONES_POLLAR = ["sesion", "otra-app", "caido"] as const;
/** `no-permitida` cambia de razones según la ruta. */
export const RAZONES_NO_PERMITIDA: Partial<Record<RutaLlave, readonly string[]>> = {
  crear: ["llave", "credencial-larga", "registro", "rp", "origen"],
  sellar: ["funcion", "contrato", "organizador", "argumentos", "raiz", "subllamadas", "credencial", "huella", "recursos"],
  // `regla`: el permiso que se quiere renovar no está, o esa llave ya tiene uno. `lleno`: la cuenta llegó a su tope de permisos.
  permiso: ["funcion", "raiz", "subllamadas", "credencial", "huella", "recursos", "regla", "lleno"],
};
/**
 * Por qué no se paga la lista de un evento de empresa: no hay permiso de esa persona, sus premios son otros, ya se selló, ya se pagaron
 * los intentos que no entraron, la lista no es la que cerró su sala, o la sala no contesta y está lejos de su hora.
 */
export const RAZONES_EVENTO = ["sin-permiso", "premios", "usado", "intentos", "lista", "sala"] as const;
export const TOPES_PERSONA = ["activas", "dia", "30d"] as const;
export const TOPES_CREAR = ["hora", "ip"] as const;
/** `ip`: el de una misma conexión. `mes`: el tope de personas que renuevan los gratis en un mes, entre la llave y el proveedor. */
export const FRENOS_REGALO = ["dia", "hora", "ip", "mes"] as const;
/** El detalle de `red` con que el envío pudo salir: el sitio pregunta antes de ofrecer otra cosa. */
export const SIN_SABER = "sin-saber";

type Campos = Record<string, unknown>;
const esObjeto = (x: unknown): x is Campos => typeof x === "object" && x !== null && !Array.isArray(x);
const de = <T extends string>(lista: readonly T[], x: unknown): x is T => typeof x === "string" && (lista as readonly string[]).includes(x);
/** Que el objeto traiga exactamente estas claves obligatorias y, de las opcionales, solo las de la lista. */
function soloClaves(o: Campos, obligatorias: readonly string[], opcionales: readonly string[] = []): boolean {
  const claves = Object.keys(o);
  return obligatorias.every((c) => Object.hasOwn(o, c)) && claves.every((c) => obligatorias.includes(c) || opcionales.includes(c));
}

/**
 * Los campos que acompañan a un motivo en `ruta`, sin contar `motivo`: null si están bien, o un texto fijo con el problema.
 * Cada motivo trae exactamente sus campos, ni uno más.
 */
function problemaDeCampos(ruta: RutaLlave, motivo: Motivo, o: Campos): string | null {
  const solo = (obligatorias: readonly string[], opcionales: readonly string[] = []) => (soloClaves(o, ["motivo", ...obligatorias], opcionales) ? null : "campos");
  switch (motivo) {
    case "ip":
    case "ocupado":
    case "intentos":
      return solo(["reintentarEn"]) ?? (esInstante(o.reintentarEn) ? null : "reintentarEn");
    case "apagado":
      return solo(["detalle"]) ?? (de(DETALLES_APAGADO, o.detalle) ? null : "detalle");
    case "token":
      return solo(["razon"]) ?? (de(RAZONES_TOKEN, o.razon) ? null : "razon");
    case "sesion":
      return solo(["razon"]) ?? (de(RAZONES_SESION, o.razon) ? null : "razon");
    case "evento":
      return solo(["razon"]) ?? (de(RAZONES_EVENTO, o.razon) ? null : "razon");
    case "firma":
      return solo(["razon"]) ?? (de(RAZONES_FIRMA, o.razon) ? null : "razon");
    case "pollar":
      return solo(["razon"]) ?? (de(RAZONES_POLLAR, o.razon) ? null : "razon");
    case "no-permitida":
      return solo(["razon"]) ?? (de(RAZONES_NO_PERMITIDA[ruta] ?? [], o.razon) ? null : "razon");
    case "freno":
      return solo(["que"]) ?? (de(FRENOS_REGALO, o.que) ? null : "que");
    case "tope-persona":
      return solo(["que", "liberaEn"]) ?? (!de(TOPES_PERSONA, o.que) ? "que" : esInstante(o.liberaEn) ? null : "liberaEn");
    case "tope-crear":
      return solo(["que"]) ?? (de(TOPES_CREAR, o.que) ? null : "que");
    case "archivado":
      return solo(["que"]) ?? (o.que === "compartido" ? null : "que");
    case "red": {
      // Con `sin-saber` en sellar viaja el nonce del pedido: es lo que el sitio pregunta después con la ruta 9.
      const conNonce = ruta === "sellar" && o.detalle === SIN_SABER;
      const campos = conNonce ? solo(["detalle", "nonce"]) : solo(["detalle"]);
      if (campos) return campos;
      if (typeof o.detalle !== "string" || !/^[a-z0-9-]{1,40}$/.test(o.detalle)) return "detalle";
      return conNonce && !esNonce(o.nonce) ? "nonce" : null;
    }
    case "en-curso":
      return solo(["nonce", "hash", "estado"]) ?? (!esNonce(o.nonce) ? "nonce" : !esHash(o.hash) ? "hash" : de(ESTADOS_VIVOS, o.estado) ? null : "estado");
    case "cupon-vencido":
      return solo(["vence"]) ?? (esInstante(o.vence) ? null : "vence");
    case "cupo-mes":
      return solo(["liberaEn", "max"]) ?? (!esInstante(o.liberaEn) ? "liberaEn" : esEntero(o.max, 0, 100_000) ? null : "max");
    case "sin-sorteos":
      // `regalo`: los sorteos gratis de la persona están para pedir (con el gratis por mes). Si no, no viene.
      return solo(["vencieron"], ["regalo"]) ?? (!esEntero(o.vencieron, 0, 1_000_000) ? "vencieron" : opcional(o, "regalo", (x) => x === true) ? null : "regalo");
    case "fallaria":
      // El contrato lo pide: la simulación falló con un error del contrato, y el número es lo que dice cuál.
      // El portero (paquete D) lo tiene que mandar SIEMPRE con codigoContrato: una simulación que falla sin código del
      // contrato (Auth, Budget u otro error del anfitrión) no es fallaria. Sin el código, el sitio lo lee fuera del contrato.
      return solo(["codigoContrato"]) ?? (esEntero(o.codigoContrato, 0, 9999) ? null : "codigoContrato");
    default:
      return solo([]);
  }
}

/** Un cuerpo de error de `ruta`: `{motivo, ...}` con un motivo de esa ruta y exactamente sus campos. */
export function problemaDeError(ruta: RutaLlave, estado: number, cuerpo: unknown): string | null {
  if (!esObjeto(cuerpo)) return "no-es-objeto";
  const motivo = cuerpo.motivo;
  if (!esMotivo(motivo)) return "motivo-desconocido";
  if (!RUTAS[ruta].errores.includes(motivo)) return "motivo-de-otra-ruta";
  if (ERRORES[motivo].estado !== estado) return "estado-distinto";
  return problemaDeCampos(ruta, motivo, cuerpo);
}

// ---------- lo que piden las rutas ----------

export type Validado<T> = { ok: true; valor: T } | { ok: false; problema: string };
const bien = <T>(valor: T): Validado<T> => ({ ok: true, valor });
const mal = <T>(problema: string): Validado<T> => ({ ok: false, problema });

/** `{}` y nada más. */
function vacio(c: unknown): Validado<PedidoVacio> {
  return esObjeto(c) && Object.keys(c).length === 0 ? bien({}) : mal("cuerpo-no-vacio");
}

/**
 * El cuerpo de una ruta, por su forma. Las comprobaciones que tienen su propio motivo (una credencial de más de 191 bytes,
 * una llave que no es un punto P-256, un XDR que no es un `seal`) no son de forma: pasan acá y las contesta la ruta con
 * `no-permitida`.
 */
export function validarPedido<R extends RutaLlave>(ruta: R, cuerpo: unknown): Validado<PedidosDe[R]> {
  const r = validarPedidoSinTipo(ruta, cuerpo);
  return r as Validado<PedidosDe[R]>;
}

function validarPedidoSinTipo(ruta: RutaLlave, c: unknown): Validado<unknown> {
  switch (ruta) {
    case "desafio":
      return esObjeto(c) && soloClaves(c, ["proposito"]) && de(PROPOSITOS, c.proposito) ? bien({ proposito: c.proposito }) : mal("proposito");
    case "entrar":
      return esObjeto(c) && soloClaves(c, ["token"]) && esToken(c.token) ? bien({ token: c.token }) : mal("token");
    case "regalo":
    case "cerrar-sesiones":
      return vacio(c);
    case "crear": {
      if (!esObjeto(c) || !soloClaves(c, ["credentialId", "publicKey", "clientDataJSON", "authenticatorData", "etiqueta"], ["token"])) return mal("campos");
      if (Object.hasOwn(c, "token") && !esToken(c.token)) return mal("token");
      // La credencial hasta 1023 bytes, el tope de WebAuthn: la de 192 a 1023 es `no-permitida` `credencial-larga`, no de forma.
      if (!esBase64url(c.credentialId, 1, 1023)) return mal("credentialId");
      if (!esBase64url(c.publicKey, 1, 1024)) return mal("publicKey");
      if (!esBase64url(c.clientDataJSON, 1, 4096)) return mal("clientDataJSON");
      if (!esBase64url(c.authenticatorData, 37, 4096)) return mal("authenticatorData");
      if (!de(ETIQUETAS, c.etiqueta)) return mal("etiqueta");
      return bien({ ...(Object.hasOwn(c, "token") ? { token: c.token } : {}), credentialId: c.credentialId, publicKey: c.publicKey, clientDataJSON: c.clientDataJSON, authenticatorData: c.authenticatorData, etiqueta: c.etiqueta });
    }
    case "perdida":
      if (!esObjeto(c) || !soloClaves(c, ["token", "cuenta"])) return mal("campos");
      if (!esToken(c.token)) return mal("token");
      return esCuentaC(c.cuenta) ? bien({ token: c.token, cuenta: c.cuenta }) : mal("cuenta");
    case "sellar":
    case "permiso":
      if (!esObjeto(c) || !soloClaves(c, ["cuenta", "func", "auth"], ruta === "sellar" ? ["evento"] : [])) return mal("campos");
      if (!esCuentaC(c.cuenta)) return mal("cuenta");
      if (!esBase64(c.func, 1, MAX_CUERPO)) return mal("func");
      if (c.evento !== undefined && !(typeof c.evento === "string" && /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(c.evento))) return mal("evento");
      return esBase64(c.auth, 1, MAX_CUERPO) ? bien({ cuenta: c.cuenta, func: c.func, auth: c.auth, ...(c.evento === undefined ? {} : { evento: c.evento }) }) : mal("auth");
    case "estado":
    case "comprado":
      return c === null ? bien(null) : mal("sin-cuerpo");
    case "unir":
      return esObjeto(c) && soloClaves(c, ["pollar"]) && esTokenDelProveedor(c.pollar) ? bien({ pollar: c.pollar }) : mal("pollar");
    case "sello":
      return validarConsultaSello(c);
    case "cupon":
      // Como lo escribió la persona: el portero lo normaliza, y uno que no es un cupón es `forma` con su intento fallido.
      return esObjeto(c) && soloClaves(c, ["cupon"]) && typeof c.cupon === "string" && c.cupon.length >= 1 && c.cupon.length <= 200 ? bien({ cupon: c.cupon }) : mal("cupon");
    case "orden": {
      if (!esObjeto(c) || !soloClaves(c, ["producto"], ["cantidad"]) || typeof c.producto !== "string" || !/^[a-z0-9]{1,20}$/.test(c.producto)) return mal("producto");
      if (!Object.hasOwn(c, "cantidad")) return bien({ producto: c.producto });
      return esEntero(c.cantidad, 1, 1000) ? bien({ producto: c.producto, cantidad: c.cantidad }) : mal("cantidad");
    }
    case "pago":
      return esObjeto(c) && soloClaves(c, ["orden"]) && typeof c.orden === "string" && c.orden.length >= 1 && c.orden.length <= 40 ? bien({ orden: c.orden }) : mal("orden");
  }
}

/** La consulta de la ruta 9, de un objeto o de `URLSearchParams`: `cuenta` (C) y `nonce`, y nada más. */
export function validarConsultaSello(c: unknown): Validado<ConsultaSello> {
  const o: Campos | null = c instanceof URLSearchParams ? objetoDeConsulta(c) : esObjeto(c) ? c : null;
  if (!o || !soloClaves(o, ["cuenta", "nonce"])) return mal("campos");
  if (!esCuentaC(o.cuenta)) return mal("cuenta");
  return esNonce(o.nonce) ? bien({ cuenta: o.cuenta, nonce: o.nonce }) : mal("nonce");
}

/**
 * La consulta como objeto, o null si trae una clave repetida (`?nonce=1&nonce=2` no se elige a medias). El objeto no tiene
 * prototipo: así `__proto__` queda como una clave más y la regla de las claves de más la ve.
 */
function objetoDeConsulta(p: URLSearchParams): Campos | null {
  const o: Campos = Object.create(null) as Campos;
  let repetida = false;
  p.forEach((valor, clave) => {
    if (Object.hasOwn(o, clave)) repetida = true;
    o[clave] = valor;
  });
  return repetida ? null : o;
}

// ---------- lo que contestan las rutas ----------

function problemaDeNacimiento(n: unknown): string | null {
  if (!esObjeto(n) || !soloClaves(n, ["hash", "hashInterno", "ledger", "sobre"])) return "nacimiento";
  if (!esHash(n.hash) || !esHash(n.hashInterno)) return "nacimiento-hash";
  if (!esEntero(n.ledger, 1, 0xffffffff)) return "nacimiento-ledger";
  return esBase64(n.sobre, 1, 64 * 1024) ? null : "nacimiento-sobre";
}

function problemaDeLlave(l: unknown): string | null {
  if (!esObjeto(l) || !soloClaves(l, ["credentialId", "cuenta", "publicKey", "rpId", "estado", "etiqueta", "creada", "nacimiento"])) return "llave";
  if (!esBase64url(l.credentialId, 1, MAX_CREDENCIAL_BYTES)) return "llave-credencial";
  if (!esCuentaC(l.cuenta)) return "llave-cuenta";
  if (!esBase64url(l.publicKey, LARGO_LLAVE, LARGO_LLAVE)) return "llave-publica";
  if (typeof l.rpId !== "string" || !/^[a-z0-9.-]{1,253}$/.test(l.rpId)) return "llave-rp";
  if (!de(ESTADOS_LLAVE, l.estado)) return "llave-estado";
  if (l.etiqueta !== null && !de(ETIQUETAS, l.etiqueta)) return "llave-etiqueta";
  if (!esInstante(l.creada)) return "llave-creada";
  // Mientras se crea no hay nacimiento, y una activa siempre lo tiene.
  if (l.estado === "creando" || l.estado === "rechazada") return l.nacimiento === null ? null : "llave-nacimiento";
  if (l.estado === "activa") return l.nacimiento === null ? "llave-nacimiento" : problemaDeNacimiento(l.nacimiento);
  return l.nacimiento === null ? null : problemaDeNacimiento(l.nacimiento);
}

/** El mes del gratis por mes: `AAAA-MM` y lo que falta para que el portero cambie de mes, nunca más que un mes y un día. */
const esMesDelGratis = (x: unknown): boolean =>
  esObjeto(x) && soloClaves(x, ["mes", "faltaMs"]) && typeof x.mes === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(x.mes) && esEntero(x.faltaMs, 0, 32 * 86_400_000);

const opcional = (o: Campos, c: string, f: (x: unknown) => boolean): boolean => !Object.hasOwn(o, c) || f(o[c]);

/** Un monto como lo escribe el portero (`usdcTexto`): con punto y hasta 7 decimales. */
const esMonto = (x: unknown): x is string => typeof x === "string" && /^\d{1,15}(?:\.\d{1,7})?$/.test(x);

/** Los sorteos de la persona después de un cupón o un pago: cuántos quedan y, si hay, el próximo vencimiento y cuántos vencen. */
const esSorteosDeLaPersona = (x: unknown): boolean => {
  if (!esObjeto(x) || !soloClaves(x, ["quedan", "proximoVence"]) || !esEntero(x.quedan, 0, 1_000_000)) return false;
  const p = x.proximoVence;
  return p === null || (esObjeto(p) && soloClaves(p, ["fecha", "cuantos"]) && esInstante(p.fecha) && esEntero(p.cuantos, 1, 1_000_000));
};

/**
 * La orden de pago por su forma: el id de 8 caracteres de los cupones, una cuenta G para pagar, la nota `tk:o:<id>` y su número.
 * Que el enlace cuadre con el monto, la cuenta y la nota lo mira el sitio con lo mismo que usa para `/v1/alta/orden`.
 */
const esOrdenDeLaPersona = (x: unknown): boolean => {
  if (!esObjeto(x) || !soloClaves(x, ["id", "producto", "usdc", "sorteos", "destino", "nota", "memoId", "enlace", "vence"])) return false;
  if (typeof x.id !== "string" || !/^[0-9A-HJKMNP-TV-Z]{8}$/.test(x.id) || typeof x.producto !== "string" || !/^[a-z0-9]{1,20}$/.test(x.producto)) return false;
  if (!esMonto(x.usdc) || !esEntero(x.sorteos, 1, 1000) || typeof x.destino !== "string" || !StrKey.isValidEd25519PublicKey(x.destino)) return false;
  if (x.nota !== `tk:o:${x.id}` || typeof x.memoId !== "string" || !/^\d{1,20}$/.test(x.memoId)) return false;
  return typeof x.enlace === "string" && x.enlace.length <= 1024 && esInstante(x.vence);
};
/** Las direcciones G de las cuentas de antes: sin repetir y no más de 50. */
const sonCuentasG = (x: unknown): boolean => Array.isArray(x) && x.length <= 50 && x.every(esCuentaG) && new Set(x).size === x.length;
/** El campo `antes` del estado (18-dic). */
const esAntes = (x: unknown): boolean => esObjeto(x) && soloClaves(x, ["cuentas", "porUnir"]) && sonCuentasG(x.cuentas) && typeof x.porUnir === "boolean";

function problemaDeExito(ruta: RutaLlave, estado: number, c: unknown): string | null {
  if (!esObjeto(c)) return "no-es-objeto";
  if (estado === 202 && ruta !== "crear") return "202-fuera-de-crear";
  switch (ruta) {
    case "desafio":
      return soloClaves(c, ["desafio", "vence"]) && esBase64url(c.desafio, LARGO_DESAFIO, LARGO_DESAFIO) && esInstante(c.vence) ? null : "desafio";
    case "entrar":
      return soloClaves(c, ["sesion", "vence"], ["sujeto"]) && esSesion(c.sesion) && esInstante(c.vence) && opcional(c, "sujeto", esHash) ? null : "sesion";
    case "estado": {
      if (!soloClaves(c, ["llaves", "sorteos", "cupoMes", "regalo", "topes"], ["gratisMes", "antes", "evento"]) || !Array.isArray(c.llaves)) return "estado";
      for (const l of c.llaves) {
        const p = problemaDeLlave(l);
        if (p) return p;
      }
      const s = c.sorteos;
      if (!esObjeto(s) || !soloClaves(s, ["quedan", "venceProximo"]) || !esEntero(s.quedan, 0, 1_000_000) || !(s.venceProximo === null || esInstante(s.venceProximo))) return "sorteos";
      const m = c.cupoMes;
      if (!esObjeto(m) || !soloClaves(m, ["sellos", "max", "liberaEn"]) || !esEntero(m.sellos, 0, 100_000) || !esEntero(m.max, 0, 100_000) || !esInstante(m.liberaEn)) return "cupoMes";
      const g = c.regalo;
      if (!esObjeto(g) || !soloClaves(g, ["estado"], ["renovacion"]) || !de(ESTADOS_REGALO, g.estado) || !opcional(g, "renovacion", (x) => x === true)) return "regalo";
      if (!opcional(c, "gratisMes", esMesDelGratis)) return "gratisMes";
      if (!opcional(c, "antes", esAntes)) return "antes";
      // Lo de adentro lo mira `leerEvento` (`src/evento-cuenta.ts`): uno que no se entiende vale como si no viniera, y no tira el estado.
      if (!opcional(c, "evento", esObjeto)) return "evento";
      const t = c.topes;
      if (!esObjeto(t) || !soloClaves(t, ["activas", "maxActivas", "puedeCrear", "proximaEn"])) return "topes";
      if (!esEntero(t.activas, 0, 100) || !esEntero(t.maxActivas, 0, 100) || typeof t.puedeCrear !== "boolean" || !(t.proximaEn === null || esInstante(t.proximaEn))) return "topes";
      return null;
    }
    case "regalo":
      if (c.dado === true) return soloClaves(c, ["dado", "sorteos", "vence"]) && esEntero(c.sorteos, 1, 1000) && esInstante(c.vence) ? null : "regalo";
      return c.dado === false && soloClaves(c, ["dado", "motivo"]) && (c.motivo === "ya" || c.motivo === "otro-camino" || c.motivo === "cerrado") ? null : "regalo";
    case "crear": {
      // La sesión, con sus dos claves o sin ninguna.
      const conSesion = Object.hasOwn(c, "sesion");
      if (conSesion !== Object.hasOwn(c, "vence")) return "crear-sesion";
      const sesionBien = conSesion ? esSesion(c.sesion) && esInstante(c.vence) && opcional(c, "sujeto", esHash) : !Object.hasOwn(c, "sujeto");
      const base = esBase64url(c.credentialId, 1, MAX_CREDENCIAL_BYTES) && esCuentaC(c.cuenta) && sesionBien;
      if (estado === 200) {
        if (!soloClaves(c, ["estado", "credentialId", "cuenta", "publicKey", "nacimiento"], ["sesion", "vence", "sujeto"]) || c.estado !== "activa" || !base) return "crear-activa";
        if (!esBase64url(c.publicKey, LARGO_LLAVE, LARGO_LLAVE)) return "crear-publica";
        return problemaDeNacimiento(c.nacimiento);
      }
      return soloClaves(c, ["estado", "credentialId", "cuenta", "reintentarEn"], ["sesion", "vence", "sujeto"]) && c.estado === "creando" && base && esInstante(c.reintentarEn) ? null : "crear-creando";
    }
    case "perdida":
      return soloClaves(c, ["estado", "sesion", "vence"], ["sujeto"]) && c.estado === "perdida" && esSesion(c.sesion) && esInstante(c.vence) && opcional(c, "sujeto", esHash) ? null : "perdida";
    case "cerrar-sesiones":
      return Object.keys(c).length === 0 ? null : "cerrar";
    case "unir":
      return soloClaves(c, ["cuentas"]) && sonCuentasG(c.cuentas) ? null : "unir";
    case "sellar":
      if (!soloClaves(c, ["estado", "hash", "nonce"], ["sorteo"])) return "sellar";
      if (!de(ESTADOS_SELLO, c.estado) || c.estado === "no-recibido" || !esHash(c.hash) || !esNonce(c.nonce)) return "sellar";
      if (!opcional(c, "sorteo", esNumeroDeSorteo)) return "sellar-sorteo";
      // 9-dic (paquete D): el número del sorteo viaja con `ok` y, fuera de `ok`, solo con `ajeno` (el sorteo que la entrada dejó
      // en el contrato, cuando se lo leyó), como en la ruta 9.
      return c.sorteo !== undefined && c.estado !== "ok" && c.estado !== "ajeno" ? "sellar-sorteo-sin-ok" : null;
    case "sello":
      if (!soloClaves(c, ["estado"], ["hash", "sorteo", "venceLedger"]) || !de(ESTADOS_SELLO, c.estado)) return "sello";
      if (!opcional(c, "hash", esHash) || !opcional(c, "sorteo", esNumeroDeSorteo) || !opcional(c, "venceLedger", (x) => esEntero(x, 0, 0xffffffff))) return "sello";
      // El número del sorteo viaja siempre con `ok` (un sello que quedó sin él no se puede sortear) y, fuera de `ok`, solo con
      // `ajeno`, cuando se leyó en el contrato el sorteo que dejó la entrada (paquete D, vuelta 3).
      if (c.estado === "ok" && c.sorteo === undefined) return "sello-ok-sin-sorteo";
      if (c.sorteo !== undefined && c.estado !== "ok" && c.estado !== "ajeno") return "sello-sorteo-sin-ok";
      // 9-dic (paquete D): el hash viaja solo con lo que tiene una transacción propia en la red (reservado, enviado, ok y fallo):
      // el de `ajeno` no es de ninguna y `devuelto` no entró. Y el vencimiento de la firma, solo con una fila: `no-recibido` no lo trae.
      if (c.hash !== undefined && !(["reservado", "enviado", "ok", "fallo"] as const).some((e) => e === c.estado)) return "sello-hash-sin-transaccion";
      return c.estado === "no-recibido" && c.venceLedger !== undefined ? "sello-vence-sin-fila" : null;
    case "cupon":
      return soloClaves(c, ["repetido", "sorteosSumados", "sorteos"]) && typeof c.repetido === "boolean" && esEntero(c.sorteosSumados, 0, 1_000_000) && esSorteosDeLaPersona(c.sorteos) ? null : "cupon";
    case "orden":
      return soloClaves(c, ["orden"]) && esOrdenDeLaPersona(c.orden) ? null : "orden";
    case "pago":
      if (c.pagada === true) return soloClaves(c, ["pagada", "sorteos"]) && esSorteosDeLaPersona(c.sorteos) ? null : "pago";
      if (c.pagada !== false || !soloClaves(c, ["pagada", "recibido", "total", "minimo"], ["sorteosDados"])) return "pago";
      return esMonto(c.recibido) && esMonto(c.total) && esMonto(c.minimo) && opcional(c, "sorteosDados", (x) => esEntero(x, 0, 1000)) ? null : "pago";
    case "comprado":
      return soloClaves(c, ["cupon", "venta"], ["bolsa", "permiso", "permisoSinLugar"]) && typeof c.cupon === "boolean" && typeof c.venta === "boolean" && opcional(c, "bolsa", (x) => typeof x === "boolean") && opcional(c, "permiso", (x) => x === true) && opcional(c, "permisoSinLugar", (x) => x === true && c.permiso === true)
        ? null
        : "comprado";
    case "permiso":
      return soloClaves(c, ["estado"], ["hash"]) && (c.estado === "abierto" || (c.estado === "enviado" && c.hash !== undefined)) && opcional(c, "hash", esHash) ? null : "permiso";
  }
}

/**
 * Una respuesta de `ruta` según el contrato: 200 (y 202 solo en crear) con su forma de éxito, o un error `{motivo, ...}` con
 * el estado de la tabla. null si cumple, o un texto fijo con lo que falla.
 */
export function problemaDeRespuesta(ruta: RutaLlave, estado: number, cuerpo: unknown): string | null {
  if (estado === 200 || (estado === 202 && ruta === "crear")) return problemaDeExito(ruta, estado, cuerpo);
  if (estado === 202) return "202-fuera-de-crear";
  return problemaDeError(ruta, estado, cuerpo);
}

/**
 * Si la transacción de este pedido pudo haber salido, por la respuesta. Crear: en 202, en 502 `red` con `sin-saber` y en 500
 * `interno`. Sellar: en 200, en 409 `en-curso`, en 502 `sin-saber` y en 500 `interno`. El permiso, como crear. Las demás rutas no
 * mandan nada a la red. Una respuesta que no es del contrato (un corte, un cuerpo roto) la decide quien llama: en las tres que
 * mandan, también es que pudo salir (`portero-llave.ts`).
 */
export function pudoSalir(ruta: RutaLlave, estado: number, cuerpo: unknown): boolean {
  const motivo = esObjeto(cuerpo) ? cuerpo.motivo : undefined;
  const sinSaber = estado === ERRORES.red.estado && motivo === "red" && esObjeto(cuerpo) && cuerpo.detalle === SIN_SABER;
  const interno = estado === ERRORES.interno.estado && motivo === "interno";
  if (ruta === "crear") return estado === 202 || sinSaber || interno;
  if (ruta === "permiso") return estado === 200 || sinSaber || interno;
  if (ruta === "sellar") return estado === 200 || sinSaber || (esMotivo(motivo) && ERRORES[motivo].estado === estado && ERRORES[motivo].pudoSalir);
  return false;
}

// ---------- la capa común: lo que se mira antes de cada ruta ----------

/** Un error como sale del portero. */
export interface ErrorDeRuta {
  estado: number;
  cuerpo: { motivo: Motivo } & Campos;
}
const error = (motivo: Motivo, extra: Campos = {}): ErrorDeRuta => ({ estado: ERRORES[motivo].estado, cuerpo: { motivo, ...extra } });

export interface Encabezado {
  metodo: string;
  camino: string;
  /** La cabecera `Origin`, o null. */
  origen: string | null;
  /** La cabecera `Authorization`, o null. */
  autorizacion: string | null;
  /** `Content-Length`, o null si no vino o no es un número. */
  largoDeclarado: number | null;
}

export type Revision<T> = ({ ok: true } & T) | ({ ok: false } & ErrorDeRuta);

/**
 * Lo primero que mira el portero (y su copia de mentira) en un pedido a `/v1/llave/*`, sin leer el cuerpo: que la ruta
 * exista, el método, el origen, el largo declarado y la forma de la sesión en las rutas que la piden. Con la llave apagada
 * esto no corre: el portero contesta 404 como hoy.
 */
export function revisarEncabezado(e: Encabezado, origenPermitido: (origen: string | null) => boolean): Revision<{ ruta: RutaLlave; sesion: string | null }> {
  const ruta = rutaDeCamino(e.camino);
  if (!ruta) return { ok: false, ...error("no-existe") };
  const def = RUTAS[ruta];
  if (e.metodo !== def.metodo) return { ok: false, ...error("metodo") };
  if (!origenPermitido(e.origen)) return { ok: false, ...error("origen") };
  if (def.metodo === "POST" && e.largoDeclarado !== null && e.largoDeclarado > MAX_CUERPO) return { ok: false, ...error("cuerpo") };
  if (!def.sesion) return { ok: true, ruta, sesion: null };
  // Opcional: sin la cabecera, sin sesión; con ella, que tenga la forma.
  if (def.sesion === "opcional" && e.autorizacion === null) return { ok: true, ruta, sesion: null };
  const sesion = sesionDeCabecera(e.autorizacion);
  if (def.sesion === "si-viene") return { ok: true, ruta, sesion };
  return sesion ? { ok: true, ruta, sesion } : { ok: false, ...error("sesion", { razon: "forma" }) };
}

/**
 * El cuerpo (en las rutas POST) o la consulta (en `sello`), ya leídos: el largo real, el JSON y la forma. `texto` es el cuerpo
 * tal como llegó; en las rutas GET no se mira.
 */
export function revisarCuerpo<R extends RutaLlave>(ruta: R, texto: string | null, consulta: URLSearchParams): Revision<{ pedido: PedidosDe[R] }> {
  const def = RUTAS[ruta];
  let entrada: unknown = null;
  if (def.metodo === "POST") {
    if (texto === null || new TextEncoder().encode(texto).length > MAX_CUERPO) return { ok: false, ...error("cuerpo") };
    try {
      entrada = JSON.parse(texto) as unknown;
    } catch {
      return { ok: false, ...error("cuerpo") };
    }
  } else if (ruta === "sello") {
    entrada = consulta;
  }
  const v = validarPedido(ruta, entrada);
  return v.ok ? { ok: true, pedido: v.valor } : { ok: false, ...error("forma") };
}

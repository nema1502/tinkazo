/**
 * Preparar este aparato para sellar (las pantallas P0 a P3 las arma el paquete de pantallas; esto es lo que llaman):
 *
 * 1. `prepararAparato`: registra la passkey (primera instrucción del toque de Preparar), guarda el par en el aparato
 *    (`guardarCreacion`), le pide al portero que cree la cuenta (ruta 5) y, con la cuenta nacida, la siembra en este aparato.
 *    Si el portero contesta que la está creando (202), pregunta el estado hasta 45 s. Nunca registra otra passkey para
 *    reintentar: si el aparato ya tiene una creación a medias (una recarga en el medio), sigue con ella. Una sola
 *    preparación en curso por red y RP ID: en esta pestaña siempre (un doble toque no registra dos passkeys), y entre
 *    pestañas de mejor esfuerzo, con el portero como red de seguridad (ver `prepararAparato`).
 * 2. Si la creación queda en curso o incierta (un corte, un 500, una respuesta fuera del contrato), `seguirCreacion` pregunta
 *    el estado por la ruta 3, con la sesión. Sin sesión no manda nada: pide entrar. Si el portero no tiene el par, espera una
 *    vez y recién ahí repite la ruta 5 con el MISMO par, que es idempotente por el par credencial y llave. Nunca crea otra
 *    cuenta.
 * 3. `usarLlaveExistente` (P2b): si el aparato ya tiene una passkey de la persona, un desbloqueo que se verifica en la página
 *    alcanza para sembrar su cuenta.
 *
 * Sembrar (`sembrarCuenta`) es lo último y solo con todo comprobado: el sobre de la creación (`comprobarCreacion`), la misma
 * transacción en una fuente que no es el portero (`confirmarNacimiento`) y el control en vivo (`controlEnVivo`). Si la red no
 * contesta con la cuenta ya creada, el resultado trae lo necesario para volver a comprobar (`volverAComprobar`) sin registrar
 * ni crear nada, y la creación a medias sigue guardada. Lo que reintentar no arregla (no se comprueba, prueba una
 * alteración, el portero rechaza el par o el pedido está mal formado) la olvida, para no trabar el aparato con ese par.
 *
 * Lo que se escribe en el almacén se mira: sin la creación guardada no se manda crear, y sin la cuenta escrita no está
 * lista (`otro-camino` con motivo `sin-almacen`).
 *
 * La creación guardada lleva el resumen de la cuenta de Google que la empezó (`sujeto`). Antes de seguirla se compara con
 * la de quien está usando la página: si es de otra persona (o no lo tiene), no se sigue, no se manda crear, no se borra y
 * no se pide borrar ninguna passkey (`otro-camino` con motivo `otra-cuenta`).
 *
 * Y lleva quién estaba adentro del sitio (`dueno`, `dueno.ts`): la cuenta se siembra a su nombre, y si al terminar hay otra persona
 * adentro tampoco se sigue. Una cuenta sembrada la usa solo la persona de su marca.
 */
import { hash } from "@stellar/stellar-sdk/base";
import { CODIGOS_DE_CEREMONIA, ErrorDeCeremonia, pedirDesbloqueo, registrarLlave, type CodigoDeCeremonia, type Credenciales, type DesbloqueoLeido, type RegistroDeLlave } from "./ceremonia";
import { ERRORES, aBase64url, deBase64url, type Etiqueta, type LlaveDeEstado, type Motivo, type Nacimiento, type PedidoCrear, type RAZONES_TOKEN, type Salida } from "./contrato-portero";
import { controlEnVivo } from "./control-vivo";
import { esDe, marcaPara } from "./dueno";
import {
  almacenEnUso,
  anotarHuerfana,
  anotarIdDePreparacion,
  anotarUnida,
  creacionesGuardadas,
  guardarCreacion,
  huerfanaAnotada,
  idDeHuerfana,
  idDePreparacionDeLaPestana,
  marcaDePreparacion,
  marcarPreparacion,
  olvidarCreacion,
  olvidarHuerfana,
  olvidarIdDePreparacion,
  pestanaEnUso,
  sembrarCuenta,
  soltarPreparacion,
  olvidarUnida,
  sujetoDeLaCuenta,
  type AlmacenLocal,
  type CreacionGuardada,
  type HuerfanaAnotada,
  type LlaveDelAparato,
} from "./estado";
import { comprobarAsercion, derA64 } from "./firma";
import { comprobarCreacion, confirmarNacimiento, type FuentesDelNacimiento } from "./nacimiento";
import { buscarLlaveEnElEstado, type ClientePortero, type RespuestaDelPortero } from "./portero-llave";
import type { RedDeLlave } from "./red-base";
import type { RpDeLaLlave } from "./rp";
import type { LlamadorRpc } from "./rpc-llave";

/** Lo que hace falta para preparar el aparato en la red del armado. */
export interface ContextoDelAparato {
  fila: Readonly<RedDeLlave>;
  rp: RpDeLaLlave;
  /** El desplegador propio de la red (`desplegadorDelArmado`). */
  desplegador: string;
  cliente: ClientePortero;
  rpc: LlamadorRpc;
  /** Dónde se confirma el nacimiento fuera del portero: el RPC y Horizon de la red. */
  fuentes: FuentesDelNacimiento;
  almacen?: AlmacenLocal | null;
  /** El almacén de esta pestaña (por defecto `sessionStorage`): el id de la preparación de esta pestaña. */
  pestana?: AlmacenLocal | null;
  /** Dónde se oye `pagehide` para soltar la marca al dejar la página (por defecto la ventana). */
  ventana?: VentanaDeLaPagina | null;
  /** Un reloj que repite `fn` cada `ms` y devuelve cómo pararlo (por defecto `setInterval`): el latido de la marca. */
  latido?: (fn: () => void, ms: number) => () => void;
  credenciales?: Credenciales;
  azar?: Pick<Crypto, "getRandomValues">;
  subtle?: SubtleCrypto;
  ahora?: () => number;
  dormir?: (ms: number) => Promise<void>;
  /**
   * Quién está adentro del sitio (la dirección de su sesión), o null sin nadie: a su nombre queda lo que se prepara. Sin esta
   * función (una prueba), lo sembrado no dice de quién es.
   */
  persona?: () => string | null;
}

/** Lo que se usa de la ventana: oír y dejar de oír `pagehide`. */
export interface VentanaDeLaPagina {
  addEventListener(tipo: "pagehide", fn: () => void): void;
  removeEventListener(tipo: "pagehide", fn: () => void): void;
}

/** Una sesión del portero, con su vencimiento si se conoce. */
export interface SesionDelPortero {
  sesion: string;
  vence: number | null;
  /** De quién es, si se sabe: sin esto es del Google que la pidió. Con uno unido a la cuenta de un correo lo dice el portero. */
  sujeto?: string;
}

/**
 * Una creación a medias: el par de la passkey ya registrada y lo que se guardó de ella. El mismo par se vuelve a mandar igual,
 * nunca otro. El token de Google (de propósito crear) vive solo en memoria: después de una recarga, o de un token que el
 * portero ya no acepta, no hay token y no se manda crear hasta tener uno nuevo.
 */
export interface CreacionPedida {
  guardada: CreacionGuardada;
  credencial: Uint8Array;
  llave: Uint8Array;
  token: string | null;
}

/** El par de la llave y lo que se guarda de ella. */
export interface ParDeLaLlave {
  credentialId: string;
  publicKey: string;
  etiqueta: Etiqueta;
  credencial: Uint8Array;
  llave: Uint8Array;
}

/** Una cuenta que el portero dio por nacida y que no se pudo comprobar todavía: se vuelve a comprobar con `volverAComprobar`. */
export interface ComprobacionPendiente {
  par: ParDeLaLlave;
  cuenta: string;
  nacimiento: Nacimiento;
  sesion?: SesionDelPortero;
  /** A nombre de quién se siembra (`marcaPara` de `dueno.ts`). */
  dueno?: string;
}

/**
 * El tope que frenó la preparación, para decir la verdad: `activas` (ya tiene 4 aparatos), `dia` (uno por día), `30d` (varios en 30
 * días), `hora` (muchas personas a la vez, en todo Tinkazo), `ip` (varios desde la misma conexión en el día) o `bolsa` (lo que
 * Tinkazo paga por día). `liberaEn`: cuándo se puede de nuevo, si el servicio lo dijo (los de la persona).
 */
export interface TopeDePreparar {
  que: "activas" | "dia" | "30d" | "hora" | "ip" | "bolsa";
  liberaEn?: number;
}

export type ResultadoDePreparar =
  /** La cuenta nació, se comprobó y quedó sembrada en este aparato (P3). */
  | { tipo: "lista"; cuenta: LlaveDelAparato; sesion?: SesionDelPortero }
  /** El aparato ya tiene una passkey de la persona: se ofrece usarla (P2b). */
  | { tipo: "ya-tiene" }
  /**
   * No se registró la passkey o no se desbloqueó (F1, o F2b si el aparato no puede). Con `huerfana`, el navegador sí la creó
   * y no sirve: no pasó la revisión, sobró porque otra pestaña preparaba el aparato a la vez (`otra-pestana`), o llegó
   * después del tope del registro (`tarde`). Quedó en el aparato una passkey sin cuenta con ese nombre visible, y la pantalla
   * le pide a la persona borrarla. No se registra otra hasta que la pantalla avisó (`idHuerfanaAvisada` en el pedido
   * siguiente, con el `id` de este aviso).
   * El aviso es solo para quien la registró: con otra cuenta de Google en el mismo navegador no aparece.
   */
  | { tipo: "no-se-registro"; codigo: CodigoDeCeremonia; huerfana?: AvisoDeHuerfana }
  /**
   * El portero la está creando (una respuesta suya lo confirmó): Probar de nuevo pregunta el estado (P2). Sin una sesión con
   * qué preguntarlo (el portero no la dio porque se cortaron las sesiones de la persona, y el pedido no traía otra), viene con
   * `salida: "entrar"` y `falta: "sesion"`: después de entrar se sigue con `seguirCreacion` y la misma creación. La creación
   * guardada y la passkey quedan como están.
   */
  | { tipo: "creando"; creacion: CreacionPedida; sesion?: SesionDelPortero; salida?: "entrar"; falta?: "sesion" }
  /**
   * No se sabe si el pedido llegó, o el portero no contestó nada que confirme la creación mientras se le preguntaba: Probar de
   * nuevo pregunta antes de nada, con el MISMO par (P2). Con `salida: "entrar"` hace
   * falta volver a entrar con Google (F7), y `falta` dice para qué: `sesion` es la entrada de siempre (ruta 2) y después
   * `seguirCreacion` con esa sesión; `token` es un token nuevo de propósito crear (P0a), que va en la creación con la misma
   * sesión. Nunca es un rechazo: la cuenta puede estar creada.
   */
  | { tipo: "incierta"; creacion: CreacionPedida; sesion?: SesionDelPortero; salida?: "entrar"; falta?: "sesion" | "token"; razon?: string }
  /** El portero dijo que no, con su motivo y su salida (F4a, F4c, F7...). Con un tope, cuál es y hasta cuándo (`tope`). */
  | { tipo: "rechazada"; motivo: Motivo | "perdida" | "alterada" | "rechazada"; salida: Salida; tope?: TopeDePreparar }
  /**
   * Lo que dijo el portero no cierra: el sobre, la fuente de afuera o la respuesta de otro par. Nunca se siembra (F5), y la
   * creación a medias se olvida: volver a comprobar lo mismo da lo mismo.
   */
  | { tipo: "no-se-comprobo"; motivo: string }
  /** El control en vivo probó que la cuenta no es la que debía (F5b). La creación a medias se olvida. */
  | { tipo: "alterada"; motivo: string }
  /** El RPC o Horizon no contestaron: se vuelve a comprobar sin crear nada (F3), con `pendiente`. */
  | { tipo: "sin-respuesta"; detalle: string; pendiente?: ComprobacionPendiente }
  /**
   * Este aparato ya se está preparando en esta red y este RP ID (otro toque, u otra pestaña): no se arranca otra ceremonia.
   * La pantalla espera el resultado de la que está en curso, o en otra pestaña pide seguir en la que prepara.
   */
  | { tipo: "preparando" }
  /**
   * Este aparato no sigue con la llave por ahora: la pantalla lleva al camino de hoy (sellar como hoy), sin ofrecer crear
   * otra cuenta. `motivo`:
   * - `sin-almacen`: el navegador no deja guardar (sin almacén, lleno o bloqueado). Sin almacén no se registra nada. Si el
   *   almacén falló al guardar la creación, no se mandó crear: la passkey recién registrada quedó sin cuenta y `huerfana` la
   *   nombra para que la pantalla pida borrarla. Si falló al sembrar la cuenta ya nacida y comprobada, no hay `huerfana` (la
   *   passkey tiene su cuenta): la creación a medias sigue guardada si se pudo, y un Preparar siguiente la vuelve a sembrar.
   * - `otra-cuenta`: este aparato tiene a medias la preparación de otra cuenta de Google (o una guardada sin el resumen de
   *   quién la empezó). No se sigue ni se manda crear, la creación queda como está y nunca trae `huerfana`: la passkey es de
   *   otra persona y a nadie se le pide borrarla. Cuando quien la empezó vuelve con su cuenta, la sigue.
   */
  | { tipo: "otro-camino"; motivo: "sin-almacen" | "otra-cuenta"; huerfana?: AvisoDeHuerfana; sesion?: SesionDelPortero };

/**
 * El aviso de una passkey sin cuenta en este aparato: su nombre visible y el motivo. Cuando se sabe, también cuándo se creó
 * (`creada`, milisegundos) y los últimos 4 caracteres de su credencial en base64url (`fin`). Con eso la pantalla la distingue
 * de otra passkey con el mismo nombre visible, como la que sí tiene cuenta, para que la persona no borre la buena. `id`
 * identifica a esa passkey sin datos personales (`idDeHuerfana`): la pantalla lo devuelve en `idHuerfanaAvisada` cuando ya
 * le pidió a la persona borrarla.
 */
export interface AvisoDeHuerfana {
  nombreVisible: string;
  motivo: string;
  creada?: number;
  fin?: string;
  id: string;
}

/** El aviso de una huérfana anotada, con lo que la distingue si se sabe y lo que la identifica. */
const avisoDe = (nombreVisible: string, h: HuerfanaAnotada): AvisoDeHuerfana => ({
  nombreVisible,
  motivo: h.codigo,
  ...(h.creada !== undefined ? { creada: h.creada } : {}),
  ...(h.fin !== undefined ? { fin: h.fin } : {}),
  id: idDeHuerfana(h),
});

export interface PedidoDePreparar {
  /**
   * El token de Google con un desafío de propósito `crear` (P0a). De su `sub` sale el resumen que se guarda con la creación
   * (`sujetoDelToken`), y con él se sabe si una creación a medias es de esta persona.
   */
  token: string;
  /** La sesión, si la persona ya entró: con ella se pregunta el estado sin volver a mandar a crear. */
  sesion?: string;
  nombreVisible: string;
  etiqueta: Etiqueta;
  /**
   * Las credenciales de la persona que este aparato no puede volver a registrar, en base64url: las activas y las que se están
   * creando (`credencialesQueExcluir` con lo que da la ruta 3). Si el aparato ya tiene una, no se crea otra.
   */
  excluir: readonly string[];
  /**
   * El `id` del aviso de passkey sin cuenta (`huerfana`) que la pantalla ya le mostró a la persona, pidiéndole borrarla. Se
   * olvida esa sola, y solo si es la que se avisa ahora: si la anotación cambió después del aviso (es otra passkey), no se
   * olvida nada y se avisa la nueva. Si le queda otra, se avisa esa.
   */
  idHuerfanaAvisada?: string;
  /**
   * Con el ingreso propio (`VITE_INGRESO_PROPIO`, #557): el resumen de la cuenta de Google de la sesión recién hecha. Va con
   * `token` vacío y `sesion`: crear lleva la sesión en la cabecera en lugar del token (el servicio la acepta si se emitió hace
   * menos de 180 s), así preparar el aparato al entrar no pide Google otra vez. Sin la bandera no se mira.
   */
  sujeto?: string;
}

/** Con el ingreso propio (#557): la clave de quien entró con él (`tk:`), copiada de `src/ingreso/sesion-propia.ts` para no importar nada. */
const esDelIngresoPropio = (persona: string | null | undefined): boolean => typeof persona === "string" && /^tk:[0-9a-f]{64}$/.test(persona);

/** Cuánto se pregunta por una creación en curso antes de devolverle la pantalla a la persona (P2, Probar de nuevo). */
export const ESPERA_DE_CREACION_MS = 45_000;
/** Cuánto se espera, una vez, antes de repetir la ruta 5 cuando el portero no tiene el par: el pedido anterior pudo seguir en camino. */
export const ESPERA_ANTES_DE_REPETIR_MS = 5000;
/** Cada cuánto se pregunta el estado de una creación en curso. */
const CADA_PREGUNTA_MS = 3000;

/**
 * Los motivos de la ruta 5 que reintentar no arregla: el par es de otra persona, el registro no se permite, o el pedido está
 * mal formado (cuerpo o forma). Ese par ya no va a ser una cuenta.
 */
const RECHAZAN_EL_PAR: ReadonlySet<string> = new Set(["de-otra-persona", "no-permitida", "cuerpo", "forma"]);

/**
 * Las razones de un token rechazado que no son de la cuenta de Google de la persona sino de cómo están puestos el sitio y el
 * portero: con otra cuenta y otro toque daría lo mismo. Las mismas que el ingreso toma por `apagado` (`ingreso.ts`). `firma` no
 * está: el portero la da también cuando todavía no tiene la llave de Google con que se firmó el token (Google rota sus llaves y
 * el portero las vuelve a pedir con una espera entre pedidos, `llaveDe` en `identidad-google.ts`). Eso pasa solo: con otro
 * token en un momento anda, así que `firma` pide Google otra vez (F7), como un token viejo.
 */
export const RAZONES_DEL_SITIO: ReadonlySet<string> = new Set<(typeof RAZONES_TOKEN)[number]>(["audiencia", "emisor", "mal-formado"]);

const dormirDeVerdad = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Las credenciales que el registro tiene que excluir: las activas y las que se están creando, de este RP ID. */
export function credencialesQueExcluir(llaves: readonly LlaveDeEstado[], rpId: string): string[] {
  return [...new Set(llaves.filter((l) => l.rpId === rpId && (l.estado === "activa" || l.estado === "creando")).map((l) => l.credentialId))];
}

/** La creación a medias de una guardada, con el token que haya (o ninguno). null si sus bytes no se leen. */
export function creacionDeLaGuardada(guardada: CreacionGuardada, token: string | null = null): CreacionPedida | null {
  const credencial = deBase64url(guardada.credentialId);
  const llave = deBase64url(guardada.publicKey);
  return credencial && llave ? { guardada, credencial, llave, token } : null;
}

/**
 * La creación a medias de quien está usando la página, si este aparato tiene una vigente (7 días) para la red del armado. La que
 * dejó otra persona no cuenta: queda guardada para cuando vuelva, y quien está ahora prepara el suyo sin esperar.
 */
export function creacionPendiente(c: ContextoDelAparato, token: string | null = null): CreacionPedida | null {
  for (const guardada of creacionesGuardadas(c.fila.nombre, c.almacen, (c.ahora ?? Date.now)()).reverse()) {
    const creacion = creacionDeLaGuardada(guardada, token);
    if (creacion && deEstaCuenta(creacion, c)) return creacion;
  }
  return null;
}

/** El prefijo fijo del resumen del sujeto de Google: separa este uso de cualquier otro SHA-256 del mismo `sub`. */
export const PREFIJO_DEL_SUJETO = "tinkazo.llave.sujeto.v1:";

/**
 * El resumen de la cuenta de Google de un token: SHA-256 de `PREFIJO_DEL_SUJETO` y el `sub` de su carga, en hex. null si el
 * token no tiene la forma de un JWT o su carga no trae un `sub`. No verifica la firma (eso lo hace el portero con el mismo
 * token): es la identidad que va a usar la ruta 5, y nunca se guarda el `sub` en claro.
 */
export function sujetoDelToken(token: string | null | undefined): string | null {
  const partes = typeof token === "string" ? token.split(".") : [];
  if (partes.length !== 3) return null;
  const bytes = deBase64url(partes[1]);
  if (!bytes) return null;
  let carga: unknown;
  try {
    carga = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return null;
  }
  const sub = typeof carga === "object" && carga !== null ? (carga as { sub?: unknown }).sub : undefined;
  if (typeof sub !== "string" || sub.length < 1 || sub.length > 255) return null;
  return Array.from(hash(new TextEncoder().encode(`${PREFIJO_DEL_SUJETO}${sub}`)), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * El correo de un token de Google, en minúsculas y sin espacios, o null si no lo trae. Se lee sin verificar y vive solo en memoria:
 * sirve para mirar que la persona confirma con la misma cuenta con la que entró al sitio, y nunca se guarda ni se muestra.
 */
export function correoDelToken(token: string): string | null {
  const bytes = deBase64url(token.split(".")[1]);
  if (!bytes) return null;
  try {
    const carga: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    const correo = typeof carga === "object" && carga !== null ? (carga as { email?: unknown }).email : undefined;
    return typeof correo === "string" && correo.trim() !== "" ? correo.trim().toLowerCase() : null;
  } catch {
    return null;
  }
}

/**
 * La creación, si es de quien está usando la página; null si es de otra persona: sin el resumen de quién la empezó (una de
 * antes), o con un token de otra cuenta de Google. Sin token no se puede comparar: se sigue preguntando el estado (solo
 * lectura), y la ruta 5 pide un token, que pasa por esta misma comparación. Un token cuyo `sub` no se lee no sirve para
 * comparar ni para crear: se deja afuera, como si no hubiera. Un Google que abre la cuenta de un correo es de las dos maneras de la
 * misma persona: la creación pudo empezar con la sesión de esa cuenta o con el token.
 */
function deEstaCuenta(creacion: CreacionPedida, c: ContextoDelAparato): CreacionPedida | null {
  const persona = c.persona?.();
  if (!creacion.guardada.sujeto) return null;
  // La empezó otra persona de este navegador: con la sesión de quien está adentro ahora no se sigue, ni para preguntar.
  if (persona !== undefined && creacion.guardada.dueno !== undefined && !esDe(creacion.guardada.dueno, persona)) return null;
  if (creacion.token === null) return creacion;
  const deEste = sujetoDelToken(creacion.token);
  if (deEste === null) return { ...creacion, token: null };
  if (deEste !== creacion.guardada.sujeto && sujetoDeLaCuenta(c.fila.nombre, deEste, c.almacen) !== creacion.guardada.sujeto) return null;
  // Una de antes, sin decir quién estaba adentro, y con el token de la misma cuenta de Google: es de quien está ahora.
  const dueno = creacion.guardada.dueno ?? marcaPara(persona);
  return dueno === undefined ? creacion : { ...creacion, guardada: { ...creacion.guardada, dueno } };
}

/** El pedido de la ruta 5 para una creación, si tiene token. */
function pedidoDe(creacion: CreacionPedida): PedidoCrear | null {
  if (!creacion.token) return null;
  const g = creacion.guardada;
  return { token: creacion.token, credentialId: g.credentialId, publicKey: g.publicKey, clientDataJSON: g.clientDataJSON, authenticatorData: g.authenticatorData, etiqueta: g.etiqueta };
}

const parDe = (c: CreacionPedida): ParDeLaLlave => ({ credentialId: c.guardada.credentialId, publicKey: c.guardada.publicKey, etiqueta: c.guardada.etiqueta, credencial: c.credencial, llave: c.llave });

/**
 * Cuánto vale la marca de una preparación en curso sin un latido nuevo: una de más de un minuto es de una pestaña que se
 * cerró o se mató a la mitad. Mientras la preparación sigue, el latido la renueva cada 15 s.
 */
export const VIDA_DE_LA_MARCA_MS = 60_000;
export const LATIDO_DE_LA_MARCA_MS = 15_000;
/**
 * Cuánto tiene que llevar sin latido la marca con el id de la preparación de la sesión de esta pestaña para tomarla por
 * suya: es la de una recarga de verdad. Una pestaña duplicada hereda ese id, pero la original sigue preparando y la renueva
 * cada 15 s.
 */
export const SIN_LATIDO_DE_UNA_RECARGA_MS = 20_000;
/** Hasta cuándo renueva el latido la marca, desde el inicio de la preparación: después la deja vencer, pase lo que pase. */
export const TOPE_DEL_LATIDO_MS = 180_000;

/** Las preparaciones en curso en esta pestaña, por almacén (en el sitio, `localStorage`) y por red y RP ID. */
const enCurso = new WeakMap<object, Map<string, Promise<ResultadoDePreparar>>>();
const SIN_ALMACEN = {};

function preparacionesDe(almacen: AlmacenLocal | null): Map<string, Promise<ResultadoDePreparar>> {
  const clave = almacen ?? SIN_ALMACEN;
  let m = enCurso.get(clave);
  if (!m) {
    m = new Map();
    enCurso.set(clave, m);
  }
  return m;
}

/** Un id al azar para la marca (no es un secreto: solo distingue una preparación, o una página, de otra). */
function idAlAzar(): string {
  return Array.from(globalThis.crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * El id de esta página: se crea al cargar el módulo y vive solo en memoria. Una pestaña duplicada copia el `sessionStorage`
 * (y con él el id de la preparación de la original), pero no la memoria: con este id no toma por suya la marca de la original.
 */
export const ID_DE_ESTA_PAGINA = idAlAzar();

const latidoDeVerdad = (fn: () => void, ms: number): (() => void) => {
  const reloj = setInterval(fn, ms);
  return () => clearInterval(reloj);
};

/** La ventana de la página, si oye eventos (en el sitio, `window`). */
function ventanaEnUso(ventana: VentanaDeLaPagina | null | undefined): VentanaDeLaPagina | null {
  if (ventana !== undefined) return ventana;
  const g = globalThis as { addEventListener?: unknown };
  return typeof g.addEventListener === "function" ? (globalThis as unknown as VentanaDeLaPagina) : null;
}

/** Una promesa que queda anotada en esta pestaña mientras corre. */
function anotadaMientrasCorre(mapa: Map<string, Promise<ResultadoDePreparar>>, clave: string, promesa: Promise<ResultadoDePreparar>): Promise<ResultadoDePreparar> {
  const final = promesa.finally(() => mapa.delete(clave));
  mapa.set(clave, final);
  return final;
}

/**
 * Prepara el aparato. La primera instrucción que espera algo es el registro de la passkey: se puede llamar directo desde el
 * toque de Preparar este celular. Todo es sincrónico antes del registro, para que el gesto del toque llegue entero a
 * `credentials.create`. Una sola preparación en curso por red y RP ID:
 * - en esta pestaña, con una promesa en memoria: el segundo toque devuelve `preparando`;
 * - con una creación a medias guardada, sigue con ella (`seguirCreacion`) aunque haya una marca: no se registra nada;
 * - entre pestañas, con una marca en el almacén. Una marca ajena de menos de un minuto frena (`preparando`). Es propia la
 *   que escribió esta misma página (`ID_DE_ESTA_PAGINA`, solo en memoria), o la que trae el id de la preparación que esta
 *   pestaña guardó en su `sessionStorage` y lleva más de 20 s sin latido (una recarga a la mitad). Una pestaña duplicada
 *   hereda ese id, pero no la memoria, y la original sigue renovando su marca: la duplicada no la toma por suya;
 * - después de escribir la marca se relee, y solo sigue la pestaña que la ganó;
 * - la marca se renueva con un latido cada 15 s mientras la preparación sigue, hasta 3 minutos desde el inicio, y se suelta
 *   al terminar o en `pagehide`. El registro tiene tope duro (`registrarLlave`): una ceremonia colgada también termina.
 *
 * La exclusión entre pestañas es de mejor esfuerzo. Sin ninguna espera antes de `credentials.create` no hay exclusión
 * perfecta entre pestañas de procesos distintos: leer y escribir la marca no es atómico entre ellas, y la relectura no ve a
 * tiempo lo que escribió la otra. Dos toques en dos pestañas en el mismo instante pueden registrar dos passkeys. La red de
 * seguridad es el portero, que deja crear una sola cuenta por día de forma atómica: no nace una segunda cuenta. La pestaña
 * que termina de registrar después ve la creación que guardó la otra, no manda su passkey al portero, la anota como
 * huérfana y se avisa (`despuesDelRegistro`). Si las dos terminan de registrar en el mismo instante, las dos creaciones
 * llegan al portero y la segunda choca con el tope del día: esa passkey queda en el aparato sin cuenta, y puede quedar sin
 * aviso. No se promete más que eso (docs/operacion.md, La llave con dos pestañas a la vez).
 */
export function prepararAparato(c: ContextoDelAparato, p: PedidoDePreparar): Promise<ResultadoDePreparar> {
  const reloj = c.ahora ?? Date.now;
  const ahora = reloj();
  const red = c.fila.nombre;
  const almacen = almacenEnUso(c.almacen);
  const pestana = pestanaEnUso(c.pestana);
  const deEstaPestana = preparacionesDe(almacen);
  const clave = `${red}|${c.rp.rpId}`;
  if (deEstaPestana.has(clave)) return Promise.resolve({ tipo: "preparando" });
  // Una creación a medias se sigue aunque otra pestaña haya dejado su marca: no registra ninguna passkey.
  const pendiente = creacionPendiente(c, p.token);
  if (pendiente) return anotadaMientrasCorre(deEstaPestana, clave, seguirCreacion(c, pendiente, p.sesion));
  const marca = marcaDePreparacion(red, almacen);
  // La marca es de esta pestaña si la escribió esta misma página, o si trae el id de la preparación que guardó su sesión y
  // lleva más de 20 s sin latido (una recarga de verdad: una pestaña duplicada hereda ese id, pero la original lo renueva).
  const propia =
    marca !== null && (marca.pestana === ID_DE_ESTA_PAGINA || (marca.id === idDePreparacionDeLaPestana(red, pestana) && ahora - marca.hora > SIN_LATIDO_DE_UNA_RECARGA_MS));
  if (marca && marca.rpId === c.rp.rpId && !propia && Math.abs(ahora - marca.hora) < VIDA_DE_LA_MARCA_MS) return Promise.resolve({ tipo: "preparando" });
  const id = idAlAzar();
  anotarIdDePreparacion(red, id, pestana);
  // Si la marca no se puede escribir (el almacén lleno o bloqueado), se sigue sin ella: la promesa en memoria cubre a esta
  // pestaña, y nunca queda en preparando para siempre. Si se escribió, se relee: si otra pestaña escribió encima, sigue esa.
  if (marcarPreparacion(red, { rpId: c.rp.rpId, hora: ahora, id, pestana: ID_DE_ESTA_PAGINA }, almacen)) {
    const releida = marcaDePreparacion(red, almacen);
    if (releida !== null && releida.id !== id) {
      olvidarIdDePreparacion(red, pestana, id);
      return Promise.resolve({ tipo: "preparando" });
    }
  }
  const soltar = (): void => soltarPreparacion(red, id, almacen);
  const ventana = ventanaEnUso(c.ventana);
  ventana?.addEventListener("pagehide", soltar);
  // El latido renueva la marca propia, o la vuelve a escribir si se soltó (una página que volvió del historial), pero nunca
  // pisa la marca viva de otra pestaña. A los 3 minutos del inicio deja de renovarla, pase lo que pase: una preparación
  // colgada no deja la marca viva para siempre.
  const pararLatido = (c.latido ?? latidoDeVerdad)(() => {
    const t = reloj();
    if (t - ahora >= TOPE_DEL_LATIDO_MS) {
      pararLatido();
      return;
    }
    const actual = marcaDePreparacion(red, almacen);
    if (actual && actual.id !== id && actual.rpId === c.rp.rpId && Math.abs(t - actual.hora) < VIDA_DE_LA_MARCA_MS) return;
    marcarPreparacion(red, { rpId: c.rp.rpId, hora: t, id, pestana: ID_DE_ESTA_PAGINA }, almacen);
  }, LATIDO_DE_LA_MARCA_MS);
  const terminar = (): void => {
    pararLatido();
    ventana?.removeEventListener("pagehide", soltar);
    soltar();
    olvidarIdDePreparacion(red, pestana, id);
  };
  let promesa: Promise<ResultadoDePreparar>;
  try {
    promesa = prepararUnaVez(c, p);
  } catch (e) {
    terminar();
    throw e;
  }
  return anotadaMientrasCorre(deEstaPestana, clave, promesa.finally(terminar));
}

/**
 * La preparación misma, sin creación a medias guardada. Si esta misma persona (su `sujeto`) dejó passkeys sin cuenta en este
 * aparato, no registra nada hasta que la pantalla le pidió borrar cada una: las avisa de a una, la más vieja primero
 * (`huerfana`). La anotación de otra persona en este navegador, o una de antes sin sujeto, no se muestra ni se borra.
 */
function prepararUnaVez(c: ContextoDelAparato, p: PedidoDePreparar): Promise<ResultadoDePreparar> {
  const ahora = c.ahora ?? Date.now;
  // Sin almacén no hay dónde guardar la creación: una passkey registrada no se podría retomar. No se registra nada.
  if (almacenEnUso(c.almacen) === null) return Promise.resolve({ tipo: "otro-camino", motivo: "sin-almacen" });
  // La creación se guarda con el resumen de quién la empieza: un token sin `sub` no sirve para crear (F7, volver a entrar).
  const sujeto = (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && p.token === "" && p.sesion ? (p.sujeto ?? null) : sujetoDeLaCuenta(c.fila.nombre, sujetoDelToken(p.token), c.almacen);
  if (sujeto === null) return Promise.resolve({ tipo: "rechazada", motivo: "token", salida: ERRORES.token.salida });
  // Solo las passkeys sin cuenta de esta misma persona, de a una y la más vieja primero: las de otra persona en este navegador
  // ni se muestran ni se olvidan. Con el aviso dado se olvida solo la que se avisó, si sigue siendo la de ahora (la misma
  // passkey), y si le queda otra, se avisa esa.
  let huerfana = huerfanaAnotada(c.fila.nombre, c.almacen, ahora(), sujeto);
  if (huerfana && p.idHuerfanaAvisada !== undefined && p.idHuerfanaAvisada === idDeHuerfana(huerfana)) {
    olvidarHuerfana(c.fila.nombre, c.almacen, sujeto, idDeHuerfana(huerfana));
    huerfana = huerfanaAnotada(c.fila.nombre, c.almacen, ahora(), sujeto);
  }
  if (huerfana) {
    const codigo = (CODIGOS_DE_CEREMONIA as readonly string[]).includes(huerfana.codigo) ? (huerfana.codigo as CodigoDeCeremonia) : "registro";
    return Promise.resolve({ tipo: "no-se-registro", codigo, huerfana: avisoDe(p.nombreVisible, huerfana) });
  }
  // Una passkey que el navegador entrega después del tope del registro queda anotada como huérfana (`tarde`).
  const alLlegarTarde = (credentialId: string | null): void => {
    const hora = ahora();
    anotarHuerfana(c.fila.nombre, { hora, codigo: "tarde", creada: hora, ...(credentialId ? { fin: credentialId.slice(-4) } : {}), sujeto }, c.almacen);
  };
  // Quién está adentro ahora, en el toque: si cambia mientras se prepara, la cuenta sigue siendo de quien la empezó.
  const dueno = marcaPara(c.persona?.());
  const registro = registrarLlave({
    rp: c.rp,
    nombreVisible: p.nombreVisible,
    excluir: p.excluir,
    alLlegarTarde,
    ...(c.credenciales ? { credenciales: c.credenciales } : {}),
    ...(c.azar ? { azar: c.azar } : {}),
  });
  return despuesDelRegistro(registro, c, p, sujeto, dueno);
}

async function despuesDelRegistro(registro: Promise<RegistroDeLlave>, c: ContextoDelAparato, p: PedidoDePreparar, sujeto: string, dueno: string | undefined): Promise<ResultadoDePreparar> {
  const ahora = c.ahora ?? Date.now;
  let r: RegistroDeLlave;
  try {
    r = await registro;
  } catch (e) {
    const codigo = e instanceof ErrorDeCeremonia ? e.codigo : "registro";
    if (codigo === "ya-tiene") return { tipo: "ya-tiene" };
    // El navegador creó la passkey y no pasó la revisión: queda anotada hasta que la pantalla avise que hay que borrarla.
    if (e instanceof ErrorDeCeremonia && e.huerfana) {
      const hora = ahora();
      const sinCuenta: HuerfanaAnotada = { hora, codigo, creada: hora, sujeto };
      anotarHuerfana(c.fila.nombre, sinCuenta, c.almacen);
      return { tipo: "no-se-registro", codigo, huerfana: avisoDe(p.nombreVisible, sinCuenta) };
    }
    return { tipo: "no-se-registro", codigo };
  }
  const guardada: CreacionGuardada = {
    credentialId: r.credentialId,
    publicKey: aBase64url(r.llave),
    etiqueta: p.etiqueta,
    clientDataJSON: aBase64url(r.clientDataJSON),
    authenticatorData: aBase64url(r.authenticatorData),
    hora: ahora(),
    sujeto,
    ...(dueno !== undefined ? { dueno } : {}),
  };
  // La marca entre pestañas es de mejor esfuerzo. Si otra pestaña la pasó a la vez y guardó su creación mientras esta
  // registraba, sigue la de esa pestaña: la passkey de esta no va al portero, queda anotada como huérfana y se avisa. Las
  // dos tienen el mismo nombre visible: el aviso lleva cuándo se creó la sobrante y el final de su credencial.
  // La de otra persona no cuenta: cada una tiene la suya.
  const otra = creacionPendiente(c, p.token)?.guardada;
  if (otra && (otra.credentialId !== guardada.credentialId || otra.publicKey !== guardada.publicKey)) {
    const sobrante: HuerfanaAnotada = { hora: ahora(), codigo: "otra-pestana", creada: guardada.hora, fin: guardada.credentialId.slice(-4), sujeto };
    anotarHuerfana(c.fila.nombre, sobrante, c.almacen);
    return { tipo: "no-se-registro", codigo: "registro", huerfana: avisoDe(p.nombreVisible, sobrante) };
  }
  // Antes de mandar crear: si la página se recarga en el medio, el aparato sigue con este mismo par.
  let guardo: boolean;
  try {
    guardo = guardarCreacion(c.fila.nombre, guardada, c.almacen);
  } catch {
    return { tipo: "no-se-registro", codigo: "registro" };
  }
  if (!guardo) {
    // El almacén no dejó guardarla (lleno o bloqueado): sin ella una recarga no podría seguir con este par, así que no se
    // manda crear. La passkey queda sin cuenta: se anota si se puede, y el resultado la nombra igual.
    const sobrante: HuerfanaAnotada = { hora: ahora(), codigo: "sin-almacen", creada: guardada.hora, fin: guardada.credentialId.slice(-4), sujeto };
    anotarHuerfana(c.fila.nombre, sobrante, c.almacen);
    return { tipo: "otro-camino", motivo: "sin-almacen", huerfana: avisoDe(p.nombreVisible, sobrante) };
  }
  const creacion: CreacionPedida = { guardada, credencial: r.credencial, llave: r.llave, token: p.token };
  const previa = p.sesion ? { sesion: p.sesion, vence: null } : undefined;
  // Con el ingreso propio y la sesión recién hecha, el pedido va sin token y con la sesión en la cabecera.
  const conLaSesion = (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && creacion.token === "" && p.sesion !== undefined;
  const pedido = (
    conLaSesion
      ? { credentialId: guardada.credentialId, publicKey: guardada.publicKey, clientDataJSON: guardada.clientDataJSON, authenticatorData: guardada.authenticatorData, etiqueta: guardada.etiqueta }
      : pedidoDe(creacion)
  ) as PedidoCrear;
  const d = await despuesDeCrear(await (conLaSesion ? c.cliente.crear(pedido, p.sesion) : c.cliente.crear(pedido)), creacion, c, previa);
  // El portero la termina solo: se pregunta el estado un rato antes de mostrar Probar de nuevo. El 202 ya confirmó que la
  // está creando.
  return d.tipo === "creando" ? seguirCreacion(c, d.creacion, d.sesion ?? previa, ESPERA_DE_CREACION_MS, true) : d;
}

/** Los topes que dice la ruta 5 con cada motivo. */
const TOPES: Readonly<Record<string, readonly string[]>> = { "tope-persona": ["activas", "dia", "30d"], "tope-crear": ["hora", "ip"] };

/** El tope de un no de la ruta 5, o null si no es un tope. */
function topeDe(motivo: string, cuerpo: Record<string, unknown>): TopeDePreparar | null {
  if (motivo === "bolsa") return { que: "bolsa" };
  if (typeof cuerpo.que !== "string" || !TOPES[motivo]?.includes(cuerpo.que)) return null;
  return { que: cuerpo.que as TopeDePreparar["que"], ...(typeof cuerpo.liberaEn === "number" ? { liberaEn: cuerpo.liberaEn } : {}) };
}

/** Lo que contestó la ruta 5, ya leído. */
async function despuesDeCrear(r: RespuestaDelPortero<"crear">, creacion: CreacionPedida, c: ContextoDelAparato, previa?: SesionDelPortero): Promise<ResultadoDePreparar> {
  if (r.tipo === "ok") {
    const cuerpo = r.cuerpo;
    // La sesión nueva viene solo si nada cortó las sesiones de la persona (sesion y vence van juntas). Sin ella sigue la que
    // ya había, si había: sembrar no la necesita, y para preguntar el estado se pide entrar.
    const sesion: SesionDelPortero | undefined = cuerpo.sesion !== undefined && cuerpo.vence !== undefined ? { sesion: cuerpo.sesion, vence: cuerpo.vence, ...(cuerpo.sujeto ? { sujeto: cuerpo.sujeto } : {}) } : previa;
    if (creacion.token && cuerpo.sesion !== undefined) anotarUnida(c.fila.nombre, sujetoDelToken(creacion.token), cuerpo.sujeto, c.almacen);
    // La respuesta de otro par no se arregla reintentando: se olvida la creación a medias.
    if (cuerpo.credentialId !== creacion.guardada.credentialId) return noSeComprobo(c, parDe(creacion), "otra-credencial");
    if (cuerpo.estado === "activa") {
      if (cuerpo.publicKey !== creacion.guardada.publicKey) return noSeComprobo(c, parDe(creacion), "otra-llave");
      return terminar(c, parDe(creacion), cuerpo.cuenta, cuerpo.nacimiento, sesion, creacion.guardada.dueno);
    }
    return { tipo: "creando", creacion, ...(sesion ? { sesion } : {}) };
  }
  // Con el ingreso propio, la sesión ya no servía para crear (vieja, vencida o cortada): el par no se rechazó, hace falta
  // confirmar con Google (P0a) y el mismo par sigue con el token.
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && creacion.token === "" && r.tipo === "error" && r.motivo === "sesion") {
    return { tipo: "incierta", creacion: { ...creacion, token: null }, ...(previa ? { sesion: previa } : {}), salida: "entrar", falta: "token" };
  }
  if (r.tipo === "error" && r.motivo === "token") {
    // Un token rechazado por algo que no es de la cuenta de la persona (la audiencia, el emisor o la forma: un cliente de
    // Google distinto en el sitio y en el portero) da lo mismo con cualquier cuenta: pedir entrar otra vez haría
    // un ciclo con P0a. Es un rechazo con la salida de sellar como siempre. La creación queda guardada (el par no se
    // rechazó): cuando el portero acepte el token, la misma passkey sigue con su cuenta.
    if (RAZONES_DEL_SITIO.has(String(r.cuerpo.razon))) return { tipo: "rechazada", motivo: "token", salida: "otra-forma" };
    // Un token que el portero ya no acepta (viejo, usado o de otro propósito, o una firma con una llave de Google que todavía no
    // tiene) no rechaza el par: hace falta otro (F7). La razón va para que la pantalla no dé vueltas sin fin con la firma.
    const razon = typeof r.cuerpo.razon === "string" ? r.cuerpo.razon : undefined;
    return { tipo: "incierta", creacion: { ...creacion, token: null }, ...(previa ? { sesion: previa } : {}), salida: "entrar", falta: previa ? "token" : "sesion", ...(razon ? { razon } : {}) };
  }
  if (r.tipo === "error" && !r.pudoSalir) {
    if (r.motivo === "falta-codigo" && creacion.token) olvidarUnida(c.fila.nombre, sujetoDelToken(creacion.token), c.almacen, creacion.guardada);
    if (RECHAZAN_EL_PAR.has(r.motivo)) olvidarSinCuenta(c, creacion.guardada, r.motivo);
    const tope = topeDe(r.motivo, r.cuerpo);
    return { tipo: "rechazada", motivo: r.motivo, salida: r.fila.salida, ...(tope ? { tope } : {}) };
  }
  // Un corte, un 500, un 502 sin saber o algo fuera del contrato: pudo haber salido. Se pregunta antes de nada.
  return { tipo: "incierta", creacion, ...(previa ? { sesion: previa } : {}) };
}

/**
 * Sigue una creación en curso o incierta, sin registrar otra passkey ni crear otra cuenta:
 * - si es de otra persona (otra cuenta de Google, o sin el resumen de quién la empezó), no hace nada: `otro-camino` con
 *   motivo `otra-cuenta`;
 * - sin sesión no manda nada: devuelve `incierta` (o `creando`, si un 202 ya lo confirmó) con salida `entrar` (falta la
 *   sesión), y se sigue después de entrar, por la ruta 3 (o con `usarLlaveExistente` si la cuenta ya está activa);
 * - con la sesión pregunta el estado (ruta 3): activa, la comprueba y la siembra; en curso, vuelve a preguntar; perdida,
 *   alterada o rechazada, la olvida;
 * - si el portero no tiene el par, espera una vez (el pedido anterior pudo seguir en camino) y recién entonces manda la ruta 5
 *   con el MISMO par (idempotente: si ya hay fila contesta su estado sin gastar nada). Sin un token que sirva, pide uno.
 * Pregunta hasta `hastaMs`. Si la cuenta no nació, devuelve `creando` solo si una respuesta del portero confirmó que la está
 * creando: la ruta 3 con el par en curso, un 202 de la ruta 5, o el 202 que ya tenía quien llama (`yaConfirmada`). Si nada
 * lo confirmó (el portero no contestó, o no tiene el par y el pedido de crear no llegó), devuelve `incierta` con la misma
 * creación y la misma sesión.
 */
export async function seguirCreacion(
  c: ContextoDelAparato,
  creacion: CreacionPedida,
  sesion: string | SesionDelPortero | undefined,
  hastaMs = ESPERA_DE_CREACION_MS,
  yaConfirmada = false,
): Promise<ResultadoDePreparar> {
  const ahora = c.ahora ?? Date.now;
  const dormir = c.dormir ?? dormirDeVerdad;
  const limite = ahora() + hastaMs;
  // La creación de otra persona no se sigue: ni la ruta 3 ni la 5, no se borra y no se pide borrar nada.
  const propia = deEstaCuenta(creacion, c);
  if (!propia) return { tipo: "otro-camino", motivo: "otra-cuenta" };
  let vigente: SesionDelPortero | undefined = typeof sesion === "string" ? { sesion, vence: null } : sesion;
  // Sin sesión no se pregunta nada: pide entrar. Si un 202 ya confirmó que la está creando, eso se dice (`creando`).
  if (!vigente) return { tipo: yaConfirmada ? "creando" : "incierta", creacion: propia, salida: "entrar", falta: "sesion" };
  let actual = propia;
  let yaEspero = false;
  let confirmada = yaConfirmada;
  for (;;) {
    const saber = await buscarLlaveEnElEstado(c.cliente, vigente.sesion, actual.guardada.credentialId, actual.guardada.publicKey);
    if (saber.saber === "sesion") return { tipo: "incierta", creacion: actual, salida: "entrar", falta: "sesion" };
    if (saber.saber === "esta") {
      const l = saber.llave;
      if (l.estado === "activa" && l.nacimiento) return terminar(c, parDe(actual), l.cuenta, l.nacimiento, vigente, actual.guardada.dueno);
      if (l.estado === "perdida" || l.estado === "alterada" || l.estado === "rechazada") {
        olvidarSinCuenta(c, actual.guardada, l.estado);
        return { tipo: "rechazada", motivo: l.estado, salida: l.estado === "rechazada" ? "reintentar" : "ayuda" };
      }
      // El portero tiene el par y lo sigue creando.
      confirmada = true;
    } else if (saber.saber === "no-esta") {
      if (!yaEspero) {
        // Una sola vez antes de repetir: si el pedido anterior seguía en camino, ahora el portero ya tiene el par.
        yaEspero = true;
        await dormir(ESPERA_ANTES_DE_REPETIR_MS);
        continue;
      }
      // Con el ingreso propio, una creación hecha con la sesión (sin token) se repite con la misma sesión: el servicio la acepta si se
      // emitió hace poco, y si no, contesta `sesion` y recién ahí se pide confirmar con Google.
      if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && !actual.token && esDelIngresoPropio(c.persona?.())) {
        const g = actual.guardada;
        const conSesion = { ...actual, token: "" };
        const d = await despuesDeCrear(await c.cliente.crear({ credentialId: g.credentialId, publicKey: g.publicKey, clientDataJSON: g.clientDataJSON, authenticatorData: g.authenticatorData, etiqueta: g.etiqueta } as PedidoCrear, vigente.sesion), conSesion, c, vigente);
        if (d.tipo !== "creando" && (d.tipo !== "incierta" || d.salida !== undefined)) return d;
        actual = d.creacion;
        if (d.sesion) vigente = d.sesion;
        if (d.tipo === "creando") confirmada = true;
        if (d.tipo === "incierta") yaEspero = false;
        if (ahora() >= limite) return confirmada ? { tipo: "creando", creacion: actual, sesion: vigente } : { tipo: "incierta", creacion: actual, sesion: vigente };
        await dormir(CADA_PREGUNTA_MS);
        continue;
      }
      const pedido = pedidoDe(actual);
      if (!pedido) return { tipo: "incierta", creacion: actual, sesion: vigente, salida: "entrar", falta: "token" };
      const d = await despuesDeCrear(await c.cliente.crear(pedido), actual, c, vigente);
      if (d.tipo !== "creando" && (d.tipo !== "incierta" || d.salida !== undefined)) return d;
      actual = d.creacion;
      if (d.sesion) vigente = d.sesion;
      if (d.tipo === "creando") confirmada = true;
      // Si este también quedó incierto, se vuelve a esperar una vez antes de otro.
      if (d.tipo === "incierta") yaEspero = false;
    }
    if (ahora() >= limite) return confirmada ? { tipo: "creando", creacion: actual, sesion: vigente } : { tipo: "incierta", creacion: actual, sesion: vigente };
    await dormir(CADA_PREGUNTA_MS);
  }
}

/**
 * Olvida la creación a medias de este par en un final sin arreglo. Si era la guardada, su passkey sigue en el aparato sin
 * cuenta: queda anotada como huérfana con el motivo, a nombre de quien empezó esa creación (su `sujeto`), y el próximo
 * Preparar de esa persona pide borrarla antes de registrar otra.
 */
function olvidarSinCuenta(c: ContextoDelAparato, par: { credentialId: string; publicKey: string }, motivo: string): void {
  const olvidada = olvidarCreacion(c.fila.nombre, c.almacen, par);
  if (!olvidada) return;
  const sinCuenta: HuerfanaAnotada = { hora: (c.ahora ?? Date.now)(), codigo: motivo, creada: olvidada.hora, fin: olvidada.credentialId.slice(-4), ...(olvidada.sujeto ? { sujeto: olvidada.sujeto } : {}) };
  anotarHuerfana(c.fila.nombre, sinCuenta, c.almacen);
}

/** Un final que reintentar no arregla: se olvida la creación a medias de este par (si es la guardada) y se dice el motivo. */
function noSeComprobo(c: ContextoDelAparato, par: ParDeLaLlave, motivo: string): ResultadoDePreparar {
  olvidarSinCuenta(c, par, motivo);
  return { tipo: "no-se-comprobo", motivo };
}

/**
 * Con la cuenta nacida según el portero: se comprueba todo y recién ahí se siembra (y se olvida la creación a medias). Lo
 * que no se comprueba o prueba una alteración también la olvida. Solo un silencio de la red la conserva, con lo necesario
 * para volver a comprobar.
 */
async function terminar(c: ContextoDelAparato, par: ParDeLaLlave, cuenta: string, nacimiento: Nacimiento, sesion?: SesionDelPortero, dueno?: string): Promise<ResultadoDePreparar> {
  const ahora = c.ahora ?? Date.now;
  const pendiente: ComprobacionPendiente = { par, cuenta, nacimiento, ...(sesion ? { sesion } : {}), ...(dueno !== undefined ? { dueno } : {}) };
  const comprobada = comprobarCreacion(nacimiento.sobre, { hash: nacimiento.hash, fila: c.fila, desplegador: c.desplegador, cuenta, credencial: par.credencial, llave: par.llave });
  if (!comprobada.ok) return noSeComprobo(c, par, `creacion-${comprobada.motivo}`);
  if (comprobada.hashInterno !== nacimiento.hashInterno) return noSeComprobo(c, par, "creacion-hash-interno");
  const [confianza, control] = await Promise.all([
    confirmarNacimiento(nacimiento.hash, nacimiento.sobre, c.fuentes),
    controlEnVivo({ cuenta, fila: c.fila, llave: par.llave, credencial: par.credencial }, c.rpc),
  ]);
  if (confianza === "fallida") return noSeComprobo(c, par, "nacimiento-fallido");
  if (control.estado === "alterada") {
    olvidarSinCuenta(c, par, "alterada");
    return { tipo: "alterada", motivo: control.motivo };
  }
  if (confianza === "sin-respuesta") return { tipo: "sin-respuesta", detalle: "nacimiento", pendiente };
  if (control.estado === "sin-respuesta") return { tipo: "sin-respuesta", detalle: control.detalle, pendiente };
  const sembrada: LlaveDelAparato = {
    credentialId: par.credentialId,
    publicKey: par.publicKey,
    cuenta,
    rpId: c.rp.rpId,
    etiqueta: par.etiqueta,
    nacimiento: { hash: nacimiento.hash, ledger: nacimiento.ledger, confianza },
    sembrada: ahora(),
    ...(dueno !== undefined ? { dueno } : {}),
  };
  // Si el almacén no la deja escribir, no está lista: la creación a medias queda, y un Preparar siguiente la retoma.
  if (!sembrarCuenta(c.fila.nombre, sembrada, c.almacen)) return { tipo: "otro-camino", motivo: "sin-almacen", ...(sesion ? { sesion } : {}) };
  olvidarCreacion(c.fila.nombre, c.almacen, par);
  return { tipo: "lista", cuenta: sembrada, ...(sesion ? { sesion } : {}) };
}

/**
 * Vuelve a comprobar una cuenta que el portero ya dio por nacida (lo que trae `pendiente` un fallo de la comprobación o de
 * la red): sin registrar, sin crear y sin desbloquear de nuevo.
 */
export function volverAComprobar(c: ContextoDelAparato, pendiente: ComprobacionPendiente): Promise<ResultadoDePreparar> {
  return terminar(c, pendiente.par, pendiente.cuenta, pendiente.nacimiento, pendiente.sesion, pendiente.dueno);
}

/**
 * Usa una passkey que este aparato ya tiene (P2b): un desbloqueo sobre un desafío al azar, verificado en la página contra la
 * llave que el portero tiene para esa credencial, y después lo mismo que una cuenta recién creada. La primera instrucción que
 * espera algo es el desbloqueo.
 */
export function usarLlaveExistente(c: ContextoDelAparato, llaves: readonly LlaveDeEstado[]): Promise<ResultadoDePreparar> {
  const candidatas = llaves.filter((l) => l.estado === "activa" && l.rpId === c.rp.rpId && l.nacimiento !== null);
  const permitidas = candidatas.map((l) => deBase64url(l.credentialId)).filter((b): b is Uint8Array => b !== null);
  if (permitidas.length === 0) return Promise.resolve({ tipo: "no-se-registro", codigo: "otra-credencial" });
  const desafio = (c.azar ?? globalThis.crypto).getRandomValues(new Uint8Array(32));
  const desbloqueo = pedirDesbloqueo({ rpId: c.rp.rpId, permitidas, desafio, tiempoMs: 60_000, ...(c.credenciales ? { credenciales: c.credenciales } : {}) });
  return despuesDeUsar(desbloqueo, desafio, candidatas, c, marcaPara(c.persona?.()));
}

async function despuesDeUsar(desbloqueo: Promise<DesbloqueoLeido>, desafio: Uint8Array, candidatas: readonly LlaveDeEstado[], c: ContextoDelAparato, dueno: string | undefined): Promise<ResultadoDePreparar> {
  let d: DesbloqueoLeido;
  try {
    d = await desbloqueo;
  } catch (e) {
    return { tipo: "no-se-registro", codigo: e instanceof ErrorDeCeremonia ? e.codigo : "desbloqueo" };
  }
  const id = aBase64url(d.credencial);
  const elegida = candidatas.find((l) => l.credentialId === id);
  const llave = elegida ? deBase64url(elegida.publicKey) : null;
  if (!elegida || !llave || !elegida.nacimiento) return { tipo: "no-se-comprobo", motivo: "otra-credencial" };
  let firma: Uint8Array;
  try {
    firma = derA64(d.der);
  } catch {
    return { tipo: "no-se-comprobo", motivo: "firma" };
  }
  const posesion = await comprobarAsercion({ authenticatorData: d.authenticatorData, clientDataJSON: d.clientDataJSON, firma }, { desafio, rpId: c.rp.rpId, origenes: c.rp.origenes, llave }, c.subtle);
  if (!posesion.ok) return { tipo: "no-se-comprobo", motivo: posesion.motivo };
  const par: ParDeLaLlave = { credentialId: elegida.credentialId, publicKey: elegida.publicKey, etiqueta: elegida.etiqueta ?? "celular", credencial: d.credencial, llave };
  return terminar(c, par, elegida.cuenta, elegida.nacimiento, undefined, dueno);
}

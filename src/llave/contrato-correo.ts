/**
 * El contrato entre el sitio y el portero para entrar con el correo y un código de 6 números (issue 854): tres rutas aparte, para
 * que las de siempre (`contrato-portero.ts`) no cambien en nada. Solo funciones puras: sin red, sin DOM y sin estado.
 *
 *   POST /v1/llave/correo/pedir    {correo, idioma, ventana, para}                200 {vence, otroEn, soloCuentas?}
 *   POST /v1/llave/correo/entrar   {correo, codigo, ventana}                      200 {sesion, vence, sujeto}
 *                                  {token}   (Google, con su desafío de `entrar`)
 *                                  {correo, codigo, ventana, token}   (las dos pruebas: quedan unidas)
 *   POST /v1/llave/correo/perdida  {correo, codigo, ventana, cuenta}              200 {estado: "perdida", sesion, vence, sujeto}
 *
 * `ventana` es un número al azar que inventa la ventana al abrirse y manda igual en los dos pedidos: un código que alguien dicta por
 * teléfono no sirve en otro aparato. `sujeto` es de quién es la cuenta, con la misma forma que el resumen que hoy calcula el
 * navegador con el token de Google: el de una cuenta es siempre el mismo, se entre por donde se entre.
 *
 * `soloCuentas` dice que ahora los códigos salen solo para quien ya tiene cuenta con ese correo: porque hoy ya salieron los de cuentas
 * nuevas, o porque el portero dejó de abrirlas. Contesta lo mismo tenga cuenta o no, así que la ventana dice las dos cosas: quien ya
 * tiene la suya escribe el código que le llega, y quien no la tiene sigue con el código del proveedor.
 *
 * El código del proveedor de cuentas es también la vuelta cuando acá no sale uno: nadie se queda sin entrar por eso. Con qué respuestas
 * lo dice `vuelveAlProveedor`, y es lo que la ventana mira: con el correo apagado en el portero (las tres contestan 404 `no-existe`, como
 * una ruta que no existe, y Google va por la ruta de siempre), con todo lo que frena hasta mañana (`tope`), con un correo que no salió y
 * con una espera larga. Lo que alguien haga con esa cuenta se junta con la suya la próxima vez que entre con un código de acá.
 */
import { MAX_CUERPO, PREFIJO_RUTAS, RAZONES_TOKEN, esBase64url, esCuentaC, esInstante, esSesion, esToken } from "./contrato-portero";

export const PREFIJO_DEL_CORREO = `${PREFIJO_RUTAS}correo/`;

export type RutaDeCorreo = "pedir" | "entrar" | "perdida";
export const RUTAS_DE_CORREO: readonly RutaDeCorreo[] = ["pedir", "entrar", "perdida"];
/** Para qué se pide un código. Uno pedido para entrar no marca un aparato perdido, ni al revés. */
export type ParaQue = "entrar" | "perdida";
export type IdiomaDelCodigo = "es" | "en";

export interface PedidoDePedir {
  correo: string;
  idioma: IdiomaDelCodigo;
  ventana: string;
  para: ParaQue;
}
export interface ConCodigo {
  correo: string;
  codigo: string;
  ventana: string;
}
/** El código, el token de Google o los dos. Siempre alguno. */
export type PedidoDeEntrar = (ConCodigo & { token?: string }) | { token: string; correo?: undefined };
export type PedidoDePerdida = ConCodigo & { cuenta: string };
export interface PedidosDeCorreo {
  pedir: PedidoDePedir;
  entrar: PedidoDeEntrar;
  perdida: PedidoDePerdida;
}

/** El estado HTTP de cada motivo. Los que ya existen en `ERRORES` tienen el mismo. */
export const ERRORES_DE_CORREO = {
  cuerpo: 400,
  forma: 400,
  "no-existe": 404,
  metodo: 405,
  origen: 403,
  /** Muchísimos pedidos desde la misma conexión en una hora, con `reintentarEn`. */
  ip: 429,
  /** Las tablas no se pudieron crear. */
  apagado: 503,
  interno: 500,
  /** A ese correo le falta algo. */
  correo: 400,
  /** Es de Gmail: esa persona entra con Google. No se manda nada. */
  gmail: 409,
  /** Ya se mandó uno hace un momento, o ya van muchos en esta hora, con `reintentarEn`. */
  espera: 429,
  /** Hoy no sale otro código para este pedido, con `reintentarEn`: por los de ese correo, los de esa conexión o los de todos. No dice cuál. */
  tope: 503,
  /** Ese correo no se pudo mandar. */
  "no-salio": 502,
  /** El código no sirve, con `razon`. */
  codigo: 401,
  /** El código está bien y ese correo ya entró con Google: falta tocar Google una vez, con el mismo código. */
  "falta-google": 409,
  /** Google está bien y ese correo ya entró con un código: falta el código. */
  "falta-codigo": 409,
  /** La cuenta de Google es de otro correo que el del código. */
  "otra-cuenta": 409,
  /** Cada una de las dos formas ya tiene su propia cuenta: no se junta nada solo. */
  "dos-cuentas": 409,
  bloqueada: 403,
  token: 401,
  google: 503,
  ajena: 403,
  "sin-llave": 404,
  creando: 409,
} as const;
export type MotivoDeCorreo = keyof typeof ERRORES_DE_CORREO;

/** Lo más que la ventana hace esperar por otro código. Más que esto, ofrece el del proveedor. */
export const ESPERA_CORTA_MS = 60_000;
const SIN_CODIGO_DE_ACA: readonly MotivoDeCorreo[] = ["no-existe", "tope", "no-salio", "ip", "apagado", "interno"];
/**
 * Si lo que contestó `pedir` para entrar lleva al código del proveedor. Marcar un aparato perdido no tiene esa vuelta: ahí la ventana
 * dice cuándo volver a probar y cómo escribirnos.
 */
export const vuelveAlProveedor = (r: { motivo: MotivoDeCorreo; reintentarEn?: number }, ahora: number): boolean =>
  SIN_CODIGO_DE_ACA.includes(r.motivo) || (r.motivo === "espera" && (r.reintentarEn ?? 0) - ahora > ESPERA_CORTA_MS);

/**
 * `vencido` es también uno ya usado, uno pedido desde otra ventana o el de un correo anterior al último que se mandó: lo que sigue es
 * usar el del último correo, o pedir otro.
 */
export const RAZONES_DE_CODIGO = ["equivocado", "vencido", "muchos"] as const;
export type RazonDeCodigo = (typeof RAZONES_DE_CODIGO)[number];

const COMUNES = ["cuerpo", "forma", "no-existe", "metodo", "origen", "ip", "apagado", "interno"] as const satisfies readonly MotivoDeCorreo[];
export const MOTIVOS_DE_CORREO: Readonly<Record<RutaDeCorreo, readonly MotivoDeCorreo[]>> = {
  pedir: [...COMUNES, "correo", "gmail", "espera", "tope", "no-salio"],
  entrar: [...COMUNES, "correo", "gmail", "codigo", "falta-google", "falta-codigo", "otra-cuenta", "dos-cuentas", "bloqueada", "token", "google"],
  perdida: [...COMUNES, "correo", "gmail", "codigo", "bloqueada", "ajena", "sin-llave", "creando"],
};

export interface RespuestasDeCorreo {
  /** Hasta cuándo vale el código y desde cuándo se puede pedir otro, en ms. */
  pedir: { vence: number; otroEn: number; soloCuentas?: true };
  entrar: { sesion: string; vence: number; sujeto: string };
  perdida: { estado: "perdida"; sesion: string; vence: number; sujeto: string };
}

type Campos = Record<string, unknown>;
const esObjeto = (x: unknown): x is Campos => typeof x === "object" && x !== null && !Array.isArray(x);
/** Exactamente estas claves, ni una más. */
const son = (o: Campos, ...claves: string[]): boolean => Object.keys(o).length === claves.length && claves.every((c) => Object.hasOwn(o, c));

const esCodigo = (x: unknown): x is string => typeof x === "string" && /^[0-9]{6}$/.test(x);
/** De 16 a 32 bytes al azar, en base64url. */
const esVentana = (x: unknown): x is string => esBase64url(x, 16, 32);
/** Solo el largo: si le falta algo lo dice el portero, con su propio motivo. */
const esTextoDeCorreo = (x: unknown): x is string => typeof x === "string" && x.length >= 1 && x.length <= 254;
/** Un sujeto: 32 bytes en hex minúscula. */
export const esSujeto = (x: unknown): x is string => typeof x === "string" && /^[0-9a-f]{64}$/.test(x);

/** La ruta de un camino (`/v1/llave/correo/pedir`), o null. */
export function rutaDeCorreo(camino: string): RutaDeCorreo | null {
  if (!camino.startsWith(PREFIJO_DEL_CORREO)) return null;
  const nombre = camino.slice(PREFIJO_DEL_CORREO.length);
  return RUTAS_DE_CORREO.find((r) => r === nombre) ?? null;
}

/** El cuerpo de una ruta por su forma, con solo sus campos, o null si está mal armado. */
export function leerPedidoDeCorreo<R extends RutaDeCorreo>(ruta: R, c: unknown): PedidosDeCorreo[R] | null {
  return leer(ruta, c) as PedidosDeCorreo[R] | null;
}

function leer(ruta: RutaDeCorreo, c: unknown): PedidosDeCorreo[RutaDeCorreo] | null {
  if (!esObjeto(c)) return null;
  if (ruta === "entrar" && son(c, "token")) return esToken(c.token) ? { token: c.token } : null;
  if (!esTextoDeCorreo(c.correo) || !esVentana(c.ventana)) return null;
  const { correo, ventana } = c;
  if (ruta === "pedir") {
    if (!son(c, "correo", "idioma", "ventana", "para")) return null;
    if ((c.idioma !== "es" && c.idioma !== "en") || (c.para !== "entrar" && c.para !== "perdida")) return null;
    return { correo, idioma: c.idioma, ventana, para: c.para };
  }
  if (!esCodigo(c.codigo)) return null;
  const { codigo } = c;
  if (ruta === "perdida") return son(c, "correo", "codigo", "ventana", "cuenta") && esCuentaC(c.cuenta) ? { correo, codigo, ventana, cuenta: c.cuenta } : null;
  if (son(c, "correo", "codigo", "ventana")) return { correo, codigo, ventana };
  return son(c, "correo", "codigo", "ventana", "token") && esToken(c.token) ? { correo, codigo, ventana, token: c.token } : null;
}

/** El cuerpo tal como llegó: su largo, su JSON y su forma. */
export function revisarPedidoDeCorreo<R extends RutaDeCorreo>(ruta: R, texto: string | null): { ok: true; pedido: PedidosDeCorreo[R] } | { ok: false; motivo: "cuerpo" | "forma" } {
  if (texto === null || new TextEncoder().encode(texto).length > MAX_CUERPO) return { ok: false, motivo: "cuerpo" };
  let c: unknown;
  try {
    c = JSON.parse(texto);
  } catch {
    return { ok: false, motivo: "cuerpo" };
  }
  const pedido = leerPedidoDeCorreo(ruta, c);
  return pedido === null ? { ok: false, motivo: "forma" } : { ok: true, pedido };
}

/** Los campos de un error, sin contar `motivo`. */
function camposBien(motivo: MotivoDeCorreo, c: Campos): boolean {
  if (motivo === "ip" || motivo === "espera" || motivo === "tope") return son(c, "motivo", "reintentarEn") && esInstante(c.reintentarEn);
  if (motivo === "codigo") return son(c, "motivo", "razon") && (RAZONES_DE_CODIGO as readonly unknown[]).includes(c.razon);
  if (motivo === "token") return son(c, "motivo", "razon") && (RAZONES_TOKEN as readonly unknown[]).includes(c.razon);
  if (motivo === "apagado") return son(c, "motivo", "detalle") && c.detalle === "tablas-llave";
  return son(c, "motivo");
}

/** Lo que no cumple una respuesta de `ruta`, con un texto fijo, o null si está bien. */
export function problemaDeRespuestaDeCorreo(ruta: RutaDeCorreo, estado: number, c: unknown): string | null {
  if (!esObjeto(c)) return "no-es-objeto";
  if (estado !== 200) {
    const motivo = MOTIVOS_DE_CORREO[ruta].find((m) => m === c.motivo);
    if (!motivo) return "motivo";
    if (ERRORES_DE_CORREO[motivo] !== estado) return "estado";
    return camposBien(motivo, c) ? null : "campos";
  }
  if (ruta === "pedir") return (son(c, "vence", "otroEn") || (son(c, "vence", "otroEn", "soloCuentas") && c.soloCuentas === true)) && esInstante(c.vence) && esInstante(c.otroEn) ? null : "pedir";
  const deSesion = esSesion(c.sesion) && esInstante(c.vence) && esSujeto(c.sujeto);
  if (ruta === "entrar") return son(c, "sesion", "vence", "sujeto") && deSesion ? null : "entrar";
  return son(c, "estado", "sesion", "vence", "sujeto") && c.estado === "perdida" && deSesion ? null : "perdida";
}

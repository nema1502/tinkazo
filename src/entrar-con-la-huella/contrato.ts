/**
 * El contrato entre el sitio y el portero para entrar con la huella (#557): una dirección con dos pedidos.
 *
 *   GET  /v1/llave/huella                                                                             200 {desafio, vence}
 *   POST /v1/llave/huella  {desafio, credentialId, authenticatorData, clientDataJSON, firma, nueva, sesion?}
 *                                                                                                     200 {sesion, vence, sujeto, nombre, deGoogle?, premio?}
 *
 * La llave nunca firma el desafío tal cual: firma el SHA-256 de `tinkazo.entrar.v1:` seguido del desafío (`loQueSeFirma`). La red no mira
 * para qué se pidió una huella, así que si se firmara lo que manda el servicio, un servicio tomado podría mandar el resumen de un sello y
 * la persona lo firmaría creyendo que entra. Con el prefijo, lo que se firma al entrar no sirve para otra cosa. Lo calcula la página al
 * recibirlo y lo vuelve a calcular el servicio.
 *
 * `firma` va como sale del navegador, en DER. `nueva` dice que la llave que respondió no estaba anotada en ese navegador.
 *
 * `sesion` va solo después de un `falta-google`: la misma huella otra vez, con la sesión que esa persona acaba de abrir con Google en ese
 * aparato. Con las dos, esa llave vuelve a abrir sola.
 *
 * `premio` es el pase con que la sala dice qué premios la esperan (`workers/patrocinio/src/llave/pase-del-premio.ts`). El sitio lo guarda donde
 * guarda el que da la sala al entrar con Google, y no lo abre.
 *
 * Sin importar nada a propósito: lo baja la portada, y no puede traer el SDK de Stellar. Las dos funciones de base64url son las de
 * `src/llave/contrato-portero.ts`, y una prueba mira que den lo mismo.
 */

export const CAMINO_DE_LA_HUELLA = "/v1/llave/huella";
const PREFIJO_AL_ENTRAR = "tinkazo.entrar.v1:";

/** Bytes a base64url sin relleno. */
export function aBase64url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Base64url sin relleno a bytes, solo en su forma canónica, o null. */
export function deBase64url(s: unknown): Uint8Array<ArrayBuffer> | null {
  if (typeof s !== "string" || !/^[A-Za-z0-9_-]*$/.test(s) || s.length % 4 === 1) return null;
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return aBase64url(bytes) === s ? bytes : null;
}

/** Los 32 bytes que firma la llave al entrar con este desafío. */
export async function loQueSeFirma(desafio: string): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${PREFIJO_AL_ENTRAR}${desafio}`)));
}

/** El estado HTTP de cada motivo. */
export const ERRORES_DE_HUELLA = {
  cuerpo: 400,
  forma: 400,
  origen: 403,
  /** Apagado, o con el freno puesto: lo mismo que una ruta que no existe. */
  "no-existe": 404,
  metodo: 405,
  /** Muchísimos pedidos desde la misma conexión en una hora, con `reintentarEn`. */
  ip: 429,
  interno: 500,
  /** Las tablas no se pudieron crear. */
  apagado: 503,
  /** El desafío venció, ya se usó o no es del portero. No dice nada de la llave. */
  "otra-vez": 401,
  /** No conoce la llave, la firma no da o esa cuenta quedó en otro estado: siempre igual. */
  "no-abre": 401,
  /** La firma es buena y ese aparato se sacó. */
  sacada: 403,
  bloqueada: 403,
  /** La firma es buena y falta entrar con Google una vez. No gasta nada. */
  "falta-google": 409,
  /**
   * La firma es buena y esa llave ya no abre sola: se copia a otros aparatos, y su persona cerró todas las sesiones. Se entra con Google, y
   * preparar ese aparato otra vez le da una llave nueva. No gasta nada.
   */
  "siempre-google": 409,
} as const;
export type MotivoDeHuella = keyof typeof ERRORES_DE_HUELLA;

export interface DesafioDeHuella {
  desafio: string;
  /** Hasta cuándo vale, en ms. */
  vence: number;
}
export interface PedidoDeHuella {
  desafio: string;
  credentialId: string;
  authenticatorData: string;
  clientDataJSON: string;
  firma: string;
  nueva: boolean;
  sesion?: string;
}
export interface EntradaConHuella {
  sesion: string;
  vence: number;
  /** De quién es la cuenta: el mismo que da el ingreso con Google. */
  sujeto: string;
  /** El nombre entero, como lo dio Google la última vez, o vacío. */
  nombre: string;
  /** El código de su Google, solo si abre la cuenta de un correo: con él, este aparato sabe que son la misma persona (`anotarUnida`). */
  deGoogle?: string;
  /** El pase para ver los premios que la esperan, si el servicio lo da. */
  premio?: string;
}

type Campos = Record<string, unknown>;
const esObjeto = (x: unknown): x is Campos => typeof x === "object" && x !== null && !Array.isArray(x);
/** Lo mismo que `Object.hasOwn`, que los Safari viejos no traen. */
const tiene = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);
/** Exactamente estas claves, ni una más. */
const son = (o: Campos, ...claves: string[]): boolean => Object.keys(o).length === claves.length && claves.every((c) => tiene(o, c));
const esInstante = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;
function deLargo(s: unknown, min: number, max: number): s is string {
  const b = deBase64url(s);
  return b !== null && b.length >= min && b.length <= max;
}
export const esDesafio = (s: unknown): s is string => deLargo(s, 32, 32);

const esSesion = (s: unknown): s is string => typeof s === "string" && /^tk1\.[A-Za-z0-9_-]{1,2048}\.[A-Za-z0-9_-]{43}$/.test(s);

/** El pedido de entrar por su forma, con solo sus campos, o null si está mal armado. */
export function leerPedidoDeHuella(c: unknown): PedidoDeHuella | null {
  if (!esObjeto(c) || !son(c, "desafio", "credentialId", "authenticatorData", "clientDataJSON", "firma", "nueva", ...(tiene(c, "sesion") ? ["sesion"] : []))) return null;
  const { desafio, credentialId, authenticatorData, clientDataJSON, firma, nueva, sesion } = c;
  if (sesion !== undefined && !esSesion(sesion)) return null;
  // Una credencial que no es nuestra puede medir hasta 1023 bytes: se contesta que no abre, no que está mal armada.
  if (!esDesafio(desafio) || !deLargo(credentialId, 1, 1023) || !deLargo(authenticatorData, 37, 2048) || !deLargo(clientDataJSON, 1, 1024)) return null;
  if (!deLargo(firma, 8, 72) || typeof nueva !== "boolean") return null;
  return { desafio, credentialId, authenticatorData, clientDataJSON, firma, nueva, ...(sesion === undefined ? {} : { sesion }) };
}

/** Lo que contestó el GET, o null si no es un desafío. */
export function leerDesafioDeHuella(c: unknown): DesafioDeHuella | null {
  return esObjeto(c) && esDesafio(c.desafio) && esInstante(c.vence) ? { desafio: c.desafio, vence: c.vence } : null;
}

const esCodigo = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f]{64}$/.test(s);
/** La entrada que contestó el POST, o null si le falta algo. */
export function leerEntradaConHuella(c: unknown): EntradaConHuella | null {
  if (!esObjeto(c)) return null;
  const { sesion, vence, sujeto, nombre, deGoogle, premio } = c;
  if (!esSesion(sesion) || !esInstante(vence)) return null;
  if (!esCodigo(sujeto) || typeof nombre !== "string" || nombre.length > 200 || (deGoogle !== undefined && !esCodigo(deGoogle))) return null;
  // Un pase que no se entiende no deja a nadie afuera: se entra sin él.
  const conPase = typeof premio === "string" && /^h1\.[0-9a-zA-Z._-]{1,250}$/.test(premio) ? { premio } : {};
  return { sesion, vence, sujeto, nombre, ...(deGoogle === undefined ? {} : { deGoogle }), ...conPase };
}

/** El motivo de una respuesta que no es 200, si viene con el estado que le toca. Si no, null. */
export function leerMotivoDeHuella(estado: number, c: unknown): MotivoDeHuella | null {
  const motivo = esObjeto(c) ? c.motivo : null;
  return typeof motivo === "string" && tiene(ERRORES_DE_HUELLA, motivo) && ERRORES_DE_HUELLA[motivo as MotivoDeHuella] === estado ? (motivo as MotivoDeHuella) : null;
}

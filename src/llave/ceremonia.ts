/**
 * La ceremonia de WebAuthn de la llave, escrita directa con `navigator.credentials` (como `src/stellar/passkey.ts`) y sin el
 * kit: registrar la passkey (sin crear la cuenta: eso lo hace el portero) y pedir el desbloqueo que firma el sello.
 *
 * - Registrar: solo P-256 (ES256), en el aparato (`platform`), descubrible y con verificación de la persona, sin atestación,
 *   y con `excludeCredentials` con las credenciales activas de la persona: si este aparato ya tiene una, el navegador no crea
 *   otra (`ya-tiene`, la pantalla P2b). Lo que vuelve se revisa acá antes de mandarlo (decisión 4): el JSON del cliente de
 *   una creación con el desafío pedido y un origen de la lista, el hash del RP ID, las banderas, la credencial de los datos
 *   del autenticador igual a la que devolvió el navegador, y una llave que es un punto de P-256. Una credencial de más de 191
 *   bytes no se manda (el contrato admite 256 de datos del firmante: 65 de la llave y 191 de la credencial).
 * - Desbloquear: `navigator.credentials.get` con el desafío, el RP ID, verificación obligatoria y `allowCredentials` siempre
 *   puesto (la passkey del proveedor comparte el RP ID y nunca aparece). `pedirDesbloqueo` llama a `get` en el momento, sin
 *   ninguna espera antes: así puede ser la primera instrucción del toque. Tiene el mismo tope duro que el registro. Dice que la
 *   llave es de este aparato: sin eso, si la persona la borró, Windows le pide una llave USB en pleno sorteo (#792).
 */
import { hash } from "@stellar/stellar-sdk/base";
import { ErrorDeCbor, leerCbor, leerCborEntero } from "./cbor";
import { LARGO_LLAVE, MAX_CREDENCIAL_BYTES, aBase64url, deBase64url } from "./contrato-portero";
import { BANDERA_PRESENCIA, BANDERA_PUEDE_RESPALDARSE, BANDERA_RESPALDADA, BANDERA_VERIFICACION, esPuntoP256 } from "./firma";
import { plazoDe } from "./plazo";
import type { RpDeLaLlave } from "./rp";

export const CODIGOS_DE_CEREMONIA = ["cancelada", "ya-tiene", "no-puede", "rp", "credencial-larga", "llave", "registro", "otra-credencial", "desbloqueo"] as const;
export type CodigoDeCeremonia = (typeof CODIGOS_DE_CEREMONIA)[number];

/**
 * Lo que salió mal en la ceremonia, con un código fijo y sin datos. `huerfana` dice que el navegador YA creó la passkey en el
 * aparato y lo que devolvió no pasó la revisión: quedó una passkey sin cuenta, que la persona tiene que borrar.
 */
export class ErrorDeCeremonia extends Error {
  readonly codigo: CodigoDeCeremonia;
  readonly huerfana: boolean;
  constructor(codigo: CodigoDeCeremonia, huerfana = false) {
    super(`ceremonia-${codigo}`);
    this.name = "ErrorDeCeremonia";
    this.codigo = codigo;
    this.huerfana = huerfana;
  }
}

/** Los errores del navegador que se pasan solos: el sistema ocupado, otro pedido a medias, un corte. */
const SE_PASAN_SOLOS: readonly string[] = ["UnknownError", "OperationError", "NetworkError", "TimeoutError"];

/**
 * Lo que lanza WebAuthn, por su nombre. Cancelar y que el sistema no deje dan el mismo NotAllowedError, así que los dos son
 * `cancelada`: la pantalla de fallo es la misma (F1) y al segundo seguido ofrece la otra forma. SecurityError es que la llave no va con
 * la dirección de esta página: es `rp`, porque probar de nuevo no lo cambia. Lo que se pasa solo (`SE_PASAN_SOLOS`) es `desbloqueo`: se
 * prueba de nuevo y no dice que el aparato no sirve (#792). Lo demás, al crear, sale igual cada vez: es `registro`, con su código y la
 * otra forma a la vista desde la primera.
 */
export function deErrorDelNavegador(e: unknown, enCrear: boolean): ErrorDeCeremonia {
  if (e instanceof ErrorDeCeremonia) return e;
  const nombre = typeof e === "object" && e !== null && "name" in e ? String((e as { name: unknown }).name) : "";
  if (enCrear && nombre === "InvalidStateError") return new ErrorDeCeremonia("ya-tiene");
  if (nombre === "NotAllowedError" || nombre === "AbortError") return new ErrorDeCeremonia("cancelada");
  if (nombre === "NotSupportedError") return new ErrorDeCeremonia("no-puede");
  if (nombre === "SecurityError") return new ErrorDeCeremonia("rp");
  return new ErrorDeCeremonia(enCrear && !SE_PASAN_SOLOS.includes(nombre) ? "registro" : "desbloqueo");
}

/** ES256: ECDSA sobre P-256 con SHA-256, la única curva que verifica la cuenta. */
export const ALG_ES256 = -7;
/** Los datos del autenticador traen la credencial y su llave. */
const BANDERA_DATOS_DE_CREDENCIAL = 0x40;
/** Los datos del autenticador traen extensiones al final. */
const BANDERA_EXTENSIONES = 0x80;
/** El comienzo de una llave pública P-256 sin comprimir en SPKI (lo que da `getPublicKey()`): 26 bytes fijos y los 65. */
const PREFIJO_SPKI_P256 = "3059301306072a8648ce3d020106082a8648ce3d030107034200";

const hex = (b: Uint8Array): string => Array.from(b, (n) => n.toString(16).padStart(2, "0")).join("");
const iguales = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((x, i) => x === b[i]);
/** Una copia con su propio ArrayBuffer: lo que piden las opciones de WebAuthn. */
const propia = (b: Uint8Array): Uint8Array<ArrayBuffer> => new Uint8Array(b);
const bytesDe = (x: unknown): Uint8Array | null => (x instanceof ArrayBuffer ? new Uint8Array(x) : ArrayBuffer.isView(x) ? new Uint8Array(x.buffer, x.byteOffset, x.byteLength) : null);

export interface PedidoDeRegistro {
  rp: RpDeLaLlave;
  nombreVisible: string;
  /** Las credenciales activas de la persona: si el aparato ya tiene una, no se crea otra. */
  excluir: readonly Uint8Array[];
  desafio: Uint8Array;
  idDeUsuario: Uint8Array;
  tiempoMs: number;
}

/** Las opciones de `navigator.credentials.create`. */
export function opcionesDeRegistro(p: PedidoDeRegistro): PublicKeyCredentialCreationOptions {
  return {
    challenge: propia(p.desafio),
    rp: { id: p.rp.rpId, name: "Tinkazo" },
    user: { id: propia(p.idDeUsuario), name: p.nombreVisible, displayName: p.nombreVisible },
    pubKeyCredParams: [{ type: "public-key", alg: ALG_ES256 }],
    authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "required", requireResidentKey: true, userVerification: "required" },
    attestation: "none",
    excludeCredentials: p.excluir.map((id) => ({ type: "public-key" as const, id: propia(id) })),
    timeout: p.tiempoMs,
    // Que la llave pueda dar una clave propia (`prf`). Hoy no se usa ni se guarda: se pide ahora porque a una llave que ya nació puede que
    // no se le pueda agregar. El aparato que no lo conoce, no lo mira.
    ...(import.meta.env.VITE_PERMISO === "1" ? { extensions: { prf: {} } as AuthenticationExtensionsClientInputs } : {}),
  };
}

/** Lo que devuelve el navegador al crear, en la forma mínima que se lee. */
export interface CredencialCreada {
  rawId: ArrayBuffer;
  id?: string;
  response: {
    clientDataJSON: ArrayBuffer;
    attestationObject?: ArrayBuffer;
    getAuthenticatorData?: () => ArrayBuffer;
    getPublicKey?: () => ArrayBuffer | null;
    getPublicKeyAlgorithm?: () => number;
  };
}

/** Una passkey recién registrada, revisada y lista para mandar a crear la cuenta. */
export interface RegistroDeLlave {
  credencial: Uint8Array;
  /** La credencial en base64url. */
  credentialId: string;
  /** La llave pública P-256 sin comprimir: 65 bytes. */
  llave: Uint8Array;
  clientDataJSON: Uint8Array;
  authenticatorData: Uint8Array;
}

/** El JSON del cliente, si es un objeto. */
function jsonDelCliente(bytes: Uint8Array): Record<string, unknown> | null {
  try {
    const o: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    return typeof o === "object" && o !== null && !Array.isArray(o) ? (o as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** La llave de la credencial en COSE: EC2 (1: 2), ES256 (3: −7), P-256 (−1: 1) y x e y de 32 bytes. */
function llaveDeCose(cose: unknown): Uint8Array {
  if (!(cose instanceof Map)) throw new ErrorDeCeremonia("llave");
  const x = cose.get(-2);
  const y = cose.get(-3);
  if (cose.get(1) !== 2 || cose.get(3) !== ALG_ES256 || cose.get(-1) !== 1 || !(x instanceof Uint8Array) || !(y instanceof Uint8Array) || x.length !== 32 || y.length !== 32) {
    throw new ErrorDeCeremonia("llave");
  }
  const llave = new Uint8Array(LARGO_LLAVE);
  llave[0] = 0x04;
  llave.set(x, 1);
  llave.set(y, 33);
  if (!esPuntoP256(llave)) throw new ErrorDeCeremonia("llave");
  return llave;
}

/** Los datos del autenticador de una creación: el hash del RP ID, las banderas, la credencial y su llave. */
export function leerDatosDeCreacion(datos: Uint8Array, rpId: string): { credencial: Uint8Array; llave: Uint8Array } {
  if (datos.length < 55) throw new ErrorDeCeremonia("registro");
  if (!iguales(datos.subarray(0, 32), hash(new TextEncoder().encode(rpId)))) throw new ErrorDeCeremonia("rp");
  const banderas = datos[32] ?? 0;
  if ((banderas & BANDERA_PRESENCIA) === 0 || (banderas & BANDERA_VERIFICACION) === 0 || (banderas & BANDERA_DATOS_DE_CREDENCIAL) === 0) throw new ErrorDeCeremonia("registro");
  // Respaldada sin poder respaldarse (BS sin BE): el verificador de la cuenta la rechazaría en cada sello (error 3118).
  if ((banderas & BANDERA_RESPALDADA) !== 0 && (banderas & BANDERA_PUEDE_RESPALDARSE) === 0) throw new ErrorDeCeremonia("registro");
  // 32 del hash, 1 de banderas, 4 del contador, 16 del modelo del autenticador y 2 del largo de la credencial.
  const largo = ((datos[53] ?? 0) << 8) | (datos[54] ?? 0);
  const inicio = 55;
  if (largo < 1 || inicio + largo > datos.length) throw new ErrorDeCeremonia("registro");
  const credencial = datos.slice(inicio, inicio + largo);
  let fin: number;
  let llave: Uint8Array;
  try {
    const cose = leerCbor(datos, inicio + largo);
    llave = llaveDeCose(cose.valor);
    fin = cose.fin;
  } catch (e) {
    if (e instanceof ErrorDeCeremonia) throw e;
    if (e instanceof ErrorDeCbor) throw new ErrorDeCeremonia("llave");
    throw new ErrorDeCeremonia("registro");
  }
  if ((banderas & BANDERA_EXTENSIONES) !== 0) {
    try {
      fin = leerCbor(datos, fin).fin;
    } catch {
      throw new ErrorDeCeremonia("registro");
    }
  }
  if (fin !== datos.length) throw new ErrorDeCeremonia("registro");
  return { credencial, llave };
}

/** Los datos del autenticador de una creación: los que da el navegador, o los del objeto de atestación. */
function datosDeLaCreacion(r: CredencialCreada["response"]): Uint8Array {
  if (typeof r.getAuthenticatorData === "function") {
    const d = bytesDe(r.getAuthenticatorData());
    if (d) return d;
  }
  const objeto = bytesDe(r.attestationObject);
  if (!objeto) throw new ErrorDeCeremonia("registro");
  let atestacion: unknown;
  try {
    atestacion = leerCborEntero(objeto);
  } catch {
    throw new ErrorDeCeremonia("registro");
  }
  const datos = atestacion instanceof Map ? atestacion.get("authData") : null;
  if (!(datos instanceof Uint8Array)) throw new ErrorDeCeremonia("registro");
  return datos;
}

/** Lo que devolvió el navegador al crear, revisado (ver el comentario del archivo). */
export function leerRegistro(c: CredencialCreada, e: { rp: RpDeLaLlave; desafio: Uint8Array }): RegistroDeLlave {
  const credencial = bytesDe(c.rawId);
  if (!credencial || credencial.length < 1) throw new ErrorDeCeremonia("registro");
  if (credencial.length > MAX_CREDENCIAL_BYTES) throw new ErrorDeCeremonia("credencial-larga");
  const credentialId = aBase64url(credencial);
  if (c.id !== undefined && c.id !== credentialId) throw new ErrorDeCeremonia("registro");
  const clientDataJSON = bytesDe(c.response.clientDataJSON);
  const cliente = clientDataJSON ? jsonDelCliente(clientDataJSON) : null;
  if (!clientDataJSON || !cliente) throw new ErrorDeCeremonia("registro");
  if (cliente.type !== "webauthn.create" || cliente.challenge !== aBase64url(e.desafio) || cliente.crossOrigin === true) throw new ErrorDeCeremonia("registro");
  if (typeof cliente.origin !== "string" || !e.rp.origenes.includes(cliente.origin)) throw new ErrorDeCeremonia("rp");
  const authenticatorData = datosDeLaCreacion(c.response);
  const leidos = leerDatosDeCreacion(authenticatorData, e.rp.rpId);
  if (!iguales(leidos.credencial, credencial)) throw new ErrorDeCeremonia("registro");
  // Si el navegador también da la llave en SPKI y el algoritmo, tienen que decir lo mismo.
  if (typeof c.response.getPublicKeyAlgorithm === "function" && c.response.getPublicKeyAlgorithm() !== ALG_ES256) throw new ErrorDeCeremonia("llave");
  if (typeof c.response.getPublicKey === "function") {
    const spki = bytesDe(c.response.getPublicKey());
    if (spki && (spki.length !== 91 || hex(spki.subarray(0, 26)) !== PREFIJO_SPKI_P256 || !iguales(spki.subarray(26), leidos.llave))) throw new ErrorDeCeremonia("llave");
  }
  return { credencial, credentialId, llave: leidos.llave, clientDataJSON, authenticatorData };
}

/** Lo que hace falta del navegador: así una prueba pone el suyo. */
export type Credenciales = Pick<CredentialsContainer, "create" | "get">;
type Azar = Pick<Crypto, "getRandomValues">;

export interface OpcionesDeRegistro {
  rp: RpDeLaLlave;
  nombreVisible: string;
  /** Las credenciales activas de la persona, en base64url (las del portero). */
  excluir: readonly string[];
  /** El desafío del registro. Sin él, 32 bytes al azar: el registro sin atestación no prueba nada con él. */
  desafio?: Uint8Array;
  tiempoMs?: number;
  credenciales?: Credenciales;
  azar?: Azar;
  /**
   * Si el tope duro venció y el navegador igual crea la passkey (justo después, o sin mirar la señal): quedó en el aparato
   * una passkey sin cuenta. Se llama con su credencial en base64url, o null si no se lee.
   */
  alLlegarTarde?: (credentialId: string | null) => void;
}

/** La credencial de lo que devolvió `create`, en base64url, o null si no se lee. */
function credencialDe(c: Credential): string | null {
  const bytes = bytesDe((c as unknown as { rawId?: unknown }).rawId);
  return bytes && bytes.length > 0 ? aBase64url(bytes) : null;
}

/**
 * Cuánto más que el tiempo pedido se espera al registro: el tope duro. El tiempo de WebAuthn es una pista que algunos
 * navegadores no respetan, y hay diálogos que se cierran sin rechazar.
 */
export const MARGEN_DEL_TOPE_DEL_REGISTRO_MS = 10_000;

/** Una promesa que se rechaza cuando `signal` se corta. */
function alCortarse(signal: AbortSignal): Promise<never> {
  return new Promise((_, rechazar) => signal.addEventListener("abort", () => rechazar(signal.reason), { once: true }));
}

/**
 * Registra la passkey de este aparato y la devuelve revisada. No crea la cuenta. Tiene tope duro: el tiempo pedido más
 * 10 s. Al vencer se corta el pedido con su señal (`plazo.ts`) y, aunque el navegador no conteste nunca, el registro termina
 * como cancelado: así la preparación termina y suelta su marca. Si después el navegador igual entrega una passkey, se avisa
 * con `alLlegarTarde`: no se pierde sin quedar anotada.
 */
export async function registrarLlave(o: OpcionesDeRegistro): Promise<RegistroDeLlave> {
  const azar = o.azar ?? globalThis.crypto;
  const credenciales = o.credenciales ?? globalThis.navigator.credentials;
  const desafio = o.desafio ?? azar.getRandomValues(new Uint8Array(32));
  const excluir = o.excluir.map(deBase64url).filter((b): b is Uint8Array => b !== null && b.length > 0);
  // El id de usuario es al azar en cada registro, a propósito, y tiene que seguir así. Uno fijo por persona haría que el
  // gestor de contraseñas reemplace la passkey que la persona ya tiene en este RP ID por la nueva: la cuenta que ya nació
  // con la vieja quedaría sin su llave. Que el aparato no cree otra lo decide excludeCredentials, no el id.
  const idDeUsuario = azar.getRandomValues(new Uint8Array(16));
  const tiempoMs = o.tiempoMs ?? 120_000;
  const opciones = opcionesDeRegistro({ rp: o.rp, nombreVisible: o.nombreVisible, excluir, desafio, idDeUsuario, tiempoMs });
  // Todo sincrónico hasta `create`: el reloj del tope no es una espera.
  const plazo = plazoDe(tiempoMs + MARGEN_DEL_TOPE_DEL_REGISTRO_MS);
  let pedido: Promise<Credential | null> | null = null;
  let creada: Credential | null;
  try {
    pedido = credenciales.create({ publicKey: opciones, signal: plazo.signal });
    creada = await Promise.race([pedido, alCortarse(plazo.signal)]);
  } catch (e) {
    if (!plazo.signal.aborted) throw deErrorDelNavegador(e, true);
    // Venció el tope. El navegador pudo crearla igual: si la entrega tarde, quedó una passkey sin cuenta y se avisa.
    void pedido?.then(
      (tarde) => {
        if (tarde) o.alLlegarTarde?.(credencialDe(tarde));
      },
      () => undefined,
    );
    throw new ErrorDeCeremonia("cancelada");
  } finally {
    plazo.soltar();
  }
  if (!creada) throw new ErrorDeCeremonia("cancelada");
  // Desde acá la passkey ya existe en el aparato: si lo que devolvió no pasa la revisión, quedó una sin cuenta (huérfana).
  try {
    return leerRegistro(creada as unknown as CredencialCreada, { rp: o.rp, desafio });
  } catch (e) {
    throw new ErrorDeCeremonia(e instanceof ErrorDeCeremonia ? e.codigo : "registro", true);
  }
}

/** Un desbloqueo, en bytes: la credencial que contestó, los datos del autenticador, el JSON del cliente y la firma en DER. */
export interface DesbloqueoLeido {
  credencial: Uint8Array;
  authenticatorData: Uint8Array;
  clientDataJSON: Uint8Array;
  der: Uint8Array;
}

export interface PedidoDeDesbloqueo {
  rpId: string;
  /** Las credenciales que se aceptan: una (la de este aparato, al sellar) o las activas de la persona (P2b). */
  permitidas: readonly Uint8Array[];
  desafio: Uint8Array;
  tiempoMs: number;
  credenciales?: Credenciales;
  /** Corta el pedido antes de tiempo: termina como cancelado. */
  corte?: AbortSignal;
}

/** Lo que devolvió `get`, leído; la credencial tiene que ser una de las permitidas. */
function leerDesbloqueo(c: Credential | null, permitidas: readonly Uint8Array[]): DesbloqueoLeido {
  if (!c) throw new ErrorDeCeremonia("cancelada");
  const cred = c as unknown as { rawId?: unknown; response?: { authenticatorData?: unknown; clientDataJSON?: unknown; signature?: unknown } };
  const credencial = bytesDe(cred.rawId);
  if (!credencial || !permitidas.some((p) => iguales(p, credencial))) throw new ErrorDeCeremonia("otra-credencial");
  const authenticatorData = bytesDe(cred.response?.authenticatorData);
  const clientDataJSON = bytesDe(cred.response?.clientDataJSON);
  const der = bytesDe(cred.response?.signature);
  if (!authenticatorData || !clientDataJSON || !der) throw new ErrorDeCeremonia("desbloqueo");
  return { credencial: Uint8Array.from(credencial), authenticatorData: Uint8Array.from(authenticatorData), clientDataJSON: Uint8Array.from(clientDataJSON), der: Uint8Array.from(der) };
}

/** Cuánto más que el tiempo pedido se espera al desbloqueo: el tope duro, como el del registro. */
export const MARGEN_DEL_TOPE_DEL_DESBLOQUEO_MS = MARGEN_DEL_TOPE_DEL_REGISTRO_MS;

/**
 * Pide el desbloqueo. Llama a `navigator.credentials.get` en el momento, antes de devolver: no es una función asíncrona a
 * propósito, para que en el toque de Sellar sea la primera instrucción que espera algo. Tiene tope duro, como el registro:
 * el tiempo pedido más 10 s. Al vencer se corta el pedido con su señal y, aunque el navegador no conteste nunca, el
 * desbloqueo termina como cancelado. Una aserción que llegue después se descarta, y nunca se pide otra sola.
 */
export function pedirDesbloqueo(p: PedidoDeDesbloqueo): Promise<DesbloqueoLeido> {
  if (p.permitidas.length === 0) return Promise.reject(new ErrorDeCeremonia("otra-credencial"));
  const credenciales = p.credenciales ?? globalThis.navigator.credentials;
  // Todo sincrónico hasta `get`: el reloj del tope no es una espera.
  const plazo = plazoDe(p.tiempoMs + MARGEN_DEL_TOPE_DEL_DESBLOQUEO_MS, p.corte);
  let pedido: Promise<Credential | null>;
  try {
    // `hints` todavía no está en los tipos de todos los navegadores: el que no lo conoce, no lo mira.
    const publicKey: PublicKeyCredentialRequestOptions & { hints: string[] } = {
      challenge: propia(p.desafio),
      rpId: p.rpId,
      allowCredentials: p.permitidas.map((id) => ({ type: "public-key" as const, id: propia(id), transports: ["internal" as const] })),
      hints: ["client-device"],
      userVerification: "required",
      timeout: p.tiempoMs,
    };
    pedido = credenciales.get({ publicKey, signal: plazo.signal });
  } catch (e) {
    plazo.soltar();
    return Promise.reject(deErrorDelNavegador(e, false));
  }
  // Lo que el navegador entregue o rechace después del tope no le llega a nadie.
  pedido.catch(() => undefined);
  return Promise.race([pedido, alCortarse(plazo.signal)]).then(
    (c) => {
      plazo.soltar();
      return leerDesbloqueo(c, p.permitidas);
    },
    (e: unknown) => {
      plazo.soltar();
      throw plazo.signal.aborted ? new ErrorDeCeremonia("cancelada") : deErrorDelNavegador(e, false);
    },
  );
}

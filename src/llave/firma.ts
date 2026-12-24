/**
 * La firma de la passkey sobre la entrada del sello, la parte pura: el resumen que firma la passkey, su preimagen, la forma
 * de la firma y el paso de DER a 64 bytes con s bajo. Con el SDK 17 del sitio, sin el kit y sin red: lo importan el sitio,
 * para firmar y revisar antes de mandar, y el portero, para leer lo que llega.
 *
 * Es el esquema preimage-v1 del código de la cuenta (`CODIGO_CUENTA`, stellar-accounts v0.8.0):
 *
 *   carga     = sha256(XDR(HashIdPreimage de la entrada, con el vencimiento y la passphrase de la red))
 *   preimagen = mapa { account: la C, context_rule_ids: [0], signature_payload: carga }   (en ese orden, el de las claves)
 *   resumen   = sha256(XDR(preimagen))   es el desafío que firma la passkey
 *
 * La firma que lleva la entrada es el mapa { context_rule_ids: [0], signers: { External(verificador, llave y credencial):
 * bytes } }, y esos bytes son el XDR del mapa { authenticator_data, client_data, signature } con la firma P-256 en 64 bytes
 * y s bajo. Las pruebas de vectores (`firma.test.ts`) exigen los mismos bytes que `computeEntryAuthDigest` y
 * `signAuthEntryWithSigners` del kit 0.10.0, con credenciales V1 y V2. El juez final es la simulación de la red.
 */
import { Address, StrKey, buildAuthorizationEntryPreimage, hash, xdr } from "@stellar/stellar-sdk/base";
import { LARGO_LLAVE, MAX_CREDENCIAL_BYTES, aBase64url } from "./contrato-portero";

/** Las reglas de contexto que se firman: solo la 0, la Default con la que nace la cuenta. */
export const REGLAS_DE_CONTEXTO: readonly number[] = Object.freeze([0]);
/** El orden de la curva P-256 (n). */
export const ORDEN_P256 = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
const MITAD_DEL_ORDEN = ORDEN_P256 / 2n;
/** El primo del cuerpo de P-256 (p) y el coeficiente b de su ecuación, y² = x³ − 3x + b. */
const PRIMO_P256 = 0xffffffff00000001000000000000000000000000ffffffffffffffffffffffffn;
const B_P256 = 0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604bn;
/**
 * Las banderas de los datos del autenticador que mira el verificador WebAuthn de la cuenta (`webauthn.rs` de stellar-accounts,
 * la revisión 1e513890 de los verificadores desplegados): la persona estuvo (UP) y se verificó (UV), y una credencial
 * respaldada (BS) tiene que poder respaldarse (BE). BS sin BE es el error 3118 del verificador.
 */
export const BANDERA_PRESENCIA = 0x01;
export const BANDERA_VERIFICACION = 0x04;
export const BANDERA_PUEDE_RESPALDARSE = 0x08;
export const BANDERA_RESPALDADA = 0x10;
/** Lo más largo que acepta el verificador para el JSON del cliente (`CLIENT_DATA_MAX_LEN`, el error 3111). */
export const MAX_JSON_DEL_CLIENTE = 1024;
/** Lo más que se acepta de vencimiento: es un u32 en la entrada. */
const MAX_LEDGER = 0xffffffff;

/** Lo que no se puede firmar o leer, con un código fijo y sin datos. */
export class ErrorDeFirma extends Error {
  readonly codigo: string;
  constructor(codigo: string) {
    super(`firma-${codigo}`);
    this.name = "ErrorDeFirma";
    this.codigo = codigo;
  }
}

export type TipoDeCredencial = "v1" | "v2";

/** Las credenciales de dirección de una entrada, V1 o V2, con su tipo. null para cualquier otra (cuenta de origen o delegadas). */
export function credencialesDe(entrada: xdr.SorobanAuthorizationEntry): { tipo: TipoDeCredencial; credenciales: xdr.SorobanAddressCredentials } | null {
  const c = entrada.credentials;
  if (c.type === "sorobanCredentialsAddress") return { tipo: "v1", credenciales: c.address };
  if (c.type === "sorobanCredentialsAddressV2") return { tipo: "v2", credenciales: c.addressV2 };
  return null;
}

/** La cuenta de contrato (C…) de unas credenciales. Cualquier otra dirección (una G, una C con mux) no es una cuenta de sellar. */
export function cuentaDe(credenciales: xdr.SorobanAddressCredentials): string {
  if (credenciales.address.type !== "scAddressTypeContract") throw new ErrorDeFirma("cuenta");
  return Address.fromScAddress(credenciales.address).toString();
}

const simbolo = (s: string) => xdr.ScVal.scvSymbol(s);
const campo = (clave: string, valor: xdr.ScVal) => new xdr.ScMapEntry({ key: simbolo(clave), val: valor });
const reglasScVal = (reglas: readonly number[]) => xdr.ScVal.scvVec(reglas.map((r) => xdr.ScVal.scvU32(r)));

function comprobarVencimiento(vence: number): void {
  if (!Number.isSafeInteger(vence) || vence < 1 || vence > MAX_LEDGER) throw new ErrorDeFirma("vencimiento");
}

/** La preimagen que firma la cuenta: el mapa `{account, context_rule_ids, signature_payload}`, con las claves en ese orden. */
export function preimagenDeResumen(cuenta: string, carga: Uint8Array, reglas: readonly number[] = REGLAS_DE_CONTEXTO): xdr.ScVal {
  if (!StrKey.isValidContract(cuenta)) throw new ErrorDeFirma("cuenta");
  if (carga.length !== 32) throw new ErrorDeFirma("carga");
  return xdr.ScVal.scvMap([
    campo("account", xdr.ScVal.scvAddress(Address.fromString(cuenta).toScAddress())),
    campo("context_rule_ids", reglasScVal(reglas)),
    campo("signature_payload", xdr.ScVal.scvBytes(carga)),
  ]);
}

export interface ResumenDeEntrada {
  /** La cuenta de la entrada (C…). */
  cuenta: string;
  /** sha256 de la preimagen de la entrada: la `signature_payload` que recibe la cuenta. */
  carga: Uint8Array;
  /** El mapa que se resume. */
  preimagen: xdr.ScVal;
  /** sha256 del XDR de la preimagen: el desafío que firma la passkey (32 bytes). */
  resumen: Uint8Array;
}

/**
 * El resumen que firma la passkey para esta entrada, con el vencimiento `vence` (un ledger) y la passphrase de la red. Sirve
 * para V1 y V2: el SDK arma la preimagen que corresponde a cada una (la V2 ata además la dirección). La entrada no cambia. Con
 * `reglas`, el resumen de una firma hecha con el permiso por horas (`permiso.ts`), que nombra su regla y no la 0.
 */
export function resumenDeEntrada(entrada: xdr.SorobanAuthorizationEntry, vence: number, passphrase: string, reglas: readonly number[] = REGLAS_DE_CONTEXTO): ResumenDeEntrada {
  const c = credencialesDe(entrada);
  if (!c) throw new ErrorDeFirma("credencial");
  comprobarVencimiento(vence);
  const cuenta = cuentaDe(c.credenciales);
  const carga = hash(buildAuthorizationEntryPreimage(entrada, vence, passphrase).toXdr());
  const preimagen = preimagenDeResumen(cuenta, carga, reglas);
  return { cuenta, carga, preimagen, resumen: hash(preimagen.toXdr()) };
}

/** Un entero sin signo, big endian, desde sus bytes. */
function entero(bytes: Uint8Array): bigint {
  let n = 0n;
  for (const b of bytes) n = (n << 8n) | BigInt(b);
  return n;
}

/** Un entero a 32 bytes big endian. */
function a32Bytes(n: bigint): Uint8Array {
  const salida = new Uint8Array(32);
  let x = n;
  for (let i = 31; i >= 0; i--) {
    salida[i] = Number(x & 0xffn);
    x >>= 8n;
  }
  return salida;
}

/** `x` mod `m`, siempre entre 0 y m − 1. */
const modulo = (x: bigint, m: bigint): bigint => ((x % m) + m) % m;

/**
 * Si estos bytes son una llave pública P-256 sin comprimir que de verdad está en la curva: 65 bytes, el 04 delante, x e y
 * menores que p, y y² = x³ − 3x + b. Sin WebCrypto (es síncrono) y sin el kit.
 */
export function esPuntoP256(llave: Uint8Array): boolean {
  if (llave.length !== LARGO_LLAVE || llave[0] !== 0x04) return false;
  const x = entero(llave.subarray(1, 33));
  const y = entero(llave.subarray(33, 65));
  if (x >= PRIMO_P256 || y >= PRIMO_P256) return false;
  const izquierda = modulo(y * y, PRIMO_P256);
  const derecha = modulo(x * x * x - 3n * x + B_P256, PRIMO_P256);
  return izquierda === derecha;
}

/** Si una firma de 64 bytes `r || s` tiene r y s entre 1 y n − 1, y s bajo (s ≤ n/2): la única forma que sale de `derA64`. */
export function firmaCompactaValida(firma: Uint8Array): boolean {
  if (firma.length !== 64) return false;
  const r = entero(firma.subarray(0, 32));
  const s = entero(firma.subarray(32, 64));
  return r >= 1n && r < ORDEN_P256 && s >= 1n && s <= MITAD_DEL_ORDEN;
}

/**
 * Si los bytes de un INTEGER de DER están en su forma estricta: no negativo (el bit alto del primer byte apagado) y sin un
 * cero delante que sobre (el cero de signo vale solo si el byte siguiente tiene el bit alto prendido).
 */
function enteroDerEstricto(bytes: Uint8Array): "bien" | "negativo" | "relleno" {
  const primero = bytes[0] ?? 0;
  if ((primero & 0x80) !== 0) return "negativo";
  if (bytes.length > 1 && primero === 0x00 && ((bytes[1] ?? 0) & 0x80) === 0) return "relleno";
  return "bien";
}

/**
 * La firma ECDSA en DER que da WebAuthn, como 64 bytes `r || s` con s bajo (s ≤ n/2), que es lo que exige la red. Rechaza lo
 * mismo que rechaza el kit (largos cortos, etiquetas que no son 0x30 y 0x02, r y s de 1 a 33 bytes que no ocupan el sobre
 * entero, r y s fuera de 1 a n − 1) y además es DER estricto, donde el kit es más laxo: un INTEGER negativo (el bit alto del
 * primer byte prendido, como `02 01 80`) o con un cero delante que sobra (`02 02 00 01`) también lanza. Un autenticador de
 * verdad escribe siempre la forma estricta. Cualquier otra cosa lanza.
 */
export function derA64(der: Uint8Array): Uint8Array {
  const mala = (codigo: string) => new ErrorDeFirma(`der-${codigo}`);
  if (der.length < 8) throw mala("corta");
  if (der[0] !== 0x30) throw mala("secuencia");
  const total = der[1] ?? 0;
  if (total >= 0x80) throw mala("largo-largo");
  if (total !== der.length - 2) throw mala("largo");
  if (der[2] !== 0x02) throw mala("r-etiqueta");
  const largoR = der[3] ?? 0;
  if (largoR < 1 || largoR > 33) throw mala("r-largo");
  if (4 + largoR + 2 > der.length) throw mala("r-sobra");
  const bytesR = der.subarray(4, 4 + largoR);
  const formaR = enteroDerEstricto(bytesR);
  if (formaR !== "bien") throw mala(`r-${formaR}`);
  const r = entero(bytesR);
  const etiquetaS = 4 + largoR;
  if (der[etiquetaS] !== 0x02) throw mala("s-etiqueta");
  const largoS = der[etiquetaS + 1] ?? 0;
  if (largoS < 1 || largoS > 33) throw mala("s-largo");
  if (etiquetaS + 2 + largoS !== der.length) throw mala("s-fin");
  const bytesS = der.subarray(etiquetaS + 2);
  const formaS = enteroDerEstricto(bytesS);
  if (formaS !== "bien") throw mala(`s-${formaS}`);
  let s = entero(bytesS);
  if (r < 1n || r >= ORDEN_P256) throw mala("r-rango");
  if (s < 1n || s >= ORDEN_P256) throw mala("s-rango");
  if (s > MITAD_DEL_ORDEN) s = ORDEN_P256 - s;
  const salida = new Uint8Array(64);
  salida.set(a32Bytes(r), 0);
  salida.set(a32Bytes(s), 32);
  return salida;
}

/** Lo que devuelve WebAuthn al desbloquear, ya en bytes, con la firma en 64 bytes. */
export interface PartesDeWebAuthn {
  authenticatorData: Uint8Array;
  clientDataJSON: Uint8Array;
  /** La firma P-256 en 64 bytes `r || s`, con s bajo (`derA64`). */
  firma: Uint8Array;
}

/** Los bytes del firmante: el XDR del mapa `{authenticator_data, client_data, signature}`, en ese orden. */
export function bytesDelFirmante(p: PartesDeWebAuthn): Uint8Array {
  if (p.firma.length !== 64) throw new ErrorDeFirma("firma-64");
  return xdr.ScVal.scvMap([
    campo("authenticator_data", xdr.ScVal.scvBytes(p.authenticatorData)),
    campo("client_data", xdr.ScVal.scvBytes(p.clientDataJSON)),
    campo("signature", xdr.ScVal.scvBytes(p.firma)),
  ]).toXdr();
}

/** La llave y la credencial juntas: los datos del firmante externo (65 bytes de la llave y después la credencial). */
export function datosDelFirmante(llave: Uint8Array, credencial: Uint8Array): Uint8Array {
  if (llave.length !== LARGO_LLAVE || llave[0] !== 0x04) throw new ErrorDeFirma("llave");
  if (credencial.length < 1 || credencial.length > MAX_CREDENCIAL_BYTES) throw new ErrorDeFirma("credencial");
  const datos = new Uint8Array(llave.length + credencial.length);
  datos.set(llave, 0);
  datos.set(credencial, llave.length);
  return datos;
}

/** El firmante de la cuenta como clave del mapa: `External(verificador, llave y credencial)`, el vector de tres. */
export function firmanteExterno(verificador: string, llave: Uint8Array, credencial: Uint8Array): xdr.ScVal {
  if (!StrKey.isValidContract(verificador)) throw new ErrorDeFirma("verificador");
  return xdr.ScVal.scvVec([simbolo("External"), xdr.ScVal.scvAddress(Address.fromString(verificador).toScAddress()), xdr.ScVal.scvBytes(datosDelFirmante(llave, credencial))]);
}

/** La firma que lleva la entrada: `{context_rule_ids: [0], signers: {firmante: bytes}}`, con un solo firmante. */
export function firmaDeLaEntrada(firmante: xdr.ScVal, bytesFirmante: Uint8Array, reglas: readonly number[] = REGLAS_DE_CONTEXTO): xdr.ScVal {
  return xdr.ScVal.scvMap([campo("context_rule_ids", reglasScVal(reglas)), campo("signers", xdr.ScVal.scvMap([new xdr.ScMapEntry({ key: firmante, val: xdr.ScVal.scvBytes(bytesFirmante) })]))]);
}

/**
 * La misma entrada con el vencimiento y la firma puestos: el mismo tipo de credencial (V1 o V2), la misma dirección, el
 * mismo nonce y la misma raíz. Solo firma una entrada que llega sin firma (`void`): nunca mezcla con otra firma.
 */
export function entradaFirmada(entrada: xdr.SorobanAuthorizationEntry, vence: number, firma: xdr.ScVal): xdr.SorobanAuthorizationEntry {
  const c = credencialesDe(entrada);
  if (!c) throw new ErrorDeFirma("credencial");
  comprobarVencimiento(vence);
  cuentaDe(c.credenciales);
  if (c.credenciales.signature.type !== "scvVoid") throw new ErrorDeFirma("ya-firmada");
  const nuevas = new xdr.SorobanAddressCredentials({ address: c.credenciales.address, nonce: c.credenciales.nonce, signatureExpirationLedger: vence, signature: firma });
  const credenciales = c.tipo === "v1" ? xdr.SorobanCredentials.sorobanCredentialsAddress(nuevas) : xdr.SorobanCredentials.sorobanCredentialsAddressV2(nuevas);
  return new xdr.SorobanAuthorizationEntry({ credentials: credenciales, rootInvocation: entrada.rootInvocation });
}

/** Lo que se necesita para firmar una entrada con la passkey, ya en bytes. `der` es la firma tal como la da WebAuthn. */
export interface FirmaDeLaPasskey {
  verificador: string;
  llave: Uint8Array;
  credencial: Uint8Array;
  authenticatorData: Uint8Array;
  clientDataJSON: Uint8Array;
  der: Uint8Array;
}

/** La entrada firmada con la passkey: firmante, bytes del firmante y firma de la entrada, todo junto. */
export function firmarEntrada(entrada: xdr.SorobanAuthorizationEntry, vence: number, f: FirmaDeLaPasskey): xdr.SorobanAuthorizationEntry {
  const firmante = firmanteExterno(f.verificador, f.llave, f.credencial);
  const bytes = bytesDelFirmante({ authenticatorData: f.authenticatorData, clientDataJSON: f.clientDataJSON, firma: derA64(f.der) });
  return entradaFirmada(entrada, vence, firmaDeLaEntrada(firmante, bytes));
}

// ---------- leer una firma ----------

/** Los bytes de un `scvBytes`, en una copia propia (nunca la memoria del objeto del SDK), o null. */
export const bytesDe = (v: xdr.ScVal | undefined): Uint8Array | null => (v?.type === "scvBytes" ? Uint8Array.from(v.bytes.toBytes()) : null);
export const simboloDe = (v: xdr.ScVal | undefined): string | null => (v?.type === "scvSymbol" ? v.value : null);

/** Un mapa con exactamente estas claves de símbolo, en este orden, o null. */
export function mapaCon(v: xdr.ScVal | undefined, claves: readonly string[]): xdr.ScVal[] | null {
  if (v?.type !== "scvMap" || !v.map || v.map.length !== claves.length) return null;
  const valores: xdr.ScVal[] = [];
  for (const [i, e] of v.map.entries()) {
    if (simboloDe(e.key) !== claves[i]) return null;
    valores.push(e.val);
  }
  return valores;
}

/** Una firma leída de una entrada: el firmante (verificador, llave y credencial) y las partes de WebAuthn. */
export interface FirmaLeida {
  reglas: number[];
  verificador: string;
  llave: Uint8Array;
  credencial: Uint8Array;
  partes: PartesDeWebAuthn;
}

/**
 * La firma de una entrada, leída con la forma exacta que escribe `firmaDeLaEntrada`: dos claves, reglas `[0]`, un solo
 * firmante `External` con 65 bytes de llave y una credencial, y sus bytes con las tres partes de WebAuthn (la firma en 64
 * bytes). Lanza ante cualquier otra forma: un firmante de más, una regla distinta, una delegada. También ante una llave que
 * no es un punto de P-256 (`llave-curva`) y ante una firma con r o s fuera de rango o con s alto (`firma-rango`): lo mismo que
 * `derA64` exige al firmar, exigido también a lo que llega.
 */
export function leerFirma(entrada: xdr.SorobanAuthorizationEntry): FirmaLeida {
  const c = credencialesDe(entrada);
  if (!c) throw new ErrorDeFirma("credencial");
  const raiz = mapaCon(c.credenciales.signature, ["context_rule_ids", "signers"]);
  if (!raiz) throw new ErrorDeFirma("forma");
  const [reglasV, firmantesV] = raiz;
  if (reglasV?.type !== "scvVec" || !reglasV.vec) throw new ErrorDeFirma("reglas");
  const reglas = reglasV.vec.map((r) => (r.type === "scvU32" ? r.u32 : -1));
  if (reglas.length !== REGLAS_DE_CONTEXTO.length || reglas.some((r, i) => r !== REGLAS_DE_CONTEXTO[i])) throw new ErrorDeFirma("reglas");
  if (firmantesV?.type !== "scvMap" || !firmantesV.map || firmantesV.map.length !== 1) throw new ErrorDeFirma("firmantes");
  const [unico] = firmantesV.map;
  const clave = unico?.key;
  if (clave?.type !== "scvVec" || !clave.vec || clave.vec.length !== 3 || simboloDe(clave.vec[0]) !== "External") throw new ErrorDeFirma("firmante");
  const direccion = clave.vec[1];
  if (direccion?.type !== "scvAddress" || direccion.address.type !== "scAddressTypeContract") throw new ErrorDeFirma("verificador");
  const datos = bytesDe(clave.vec[2]);
  if (!datos || datos.length <= LARGO_LLAVE || datos.length > LARGO_LLAVE + MAX_CREDENCIAL_BYTES || datos[0] !== 0x04) throw new ErrorDeFirma("datos");
  if (!esPuntoP256(datos.subarray(0, LARGO_LLAVE))) throw new ErrorDeFirma("llave-curva");
  const bytes = bytesDe(unico?.val);
  if (!bytes) throw new ErrorDeFirma("bytes");
  let partes: xdr.ScVal[] | null;
  try {
    partes = mapaCon(xdr.ScVal.fromXdr(bytes), ["authenticator_data", "client_data", "signature"]);
  } catch {
    throw new ErrorDeFirma("bytes");
  }
  const [autenticador, cliente, firma] = (partes ?? []).map(bytesDe);
  if (!autenticador || !cliente || !firma || firma.length !== 64) throw new ErrorDeFirma("partes");
  if (!firmaCompactaValida(firma)) throw new ErrorDeFirma("firma-rango");
  return {
    reglas,
    verificador: Address.fromScAddress(direccion.address).toString(),
    llave: datos.slice(0, LARGO_LLAVE),
    credencial: datos.slice(LARGO_LLAVE),
    partes: { authenticatorData: autenticador, clientDataJSON: cliente, firma },
  };
}

// ---------- comprobar una firma antes de que salga ----------

/** El resultado de una comprobación: bien, o el primer motivo por el que no, con un texto fijo y sin datos. */
export type Comprobacion = { ok: true } | { ok: false; motivo: string };
const bienComprobado: Comprobacion = Object.freeze({ ok: true });
const malComprobado = (motivo: string): Comprobacion => ({ ok: false, motivo });

const igualesBytes = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((x, i) => x === b[i]);
/** Una copia con su propio ArrayBuffer: lo que pide WebCrypto. */
const propia = (b: Uint8Array): Uint8Array<ArrayBuffer> => new Uint8Array(b);

/** Lo que tiene que decir un desbloqueo de WebAuthn: para qué desafío, en qué RP ID y desde qué orígenes, y con qué llave. */
export interface AsercionEsperada {
  /** Los bytes que se pidió firmar (el `challenge` de `navigator.credentials.get`). */
  desafio: Uint8Array;
  rpId: string;
  origenes: readonly string[];
  /** La llave pública P-256 sin comprimir con que tiene que verificar. */
  llave: Uint8Array;
}

/**
 * Un desbloqueo de WebAuthn (una aserción) como lo exige la cuenta y lo revisa el portero, más lo que la cadena no mira: el
 * JSON del cliente tiene hasta 1024 bytes y dice `webauthn.get`, el desafío pedido y un origen de la lista, sin
 * `crossOrigin`; los datos del autenticador traen el hash del RP ID y las banderas de presencia y de verificación, y no la de
 * respaldada sin la de que puede respaldarse; y la firma P-256 (64 bytes, s bajo) verifica con WebCrypto contra la llave,
 * sobre los datos del autenticador seguidos del sha256 del JSON del cliente.
 */
export async function comprobarAsercion(p: PartesDeWebAuthn, e: AsercionEsperada, subtle: SubtleCrypto = globalThis.crypto.subtle): Promise<Comprobacion> {
  if (p.clientDataJSON.length > MAX_JSON_DEL_CLIENTE) return malComprobado("cliente-largo");
  let cliente: unknown;
  try {
    cliente = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(p.clientDataJSON));
  } catch {
    return malComprobado("cliente-ilegible");
  }
  if (typeof cliente !== "object" || cliente === null || Array.isArray(cliente)) return malComprobado("cliente-ilegible");
  const c = cliente as Record<string, unknown>;
  if (c.type !== "webauthn.get") return malComprobado("cliente-tipo");
  if (c.challenge !== aBase64url(e.desafio)) return malComprobado("cliente-desafio");
  if (typeof c.origin !== "string" || !e.origenes.includes(c.origin)) return malComprobado("cliente-origen");
  if (c.crossOrigin === true) return malComprobado("cliente-cruzado");
  const datos = p.authenticatorData;
  if (datos.length < 37) return malComprobado("autenticador-corto");
  if (!igualesBytes(datos.subarray(0, 32), hash(new TextEncoder().encode(e.rpId)))) return malComprobado("autenticador-rp");
  const banderas = datos[32] ?? 0;
  if ((banderas & BANDERA_PRESENCIA) === 0) return malComprobado("autenticador-presencia");
  if ((banderas & BANDERA_VERIFICACION) === 0) return malComprobado("autenticador-verificacion");
  if ((banderas & BANDERA_RESPALDADA) !== 0 && (banderas & BANDERA_PUEDE_RESPALDARSE) === 0) return malComprobado("autenticador-respaldo");
  if (!firmaCompactaValida(p.firma)) return malComprobado("firma-rango");
  if (!esPuntoP256(e.llave)) return malComprobado("llave-curva");
  const mensaje = new Uint8Array(datos.length + 32);
  mensaje.set(datos, 0);
  mensaje.set(hash(p.clientDataJSON), datos.length);
  try {
    const llave = await subtle.importKey("raw", propia(e.llave), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    const vale = await subtle.verify({ name: "ECDSA", hash: "SHA-256" }, llave, propia(p.firma), propia(mensaje));
    return vale ? bienComprobado : malComprobado("firma-no-verifica");
  } catch {
    return malComprobado("firma-no-verifica");
  }
}

/** Lo que se esperaba firmar: la entrada como se armó, el vencimiento, la red y el firmante propio de este aparato. */
export interface FirmaEsperada {
  /** La entrada tal como se armó en la página, antes de firmar (con la firma vacía). */
  armada: xdr.SorobanAuthorizationEntry;
  /** El vencimiento (un ledger) que se puso al firmar. */
  vence: number;
  /** La passphrase de la red: entra en lo que firma la passkey. */
  passphrase: string;
  /** El verificador WebAuthn de la red. */
  verificador: string;
  /** La llave y la credencial de este aparato: el único firmante que se acepta. */
  llave: Uint8Array;
  credencial: Uint8Array;
  rpId: string;
  origenes: readonly string[];
}

/**
 * La entrada firmada antes de que salga de la página. Tiene que ser la misma que se armó (mismo tipo de credencial V1 o V2,
 * misma dirección, mismo nonce, misma raíz byte a byte) con el vencimiento que se pidió; su firma, de la forma exacta de
 * `firmaDeLaEntrada`, con un solo firmante igual al de este aparato (verificador, llave y credencial); y el desbloqueo, sobre
 * el resumen de ESTA entrada recalculado acá (`resumenDeEntrada`), con `comprobarAsercion`. Si algo no cierra, la firma no
 * sale de la página.
 */
export async function comprobarFirma(firmada: xdr.SorobanAuthorizationEntry, e: FirmaEsperada, subtle: SubtleCrypto = globalThis.crypto.subtle): Promise<Comprobacion> {
  const f = credencialesDe(firmada);
  const a = credencialesDe(e.armada);
  if (!f || !a) return malComprobado("credencial");
  if (f.tipo !== a.tipo) return malComprobado("tipo");
  if (!igualesBytes(f.credenciales.address.toXdr(), a.credenciales.address.toXdr())) return malComprobado("direccion");
  if (BigInt(f.credenciales.nonce) !== BigInt(a.credenciales.nonce)) return malComprobado("nonce");
  if (f.credenciales.signatureExpirationLedger !== e.vence) return malComprobado("vencimiento");
  if (!igualesBytes(firmada.rootInvocation.toXdr(), e.armada.rootInvocation.toXdr())) return malComprobado("raiz");
  let leida: FirmaLeida;
  try {
    leida = leerFirma(firmada);
  } catch (error) {
    return malComprobado(error instanceof ErrorDeFirma ? `forma-${error.codigo}` : "forma");
  }
  if (leida.verificador !== e.verificador) return malComprobado("verificador");
  if (!igualesBytes(leida.llave, e.llave)) return malComprobado("llave");
  if (!igualesBytes(leida.credencial, e.credencial)) return malComprobado("credencial-de-otro");
  let resumen: Uint8Array;
  try {
    resumen = resumenDeEntrada(firmada, e.vence, e.passphrase).resumen;
  } catch {
    return malComprobado("resumen");
  }
  return comprobarAsercion(leida.partes, { desafio: resumen, rpId: e.rpId, origenes: e.origenes, llave: e.llave }, subtle);
}
